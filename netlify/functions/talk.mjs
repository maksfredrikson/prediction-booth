// The talk server on Netlify (7 Dec 2026): the endpoints of the card reader's talk_server.py
// (s3/prototypes/card-reader/TALK-API.md), with the same paths, bodies and answers, stored in
// Netlify Blobs instead of files. Data never triggers a deploy: every answer and every scanned card
// is a blob, written while the site runs.
//
//   POST   /talk/online           an answer from the online survey          -> {id, no}   (429 when flooded)
//   DELETE /talk/online/:id       "Delete my card"                           -> 204 | 404
//   POST   /talk/reply            the taps after a conversation (talk page)  -> {id, card_id, moved}
//   DELETE /talk/reply/:id        "Delete my reply"                          -> 204 | 404
//   POST   /talk/look             a photo of the card: not read here (no OpenCV on Netlify) -> {found:false, reason:"no-reader"}
//   GET    /talk/cards            every card for the site and the projector: dots, feeling, wish, colours
//   POST   /talk/cards            the booth's push, one saved card per call (Authorization: Bearer BOOTH_KEY; 401 without it)
//   GET    /talk/summary          conversations, moved cards, approved words
//   GET    /talk/health           counts
//   GET    /talk/export           everything, free text included, for Maks's analysis (key)
//   GET    /talk/review           the free text, approved or not (key)
//   POST   /talk/review           {kind:"because"|"about", id, ok:true|false|null} (key)
//
// Free text (the survey's "because" line, the talk page's "about" line) is never public until Maks
// approves it on prediction/review.html. Dots, feelings and yes/partly/no are public at once.
// No IP addresses or names are stored; nothing here logs a request.
import { getStore } from "@netlify/blobs";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const config = {
  // explicit paths only: /talk/ itself is the printed address of the talk page and must stay a page
  path: ["/talk/online", "/talk/online/:id", "/talk/reply", "/talk/reply/:id", "/talk/look",
    "/talk/cards", "/talk/summary", "/talk/health", "/talk/export", "/talk/review"],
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
const BOOTH_KEEP = ["id", "no", "at", "updated", "layout", "today", "prediction", "feel", "years",
  "colours", "wish", "check", "signature", "deleted"];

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
function movedBetween(card, now_) {
  const a = fields(card), b = fields({ layout: card.layout || "feel", ...now_ });
  return Object.keys(a).filter(f => b[f] != null && a[f] != null && a[f] !== b[f]).map(f => ({ field: f, from: a[f], to: b[f] }));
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
  let cardId = b.match ?? b.card_id ?? null;
  const card = typeof cardId === "string" && /^[\w-]{1,80}$/.test(cardId) ? await s.get(`booth/${cardId}`, { type: "json" }) : null;
  if (!card || card.deleted) cardId = null;
  const now_ = cleanDots(b.now);
  const moved = cardId && now_ ? movedBetween(card, now_) : [];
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
  rec.received = now();
  await s.setJSON(`booth/${c.id}`, rec);
  return json(200, { stored: c.id });
}

const approved = (r, k) => r.review?.[k] === "ok";

async function cards() {
  const s = store();
  const [booth, every] = await Promise.all([all(s, "booth/"), all(s, "online/")]);
  const online = every.filter(o => o.consent !== false);
  const out = [
    ...booth.filter(c => !c.deleted).map(c => ({
      id: c.id, source: "booth", no: c.no ?? null, at: c.at ?? null, updated: c.updated ?? null, layout: c.layout || "feel",
      today: c.today, prediction: c.prediction, feel: c.feel ?? null, wish: c.wish ?? null, colours: c.colours ?? null,
      unsure: [...new Set((c.check || []).map(x => String(x).split(".")[0]).filter(q => /^Q\d$/.test(q)))]
    })),
    ...online.map(o => ({
      id: o.id, source: "online", no: o.no, at: o.at, layout: "feel", today: o.today, prediction: o.prediction,
      feel: o.feel, wish: o.wish, colours: null, ...(approved(o, "because") && o.because ? { because: o.because } : {})
    }))
  ].filter(c => Array.isArray(c.today) && Array.isArray(c.prediction));
  out.sort((a, b) => when(a) - when(b) || a.source.localeCompare(b.source) || (a.no || 0) - (b.no || 0));
  return json(200, { updated: now(), withheld: every.length - online.length, cards: out }, PUBLIC);
}

async function summary() {
  const s = store();
  const [rs, booth, { blobs: online }] = await Promise.all([all(s, "reply/"), all(s, "booth/"), s.list({ prefix: "online/" })]);
  const live = new Set(booth.filter(c => !c.deleted).map(c => c.id));
  const cardsOut = {};
  for (const r of rs.slice().sort((a, b) => when(a) - when(b))) {
    if (!live.has(r.card_id)) continue;
    const c = (cardsOut[r.card_id] ??= { replies: 0, conversations: 0, moved: false, moved_by_talk: null });
    c.replies += 1;
    c.conversations += r.conversation === "one" || r.conversation === "several" ? 1 : 0;
    if (r.moved?.length) {
      c.moved = true;
      c.now = { today: r.read.today, prediction: r.read.prediction, feel: r.read.feel };   // latest reply wins
      c.moved_by_talk = r.moved_by_talk;
    }
  }
  const count = (k, vals) => Object.fromEntries(vals.map(v => [v, rs.filter(r => r[k] === v).length]));
  return json(200, {
    updated: now(), replies: rs.length, online: online.length,
    conversations: rs.filter(r => r.conversation === "one" || r.conversation === "several").length,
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
  const [cardsN, replies, online] = await Promise.all([n("booth/"), n("reply/"), n("online/")]);
  return json(200, { ok: true, cards: cardsN, replies, online, reader: false });
}

async function exportAll(req) {
  if (!authorised(req)) return json(401, { error: "key needed" });
  const s = store();
  const [replies, online, booth] = await Promise.all([all(s, "reply/"), all(s, "online/"), all(s, "booth/")]);
  const by = (a, b) => when(a) - when(b);
  return json(200, { exported: now(), replies: replies.sort(by), online: online.sort(by), booth: booth.sort(by) });
}

// the free text, for Maks to approve: {items: [{kind, id, text, at, state: "ok"|"no"|null}]}
async function review(req) {
  if (!authorised(req)) return json(401, { error: "key needed" });
  const s = store();
  if (req.method === "POST") {
    const b = await body(req, 4 * 1024);
    const prefix = b.kind === "because" ? "online" : b.kind === "about" ? "reply" : null;
    if (!prefix || typeof b.id !== "string" || !/^[\w-]{10,60}$/.test(b.id)) return bad("kind must be because or about, with the id");
    if (![true, false, null].includes(b.ok)) return bad("ok must be true, false or null");
    const r = await s.get(`${prefix}/${b.id}`, { type: "json" });
    if (!r) return json(404, { error: "no such answer" });
    r.review = { ...(r.review || {}), [b.kind]: b.ok === true ? "ok" : b.ok === false ? "no" : undefined };
    await s.setJSON(`${prefix}/${b.id}`, r);
    return json(200, { id: b.id, kind: b.kind, state: r.review[b.kind] ?? null });
  }
  const [online, replies] = await Promise.all([all(s, "online/"), all(s, "reply/")]);
  const items = [
    ...online.filter(o => o.because).map(o => ({ kind: "because", id: o.id, label: "Online " + String(o.no).padStart(3, "0"), consent: o.consent, text: o.because, at: o.at, state: o.review?.because ?? null })),
    ...replies.filter(r => r.about).map(r => ({ kind: "about", id: r.id, label: "After a conversation", consent: true, text: r.about, at: r.at, state: r.review?.about ?? null }))
  ].sort((a, b) => when(b) - when(a));
  return json(200, { items });
}

// ---- the router -------------------------------------------------------------------------------
export default async (req, context) => {
  const path = new URL(req.url).pathname.replace(/\/$/, "");
  const m = req.method;
  try {
    if (m === "OPTIONS") return new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET" } });
    if (path === "/talk/cards" && m === "GET") return await cards();
    if (path === "/talk/cards" && m === "POST") return await push(req);
    if (path === "/talk/summary" && m === "GET") return await summary();
    if (path === "/talk/health" && m === "GET") return await health();
    if (path === "/talk/online" && m === "POST") return await onlineAnswer(req);
    if (path.startsWith("/talk/online/") && m === "DELETE") return await remove("online", context.params?.id ?? path.split("/").pop(), "answer");
    if (path === "/talk/reply" && m === "POST") return await reply(req);
    if (path.startsWith("/talk/reply/") && m === "DELETE") return await remove("reply", context.params?.id ?? path.split("/").pop(), "reply");
    if (path === "/talk/look" && m === "POST") {
      // Reading a card from a photo needs the card reader (Python, OpenCV): it does not run on
      // Netlify. The talk page then carries on without the card's dots.
      await req.arrayBuffer().catch(() => null);   // the photo is read into memory and dropped
      return json(200, { found: false, reason: "no-reader", now: null });
    }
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
