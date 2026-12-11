// The talk server on Netlify (7 Dec 2026): the endpoints of the card reader's talk_server.py
// (s3/prototypes/card-reader/TALK-API.md), with the same paths, bodies and answers, stored in
// Netlify Blobs instead of files. Data never triggers a deploy: every answer and every scanned card
// is a blob, written while the site runs.
//
//   POST   /talk/online           an answer from the online survey          -> {id, no}   (429 when flooded)
//   DELETE /talk/online/:id       "Delete my card"                           -> 204 | 404
//   POST   /talk/reply            the taps after a conversation (talk page)  -> {id, card_id, moved}
//   DELETE /talk/reply/:id        "Delete my reply"                          -> 204 | 404
//   POST   /talk/find             {today, prediction, feel}: how many booth cards have (about) these dots -> {count}
//   POST   /talk/unlock           the dots plus the colours of the four big stickers (and, for a card whose big
//                                 stickers are all one colour, the small ones): the card's key -> {token, card}
//   GET    /talk/mine             the holder's own card, their links, and the comments they wrote on it (X-Card-Token)
//   POST   /talk/comment          {text}: the holder's comment on their own card (X-Card-Token), held until Maks
//                                 approves it; then public on the card (10 Dec)
//   POST   /talk/link             a card holder links their card with another card (X-Card-Token): the other card
//                                 read by scan or taps (its dots and colours, checked as for unlock), or the code
//                                 its holder shows on screen ({code}) -> {link, me, other} | {self: true}
//   POST   /talk/link/move        410 since 10 Dec: a card no longer changes after the booth
//   GET    /talk/circle           the holder's connections (X-Card-Token): their card and the linked cards with
//                                 sticker colours and approved comments, and the cards one step further (10 Dec)
//   POST   /talk/code             a short code for "Show my code" (X-Card-Token), valid 15 minutes -> {code, until}
//   GET    /talk/cards            every card for the site and the projector: dots, feeling, wish, and the links
//                                 between cards, the approved comments (never colours)
//   POST   /talk/cards            the booth's push, one saved card per call (Authorization: Bearer BOOTH_KEY; 401 without it)
//   GET    /talk/booth            the backup page on Maks's phone (prediction/booth.html, 10 Dec): checks the key and
//                                 gives the next number for a card added there -> {ok, next} (key)
//   GET    /talk/summary          conversations, moved cards, approved words
//   GET    /talk/health           counts
//   GET    /talk/export           everything, free text included, for Maks's analysis (key)
//   GET    /talk/review           the free text, approved or not (key)
//   POST   /talk/review           {kind:"because"|"about"|"comment", id, ok:true|false|null} (key)
//
// Free text (the survey's "because" line, the "what did you talk about" line, comments) is never
// public until Maks approves it on prediction/review.html. Dots, feelings and yes/partly/no are public
// at once. Sticker colours are never public (Maks, 7 Dec): "We show where your stickers went, never which
// colours you picked. The colours are your key." The booth sends them; they stay in Blobs and only
// unlock a card.
// No IP addresses or names are stored; nothing here logs a request.
import { getStore } from "@netlify/blobs";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const config = {
  // explicit paths only: /talk/ itself is the printed address of the talk page and must stay a page
  path: ["/talk/online", "/talk/online/:id", "/talk/reply", "/talk/reply/:id", "/talk/find", "/talk/unlock",
    "/talk/link", "/talk/link/move", "/talk/code", "/talk/circle",
    "/talk/mine", "/talk/comment", "/talk/cards", "/talk/booth", "/talk/summary", "/talk/health", "/talk/export", "/talk/review"],
  preferStatic: true
};

const CONVERSATION = ["no", "one", "several"];
const WHO = ["new", "little", "well"];
const MOVED_BY_TALK = ["yes", "partly", "no"];
// online survey: option values as in the site's prediction/js/content.js (BOOTH.wish, .lived, .tech)
const WISH = ["yes", "partly", "no"];
const LIVED = ["no", "lt1", "1to5", "gt5", "born"];
const TECH = ["daily", "sometimes", "rarely"];
const ONLINE_PER_MIN = 30;   // flood guard over all visitors together (no IPs kept)
const ONLINE_MAX = 5000;     // hard cap on stored online answers
const COMMENT_PER_MIN = 30;  // the same flood guard for comments
const COMMENT_MAX = 10000;
const UNLOCK_PER_MIN = 60;   // tries to unlock, over all visitors together
const TRIES = 5;             // wrong colour tries per card before it locks
const LOCK_MIN = 30;         // the first lock, in minutes; it doubles each time it locks again
const LINK_PER_MIN = 30;     // the same flood guard for links and codes
const LINK_MAX = 20000;
const CODE_MIN = 15;         // how long a code shown on screen is good for, in minutes
const NEAR = 2;              // how many of the 9 dots may differ from the booth's reading (moved, misread)
const COLOURS = ["red", "yellow", "green", "blue", "pink", "white"];
const BOOTH_KEEP = ["id", "no", "at", "updated", "layout", "today", "prediction", "feel", "years",
  "colours", "wish", "check", "signature", "deleted", "place"];
// where a booth card was scanned (8 Dec): a key of prediction/cards/places.json, sent by the card
// reader (server.py --place <key>). A card without one was scanned at ThingsCon.
const placeOf = c => (typeof c.place === "string" && /^[a-z0-9-]{1,32}$/.test(c.place) ? c.place : null);

const store = () => getStore({ name: "talk", consistency: "strong" });
const now = () => new Date().toISOString().replace(/\.\d+Z$/, "Z");
const newId = p => p + "-" + randomBytes(16).toString("base64url");   // 128 bits: the id alone allows deletion
const isStep = v => Number.isInteger(v) && v >= 1 && v <= 5;
const step = v => (isStep(v) ? v : null);
const when = c => Date.parse(c.at || "") || 0;
const text = (v, n) => String(v ?? "").split(/\s+/).filter(Boolean).join(" ").slice(0, n) || null;

// ---- answers --------------------------------------------------------------------------------
const PUBLIC = {
  "Access-Control-Allow-Origin": "*",
  "Content-Type": "application/json",
  // the CDN answers for 10 s, so a full wall of visitors and the projector cost one function call
  // per 10 s; the browser always asks again
  "Cache-Control": "public, max-age=0, must-revalidate",
  "Netlify-CDN-Cache-Control": "public, durable, s-maxage=10, stale-while-revalidate=30",
  "Netlify-Vary": "query"
};
const json = (code, body, headers = {}) =>
  new Response(body === null ? null : JSON.stringify(body), {
    status: code,
    headers: body === null ? { "Cache-Control": "no-store", ...headers } : { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers }
  });
const bad = msg => json(400, { error: msg });

async function body(req, limit) {
  const raw = await req.text();
  if (raw.length > limit) throw new Error("body too large");
  try { return JSON.parse(raw || "{}"); } catch (e) { throw new Error("not JSON"); }
}

function authorised(req) {
  const key = process.env.BOOTH_KEY || "";
  const got = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!key || !got) return false;
  const h = s => createHash("sha256").update(s).digest();
  return timingSafeEqual(h(got), h(key));
}

// every blob under a prefix, read in parallel
async function all(s, prefix) {
  const { blobs } = await s.list({ prefix });
  const out = [];
  for (let i = 0; i < blobs.length; i += 50) {
    const part = await Promise.all(blobs.slice(i, i + 50).map(b => s.get(b.key, { type: "json" })));
    out.push(...part.filter(Boolean));
  }
  return out;
}

// ---- the dots ------------------------------------------------------------------------------
function fields(rec) {
  const out = {};
  for (let i = 0; i < 4; i++) {
    out[`Q${i + 1}.today`] = rec.today?.[i] ?? null;
    out[`Q${i + 1}.prediction`] = rec.prediction?.[i] ?? null;
  }
  if ((rec.layout || "feel") === "feel") out.feel = rec.feel ?? null;
  return out;
}
function cleanDots(d) {
  if (!d || typeof d !== "object") return null;
  if (![d.today, d.prediction].every(r => Array.isArray(r) && r.length === 4)) return null;
  return { today: d.today.map(step), prediction: d.prediction.map(step), feel: step(d.feel) };
}

// ---- handlers ----------------------------------------------------------------------------------
async function onlineAnswer(req) {
  const b = await body(req, 4 * 1024);
  if (typeof b.consent !== "boolean") return bad("consent must be true or false");
  if (![b.today, b.prediction].every(r => Array.isArray(r) && r.length === 4 && r.every(isStep)))
    return bad("today and prediction must be 4 marks each, 1-5");
  if (b.feel != null && !isStep(b.feel)) return bad("feel must be 1-5 or null");
  for (const [k, vals] of [["wish", WISH], ["lived", LIVED], ["tech", TECH]])
    if (b[k] != null && !vals.includes(b[k])) return bad(`${k} must be one of ${vals.join(", ")} or null`);

  const s = store();
  const minute = now().slice(0, 16);
  const [{ blobs: recent }, { blobs: stored }] = await Promise.all([s.list({ prefix: `rate/${minute}/` }), s.list({ prefix: "online/" })]);
  if (recent.length >= ONLINE_PER_MIN || stored.length >= ONLINE_MAX)
    return json(429, { error: "too many answers right now, try again in a minute" });

  const id = newId("o");
  await s.set(`rate/${minute}/${id.slice(2, 10)}`, "");
  // the number: counts from 1 and is never reused, even after a delete (each number is claimed once)
  const { blobs: taken } = await s.list({ prefix: "no/online/" });
  let no = taken.length + 1;
  for (let tries = 0; tries < 50; tries++, no++) {
    const w = await s.set(`no/online/${String(no).padStart(6, "0")}`, id, { onlyIfNew: true });
    if (w.modified !== false) break;
  }
  await s.setJSON(`online/${id}`, {
    id, no, at: now(), consent: b.consent, today: b.today, prediction: b.prediction, feel: b.feel ?? null,
    wish: b.wish ?? null, lived: b.lived ?? null, tech: b.tech ?? null,
    because: text(b.because, 120), frame: text(b.frame, 120), review: {}
  });
  return json(200, { id, no });
}

async function reply(req) {
  const b = await body(req, 64 * 1024);
  let conv = b.talk ?? b.conversation;
  conv = conv === "none" ? "no" : conv;
  if (!CONVERSATION.includes(conv)) return bad("talk must be none, one or several");
  const who = b.who ?? null;
  if (who !== null && !WHO.includes(who)) return bad(`who must be one of ${WHO.join(", ")} or null`);
  const mbt = b.moved ?? b.moved_by_talk ?? null;
  if (mbt !== null && !MOVED_BY_TALK.includes(mbt)) return bad(`moved must be one of ${MOVED_BY_TALK.join(", ")} or null`);
  const about = text(b.about ?? b.topic, 140);

  const s = store();
  // the card is linked only for its holder: the token from /talk/unlock (X-Card-Token)
  let cardId = tokenCard(req);
  const card = cardId ? await s.get(`booth/${cardId}`, { type: "json" }) : null;
  if (!card || card.deleted) cardId = null;
  // no dots are taken from a reply since 10 Dec: a card does not change after the booth
  const now_ = null, moved = [];
  const id = newId("r");
  await s.setJSON(`reply/${id}`, {
    id, at: now(), card_id: cardId, conversation: conv,
    who: conv !== "no" ? who : null, moved_by_talk: moved.length ? mbt : null,
    about: conv !== "no" ? about : null, moved, read: cardId ? now_ : null, review: {}
  });
  return json(200, { id, card_id: cardId, moved });
}

async function remove(prefix, id, what) {
  if (!/^[\w-]{10,60}$/.test(id || "")) return json(404, { error: "no such " + what });
  const s = store();
  if (!(await s.getMetadata(`${prefix}/${id}`))) return json(404, { error: "no such " + what });
  await s.delete(`${prefix}/${id}`);
  return json(204, null);
}

async function push(req) {
  if (!authorised(req)) return json(401, { error: "key needed" });
  const c = await body(req, 1024 * 1024);
  if (typeof c.id !== "string" || !/^[\w-]{1,80}$/.test(c.id)) return bad("card without id");
  const s = store();
  const old = await s.get(`booth/${c.id}`, { type: "json" });
  // a delete is a line with only {id, deleted}: keep the rest, so the card stays known as deleted
  const rec = c.deleted ? { ...(old || { id: c.id }), deleted: true } : Object.fromEntries(BOOTH_KEEP.filter(k => k in c).map(k => [k, c[k]]));
  if ("place" in rec && !placeOf(rec)) delete rec.place;
  rec.received = now();
  await s.setJSON(`booth/${c.id}`, rec);
  return json(200, { stored: c.id });
}

// The backup page (prediction/booth.html, 10 Dec; Maks: "a separate link, which is hidden from others, to
// add new votes"): his own phone scans cards and sends them with POST /talk/cards, as the laptop does.
// Its cards have ids "phone-..." and numbers from 501 up. The laptop's are "scan-..." from 1 up, counted
// on the laptop itself (also while it is offline), so the two never meet. Deleted ones count too: a
// number is never given twice.
const PHONE_FROM = 501;
async function boothNext(req) {
  if (!authorised(req)) return json(401, { error: "key needed" });
  const phone = (await all(store(), "booth/")).filter(c => /^phone-/.test(c.id || ""));
  return json(200, { ok: true, next: Math.max(PHONE_FROM - 1, ...phone.map(c => Number(c.no) || 0)) + 1 });
}

const approved = (r, k) => r.review?.[k] === "ok";

async function cards() {
  const s = store();
  const [booth, every, comments, links] = await Promise.all([all(s, "booth/"), all(s, "online/"), all(s, "comment/"), all(s, "link/")]);
  const online = every.filter(o => o.consent !== false);
  // approved comments are public since 10 Dec, on the card (Maks: "those should show in public in card page")
  const said = {}, words = {};
  for (const c of comments.filter(x => approved(x, "comment")).sort((a, b) => when(a) - when(b))) {
    said[c.card] = (said[c.card] || 0) + 1;
    (words[c.card] ??= []).push({ text: c.text, at: c.at });
  }
  const out = [
    ...booth.filter(c => !c.deleted).map(c => ({
      id: c.id, source: "booth", ...(placeOf(c) ? { place: placeOf(c) } : {}), no: c.no ?? null, at: c.at ?? null, updated: c.updated ?? null, layout: c.layout || "feel",
      today: c.today, prediction: c.prediction, feel: c.feel ?? null, wish: c.wish ?? null,
      unsure: [...new Set((c.check || []).map(x => String(x).split(".")[0]).filter(q => /^Q\d$/.test(q)))]
    })),
    ...online.map(o => ({
      id: o.id, source: "online", no: o.no, at: o.at, layout: "feel", today: o.today, prediction: o.prediction,
      feel: o.feel, wish: o.wish, ...(approved(o, "because") && o.because ? { because: o.because } : {})
    }))
  ].filter(c => Array.isArray(c.today) && Array.isArray(c.prediction));
  for (const c of out) if (said[c.id]) { c.comments = said[c.id]; c.said = words[c.id]; }
  out.sort((a, b) => when(a) - when(b) || a.source.localeCompare(b.source) || (a.no || 0) - (b.no || 0));
  // approved comments on the Rotterdam pilot cards (they live in a file, not here)
  const pilot = Object.fromEntries(Object.entries(said).filter(([id]) => /^rotterdam-\d+$/.test(id)));
  const live = new Set(booth.filter(c => !c.deleted).map(c => c.id));
  return json(200, { updated: now(), withheld: every.length - online.length, cards: out, comments: pilot,
    links: publicLinks(links, live) }, PUBLIC);
}

async function summary() {
  const s = store();
  const [rs, booth, { blobs: online }, links] = await Promise.all([all(s, "reply/"), all(s, "booth/"), s.list({ prefix: "online/" }), all(s, "link/")]);
  const live = new Set(booth.filter(c => !c.deleted).map(c => c.id));
  const cardsOut = {};
  for (const r of rs.slice().sort((a, b) => when(a) - when(b))) {
    if (!live.has(r.card_id)) continue;
    const c = (cardsOut[r.card_id] ??= { replies: 0, conversations: 0, moved: false, moved_by_talk: null });
    c.replies += 1;
    c.conversations += r.conversation === "one" || r.conversation === "several" ? 1 : 0;
  }
  // since 10 Dec no card moves after the booth: replies and links carry no dots any more, and the
  // ones stored before are not shown (moved stays false for every card)
  const pl = publicLinks(links, live);
  const reported = rs.filter(r => r.conversation === "one" || r.conversation === "several").length;
  const count = (k, vals) => Object.fromEntries(vals.map(v => [v, rs.filter(r => r[k] === v).length]));
  return json(200, {
    updated: now(), replies: rs.length, online: online.length,
    // conversations: the ones reported afterwards plus the cards linked on connect/ (8 Dec)
    conversations: reported + pl.length, reported, links: pl.length,
    several: rs.filter(r => r.conversation === "several").length,
    linked: rs.filter(r => live.has(r.card_id)).length,
    who: count("who", WHO), moved_by_talk: count("moved_by_talk", MOVED_BY_TALK),
    moved_cards: Object.keys(cardsOut).filter(id => cardsOut[id].moved).sort(),
    cards: cardsOut,
    // what people said about their conversation, once Maks has approved it
    words: rs.filter(r => approved(r, "about") && r.about).map(r => ({ text: r.about, at: r.at, card: live.has(r.card_id) ? r.card_id : null }))
      .sort((a, b) => when(b) - when(a))
  }, PUBLIC);
}

async function health() {
  const s = store();
  const n = async p => (await s.list({ prefix: p })).blobs.length;
  const [cardsN, replies, online, comments, links] = await Promise.all([n("booth/"), n("reply/"), n("online/"), n("comment/"), n("link/")]);
  return json(200, { ok: true, cards: cardsN, replies, online, comments, links });
}

async function exportAll(req) {
  if (!authorised(req)) return json(401, { error: "key needed" });
  const s = store();
  const [replies, online, booth, comments, links] = await Promise.all([all(s, "reply/"), all(s, "online/"), all(s, "booth/"), all(s, "comment/"), all(s, "link/")]);
  const by = (a, b) => when(a) - when(b);
  return json(200, { exported: now(), replies: replies.sort(by), online: online.sort(by), booth: booth.sort(by), comments: comments.sort(by), links: links.sort(by) });
}

// the free text, for Maks to approve: {items: [{kind, id, text, at, state: "ok"|"no"|null}]}
async function review(req) {
  if (!authorised(req)) return json(401, { error: "key needed" });
  const s = store();
  if (req.method === "POST") {
    const b = await body(req, 4 * 1024);
    const prefix = { because: "online", about: "reply", comment: "comment" }[b.kind];
    if (!prefix || typeof b.id !== "string" || !/^[\w-]{10,60}$/.test(b.id)) return bad("kind must be because, about or comment, with the id");
    if (![true, false, null].includes(b.ok)) return bad("ok must be true, false or null");
    const r = await s.get(`${prefix}/${b.id}`, { type: "json" });
    if (!r) return json(404, { error: "no such answer" });
    r.review = { ...(r.review || {}), [b.kind]: b.ok === true ? "ok" : b.ok === false ? "no" : undefined };
    await s.setJSON(`${prefix}/${b.id}`, r);
    return json(200, { id: b.id, kind: b.kind, state: r.review[b.kind] ?? null });
  }
  const [online, replies, comments] = await Promise.all([all(s, "online/"), all(s, "reply/"), all(s, "comment/")]);
  const items = [
    ...comments.map(c => ({ kind: "comment", id: c.id, label: "Comment on " + c.label, consent: true, text: c.text, at: c.at, state: c.review?.comment ?? null })),
    ...online.filter(o => o.because).map(o => ({ kind: "because", id: o.id, label: "Online " + String(o.no).padStart(3, "0"), consent: o.consent, text: o.because, at: o.at, state: o.review?.because ?? null })),
    ...replies.filter(r => r.about).map(r => ({ kind: "about", id: r.id, label: "After a conversation", consent: true, text: r.about, at: r.at, state: r.review?.about ?? null }))
  ].sort((a, b) => when(b) - when(a));
  return json(200, { items });
}

// ---- the card's key: its sticker colours ---------------------------------------------------------
// The visitor scans the card in the browser (the photo never leaves the phone; experimental), or taps
// the dots on their card as it is now and picks the colour of each big sticker. Either way the same
// check: positions within NEAR and every colour sent must match. The wall shows no colours, so a
// photo of the wall, or of the card drawn on it, cannot open a card.
// The dots narrow the booth's cards down to a few; the colours, which are never public, unlock one.
// A wrong try counts against every card it could have been; after TRIES the card locks for a while.
const secret = () => createHash("sha256").update("talking.systems card token\n" + (process.env.BOOTH_KEY || "")).digest();
const sign = id => createHmac("sha256", secret()).update("card:" + id).digest("base64url").slice(0, 32);
function tokenCard(req) {
  const t = req.headers.get("x-card-token") || "";
  const i = t.lastIndexOf(".");
  if (!process.env.BOOTH_KEY || i < 1) return null;
  const id = t.slice(0, i), sig = t.slice(i + 1);
  if (!/^[\w-]{1,80}$/.test(id)) return null;
  const a = Buffer.from(sig), b = Buffer.from(sign(id));
  return a.length === b.length && timingSafeEqual(a, b) ? id : null;
}
const colour = v => { const c = String(v || "").replace("inside ", "").trim(); return COLOURS.includes(c) ? c : null; };
// all eight question dots are needed (the feeling may be left out), so the dots always narrow it down
const dotsOf = b => { const d = cleanDots(b); return d && [...d.today, ...d.prediction].every(v => v != null) ? d : null; };
function distance(card, d) {
  let n = 0;
  const a = fields(card), b = fields({ layout: card.layout || "feel", ...d });
  for (const f of Object.keys(a)) if (a[f] != null && b[f] != null && a[f] !== b[f]) n++;
  return n;
}
async function candidates(s, d) {
  const booth = (await all(s, "booth/")).filter(c => !c.deleted && Array.isArray(c.today) && c.colours?.today);
  return booth.map(c => ({ c, d: distance(c, d) })).filter(x => x.d <= NEAR).sort((a, b) => a.d - b.d).map(x => x.c);
}
// the colours a card asks for: its big stickers, and its small ones too when the big ones are all one colour
function key(c) {
  const big = (c.colours.today || []).map(colour);
  const known = big.filter(Boolean);
  const plain = new Set(known).size <= 1;
  return { big, small: plain ? (c.colours.prediction || []).map(colour) : null };
}
const same = (want, got) => Array.isArray(got) && want.every((w, i) => w == null || w === colour(got[i]));

async function find(req) {
  const d = dotsOf(await body(req, 4 * 1024));
  if (!d) return bad("today and prediction must be 4 steps each");
  return json(200, { count: (await candidates(store(), d)).length });
}

async function unlock(req) {
  if (!process.env.BOOTH_KEY) return json(503, { error: "not set up" });
  const b = await body(req, 4 * 1024);
  const s = store();
  const m = await match(s, b);
  if (m.res) return m.res;
  return json(200, { token: m.card.id + "." + sign(m.card.id), card: own(m.card) });
}

// The card that these dots and colours open, or the answer to give instead ({res}): not found,
// locked, "the small ones too", or a wrong try (which counts towards the lock). Used by unlock and
// by link (the other card, read by scan or taps): the same tries and the same lock for both.
async function match(s, b) {
  const d = dotsOf(b);
  if (!d || !Array.isArray(b.big) || b.big.length !== 4) return { res: bad("the dots and the four big sticker colours are needed") };
  const minute = now().slice(0, 16);
  const { blobs: recent } = await s.list({ prefix: `urate/${minute}/` });
  if (recent.length >= UNLOCK_PER_MIN) return { res: json(429, { error: "too many tries right now, try again in a minute" }) };
  await s.set(`urate/${minute}/${randomBytes(6).toString("base64url")}`, "");

  const list = await candidates(s, d);
  if (!list.length) return { res: json(404, { error: "no card with these dots" }) };
  const t = Date.now();
  const locks = await Promise.all(list.map(c => s.get(`lock/${c.id}`, { type: "json" })));
  const open = list.filter((c, i) => !(locks[i]?.until > t));
  if (!open.length) {
    const until = Math.min(...locks.map(l => l?.until || Infinity));
    return { res: json(429, { error: "locked", minutes: Math.ceil((until - t) / 60000) }) };
  }
  for (const c of open) {
    const k = key(c);
    if (!same(k.big, b.big)) continue;
    // small stickers: checked whenever they are sent (a scan sends all eight colours), and asked for
    // when the big ones are all one colour
    if (Array.isArray(b.small)) { if (!same((c.colours.prediction || []).map(colour), b.small)) continue; }
    else if (k.small) return { res: json(200, { more: "small" }) };
    await s.delete(`lock/${c.id}`);
    return { card: c };
  }
  // a wrong try: it counts against every card it could have been
  let left = TRIES;
  await Promise.all(open.map(async c => {
    const l = (await s.get(`lock/${c.id}`, { type: "json" })) || { fails: 0, locks: 0 };
    l.fails += 1;
    // 30 min, then 1 h, 2 h ... at most a day: slow enough against guessing, short enough if someone
    // else locks a card on purpose (the dots are public, the colours are not)
    if (l.fails >= TRIES) { l.until = t + Math.min(LOCK_MIN * 2 ** l.locks, 24 * 60) * 60000; l.locks += 1; l.fails = 0; }
    left = Math.min(left, l.until > t ? 0 : TRIES - l.fails);
    await s.setJSON(`lock/${c.id}`, l);
  }));
  // 200, not 403: Netlify turns a function's 403 into its own 404 page
  return { res: json(200, { wrong: true, error: "these colours do not open a card with these dots", left }) };
}

// the holder's own view: no colours (they have the card in their hand)
const own = c => ({ id: c.id, ...(placeOf(c) ? { place: placeOf(c) } : {}), no: c.no ?? null, at: c.at ?? null, layout: c.layout || "feel", today: c.today, prediction: c.prediction, feel: c.feel ?? null, wish: c.wish ?? null });

async function mine(req) {
  const id = tokenCard(req);
  if (!id) return json(401, { error: "card key needed" });
  const s = store();
  const c = await s.get(`booth/${id}`, { type: "json" });
  if (!c || c.deleted) return json(404, { error: "no such card" });
  const [comments, replies, links, booth] = await Promise.all([all(s, "comment/"), all(s, "reply/"), all(s, "link/"), all(s, "booth/")]);
  const byId = new Map(booth.filter(x => !x.deleted).map(x => [x.id, x]));
  return json(200, {
    card: own(c),
    // the card's own sticker colours, to the phone holding its key only: its holder sees their card in
    // colour on the wall (Maks, 11 Dec: "when I am logged in, my circle shown in color on the wall")
    colours: c.colours ? { today: c.colours.today || [], prediction: c.colours.prediction || [], feel: c.colours.feel ?? null } : null,
    // the cards this one is linked with: their dots only, never their comments
    links: links.filter(l => (l.a === id || l.b === id) && byId.has(l.a === id ? l.b : l.a)).sort((x, y) => when(x) - when(y))
      .map(l => ({ id: l.id, at: l.at, other: pub(byId.get(l.a === id ? l.b : l.a)), moved: l.moves?.[id]?.dots ?? null })),
    // the holder's own comments, also those Maks has not read yet: state "ok", "no" or null (waiting)
    comments: comments.filter(x => x.card === id).map(x => ({ text: x.text, at: x.at, state: x.review?.comment ?? null })).sort((a, b) => when(a) - when(b)),
    replies: replies.filter(r => r.card_id === id).length
  });
}

// Since 10 Dec only a card's holder comments, on their own card (Maks: "You're scanning your own
// card, and you can comment on it"); Maks approves each one, and then it is public on the card.
async function comment(req) {
  const card = tokenCard(req);
  if (!card) return json(401, { error: "card key needed" });
  const b = await body(req, 4 * 1024);
  const text = String(b.text ?? "").split(/\s+/).filter(Boolean).join(" ").slice(0, 280);
  if (!text) return bad("a comment needs some words");
  const s = store();
  const c = await s.get(`booth/${card}`, { type: "json" });
  if (!c || c.deleted) return json(404, { error: "no such card" });
  const label = card.startsWith("test-") ? "Test card " + (c.no ?? "") : "card " + String(c.no ?? "").padStart(3, "0");
  const minute = now().slice(0, 16);
  const [{ blobs: recent }, { blobs: stored }] = await Promise.all([s.list({ prefix: `crate/${minute}/` }), s.list({ prefix: "comment/" })]);
  if (recent.length >= COMMENT_PER_MIN || stored.length >= COMMENT_MAX)
    return json(429, { error: "too many comments right now, try again in a minute" });
  const id = newId("c");
  await s.set(`crate/${minute}/${id.slice(2, 10)}`, "");
  await s.setJSON(`comment/${id}`, { id, card, label, text, at: now(), review: {} });
  return json(200, { id, held: true });
}

// ---- links: two cards that met (8 Dec) ------------------------------------------------------------
// A holder whose phone has opened card A reads card B (scan, taps, or the code B's holder shows on
// screen). That never opens B: it links A and B. One side is enough; a pair is stored once (its key
// is the two ids, sorted); a card is never linked with itself. Links carry no text, so they show at
// once. After the talk each holder may say which dot they would move ("No, same" is a move of none).
const pub = c => ({ id: c.id, ...(placeOf(c) ? { place: placeOf(c) } : {}), no: c.no ?? null, layout: c.layout || "feel", today: c.today, prediction: c.prediction, feel: c.feel ?? null });
const pairKey = (a, b) => createHash("sha256").update([a, b].sort().join("\n")).digest("hex").slice(0, 32);
// for the public: both ends live, the moves as {card id: {at, dots: [{field, from, to}]}}
function publicLinks(links, live) {
  return links.filter(l => live.has(l.a) && live.has(l.b)).sort((x, y) => when(x) - when(y))
    .map(l => ({ id: l.id, a: l.a, b: l.b, at: l.at, moved: {} }));
}
async function flood(s, prefix) {
  const minute = now().slice(0, 16);
  const [{ blobs: recent }, { blobs: stored }] = await Promise.all([s.list({ prefix: `lrate/${minute}/` }), s.list({ prefix })]);
  if (recent.length >= LINK_PER_MIN || stored.length >= LINK_MAX) return true;
  await s.set(`lrate/${minute}/${randomBytes(6).toString("base64url")}`, "");
  return false;
}
const busy = () => json(429, { error: "too many right now, try again in a minute" });

async function code(req) {
  const id = tokenCard(req);
  if (!id) return json(401, { error: "card key needed" });
  const s = store();
  const c = await s.get(`booth/${id}`, { type: "json" });
  if (!c || c.deleted) return json(404, { error: "no such card" });
  if (await flood(s, "code/")) return busy();
  // old codes go when a new one is made: a code is only a short way to point at a card
  const { blobs } = await s.list({ prefix: "code/" });
  const t = Date.now();
  await Promise.all(blobs.map(async x => { const v = await s.get(x.key, { type: "json" }); if (!v || v.until < t) await s.delete(x.key); }));
  const k = randomBytes(8).toString("base64url");          // 64 bits, for 15 minutes, behind a card key and the flood guard
  const until = t + CODE_MIN * 60000;
  await s.setJSON(`code/${k}`, { card: id, until });
  return json(200, { code: k, until: new Date(until).toISOString() });
}

async function link(req) {
  if (!process.env.BOOTH_KEY) return json(503, { error: "not set up" });
  const me = tokenCard(req);
  if (!me) return json(401, { error: "card key needed" });
  const b = await body(req, 4 * 1024);
  const s = store();
  const mine_ = await s.get(`booth/${me}`, { type: "json" });
  if (!mine_ || mine_.deleted) return json(404, { error: "no such card" });
  let other = null;
  if (typeof b.code === "string") {
    if (!/^[\w-]{6,20}$/.test(b.code)) return json(404, { error: "no such code" });
    const v = await s.get(`code/${b.code}`, { type: "json" });
    if (!v || v.until < Date.now()) return json(410, { error: "this code is no longer good" });
    other = await s.get(`booth/${v.card}`, { type: "json" });
    if (!other || other.deleted) return json(404, { error: "no such card" });
  } else {
    const m = await match(s, b);
    if (m.res) return m.res;
    other = m.card;
  }
  if (other.id === me) return json(200, { self: true });
  const key = `link/${pairKey(me, other.id)}`;
  let l = await s.get(key, { type: "json" });
  const made = !l;
  if (!l) {
    if (await flood(s, "link/")) return busy();
    const [a, z] = [me, other.id].sort();
    l = { id: "l-" + pairKey(me, other.id), a, b: z, at: now(), by: me, moves: {} };
    await s.setJSON(key, l, { onlyIfNew: true });
    l = (await s.get(key, { type: "json" })) || l;
  }
  return json(200, { link: { id: l.id, at: l.at, made, moved: l.moves?.[me]?.dots ?? null }, me: pub(mine_), other: pub(other) });
}

// ---- the holder's connections (10 Dec) ----------------------------------------------------------
// Maks: "on the page where you see the people you're connected to, you see not the grayscale version of
// the card, but the color version of their card", and "each person has their own view based on people
// connected". So for the holder (X-Card-Token): their own card and every card linked with it, with
// sticker colours and the approved comments; and the cards those are linked with, positions only,
// so the page can draw the circle around the holder.
const coloursOf = c => ({ today: (c.colours?.today || []).map(colour), prediction: (c.colours?.prediction || []).map(colour) });
async function circle(req) {
  const id = tokenCard(req);
  if (!id) return json(401, { error: "card key needed" });
  const s = store();
  const [booth, links, comments] = await Promise.all([all(s, "booth/"), all(s, "link/"), all(s, "comment/")]);
  const byId = new Map(booth.filter(x => !x.deleted).map(x => [x.id, x]));
  const me = byId.get(id);
  if (!me) return json(404, { error: "no such card" });
  const live = links.filter(l => byId.has(l.a) && byId.has(l.b)).sort((x, y) => when(x) - when(y));
  const said = cid => comments.filter(x => x.card === cid && approved(x, "comment")).map(x => ({ text: x.text, at: x.at })).sort((a, b) => when(a) - when(b));
  const near = live.filter(l => l.a === id || l.b === id).map(l => ({ at: l.at, card: l.a === id ? l.b : l.a }));
  const first = new Set(near.map(n => n.card));
  // one step further: the cards linked with the holder's connections, and the links among all of them
  const around = live.filter(l => (first.has(l.a) || first.has(l.b)) && l.a !== id && l.b !== id);
  const further = new Set(around.flatMap(l => [l.a, l.b]).filter(x => !first.has(x)));
  return json(200, {
    updated: now(),
    me: { ...pub(me), colours: coloursOf(me), comments: said(id) },
    cards: near.map(n => ({ ...pub(byId.get(n.card)), colours: coloursOf(byId.get(n.card)), comments: said(n.card), met: n.at })),
    further: [...further].map(x => pub(byId.get(x))),
    links: [...near.map(n => [id, n.card]), ...around.map(l => [l.a, l.b])]
  });
}

// ---- the router -------------------------------------------------------------------------------
export default async (req, context) => {
  const path = new URL(req.url).pathname.replace(/\/$/, "");
  const m = req.method;
  try {
    if (m === "OPTIONS") return new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET" } });
    if (path === "/talk/cards" && m === "GET") return await cards();
    if (path === "/talk/cards" && m === "POST") return await push(req);
    if (path === "/talk/booth" && m === "GET") return await boothNext(req);
    if (path === "/talk/summary" && m === "GET") return await summary();
    if (path === "/talk/health" && m === "GET") return await health();
    if (path === "/talk/online" && m === "POST") return await onlineAnswer(req);
    if (path.startsWith("/talk/online/") && m === "DELETE") return await remove("online", context.params?.id ?? path.split("/").pop(), "answer");
    if (path === "/talk/reply" && m === "POST") return await reply(req);
    if (path.startsWith("/talk/reply/") && m === "DELETE") return await remove("reply", context.params?.id ?? path.split("/").pop(), "reply");
    if (path === "/talk/find" && m === "POST") return await find(req);
    if (path === "/talk/unlock" && m === "POST") return await unlock(req);
    if (path === "/talk/link" && m === "POST") return await link(req);
    // moving dots after a conversation is gone (Maks, 10 Dec: "everybody can scan the card or take a photo,
    // so I don't think it's a viable step to change the card after voting")
    if (path === "/talk/link/move" && m === "POST") return json(410, { error: "moving dots after a conversation is no longer possible" });
    if (path === "/talk/circle" && m === "GET") return await circle(req);
    if (path === "/talk/code" && m === "POST") return await code(req);
    if (path === "/talk/mine" && m === "GET") return await mine(req);
    if (path === "/talk/comment" && m === "POST") return await comment(req);
    if (path === "/talk/export" && m === "GET") return await exportAll(req);
    if (path === "/talk/review" && (m === "GET" || m === "POST")) return await review(req);
    return json(404, { error: "not found" });
  } catch (e) {
    const msg = String(e?.message || "");
    if (msg === "body too large" || msg === "not JSON") return bad(msg);
    console.error("talk:", e?.name || "Error");   // the error kind only: never a body, never an address
    return json(500, { error: e?.name || "Error" });
  }
};
