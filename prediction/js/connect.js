// The card page (talking.systems/connect/, since 7 Dec): where a booth card comes back to the site.
// The QR code on the card opens it; talking.systems/talk/ and /prediction/talk/ forward here.
//
// The wall shows where every sticker went, never which colours were picked (Maks: "We show where
// your stickers went, never which colours you picked. The colours are your key."). So:
//   1. Scan, correct, let's go (Maks, 11 Dec: "user side connect should be simpler, work as my scan
//      page: scan, correct, let's go"). A picture from the phone's camera app comes first (the live
//      view read his dark Riso cards worse); the live view with its outline is one tap away. The card
//      reader runs in the browser (./cardreader.js, copied from s3/prototypes/card-reader/browser, plain
//      JS, no OpenCV); the picture never leaves the phone. ok: false is no read: nothing is filled in.
//   2. Correct: the check screen of Maks's booth page (./cardcheck.js): the card in its sticker colours,
//      a line per sticker with its place and its colour, the reader's doubts marked Check. "Can't scan?"
//      opens the same screen empty. "Let's go" sends the places and colours.
//   POST /talk/unlock checks positions and colours on the server, where the colours are kept.
//   5 wrong tries lock the card for a while (30 min, then longer).
//   3. Their card opens, in two steps (Maks, 10 Dec: "1. You're scanning your own card, and you can
//      comment on it. 2. You can scan another person's card, and your colors become visible to this
//      person."): first the card and the holder's comment on it (POST /talk/comment; Maks approves it,
//      then it is public on the card), then Connect. Below, "Did this card start a conversation?"
//      (POST /talk/reply, linked to the card by its token).
//   4. Another card (8 Dec, Maks: "Scan your card to see it. Scan someone else's to connect."): a
//      phone that holds card A and reads card B (scan, taps, or the code B's holder shows on screen,
//      read with any phone camera) never opens B: it links A and B (POST /talk/link). Then the two
//      cards side by side and the question they differ on most as a way in. Since 10 Dec the two
//      holders see each other's card in its sticker colours on connections.html, and no dot moves
//      after the talk (Maks: "everybody can scan the card or take a photo, so I don't think it's a
//      viable step to change the card after voting"). The wall draws a line between linked cards. A
//      phone without a card that opens a code connects its own card first; the link completes after that.
// The token stays on this phone (localStorage) until "Forget this card". No names, no photo sent.
// ?mockscan=ok|unsure|fail|noanchor stands in for the reader when testing (the local test card t-001).
import { BOOTH as B } from "./content.js";
import { el } from "./dots.js";
import { cardRows } from "./hist.js";
import { reading } from "./reading.js";
import { blankCard, fromRead, readAny, canvasOf, checkParts, COL } from "./cardcheck.js";
import { loadCards, PLACES } from "./cards.js";
import { pairBlock, full, roomFor } from "./rooms.js";
import { tidy } from "./held.js";
import { API } from "../talk/config.js";
import { FEELCOL } from "./piles.js";
import { svg as qrSvg } from "./qr.js";
import { loadPlaces, placeKey, placeName } from "./places.js";

const KEY = "talking-systems-card";                    // {token, card, now}: the card opened on this phone
const REPLIES = "prediction-booth-talk-replies";       // reply ids, so a reply can be deleted (as before)
const PENDING = "talking-systems-pending-link";        // {code, at}: a code opened before this phone had a card
const TALK = [["none", "No"], ["one", "One"], ["several", "Several"]];
const WHO = [["new", "Someone new"], ["little", "Someone I know a little"], ["well", "Someone I know well"]];
const WISH = { yes: "Yes", partly: "Partly", no: "No" };

const screen = document.getElementById("screen");
const blank = () => ({ today: [null, null, null, null], prediction: [null, null, null, null], feel: null });
let dots = blank();
let big = [null, null, null, null], small = null;   // what goes to the server: places and colours
let myColours = null;   // the held card's sticker colours (/talk/mine), drawn on this phone only
let cur = null;         // the card on the check screen (cardcheck.js): dots, colours, what to check
let via = "tap";        // "scan" when the card came from a scan
let target = "own";     // "other": the card being read is someone else's, to link with (never to open)
let reply = { talk: null, who: null, about: "" };

// ---- small builders (as in the survey and the old talk page) ---------------------------
const stack = (cls, ...nodes) => { const d = el("div", "stack " + (cls || "")); d.append(...nodes.filter(Boolean)); return d; };
function button(text, cls, on) { const b = el("button", cls, text); b.type = "button"; b.addEventListener("click", on); return b; }
const actions = (...nodes) => { const d = el("div", "actions"); d.append(...nodes.filter(Boolean)); return d; };
const head = (kicker, title) => stack("stack--s", kicker ? el("div", "kicker", kicker) : null, el("h1", "big", title));
function mount(...nodes) {
  leave();                // every other screen is without the camera
  screen.textContent = "";
  const d = el("div", "screen stack stack--l");
  const brand = el("a", "brand", "talking.systems");
  brand.href = "../";
  // close: back to the home page, the card stays on this phone (Maks, 11 Dec: "close my card in connect and see home")
  const close = el("a", "close");
  close.href = "../"; close.setAttribute("aria-label", "Close, to the home page"); close.title = "Close";
  const bar = el("div", "topbar");
  bar.append(brand, close);
  d.append(bar, ...nodes.filter(Boolean));
  screen.appendChild(d);
  window.scrollTo(0, 0);
}
function choices(label, options, current, onPick) {
  const group = el("div", "choices");
  group.setAttribute("role", "radiogroup");
  group.setAttribute("aria-label", label);
  options.forEach(([value, text]) => {
    const b = el("button", "choice", text);
    b.type = "button";
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", value === current ? "true" : "false");
    b.addEventListener("click", () => {
      group.querySelectorAll(".choice").forEach(x => x.setAttribute("aria-checked", x === b ? "true" : "false"));
      setTimeout(() => onPick(value), 180);
    });
    group.appendChild(b);
  });
  return group;
}

// ---- this phone's memory ----------------------------------------------------------------
const saved = {
  get() { try { const v = JSON.parse(localStorage.getItem(KEY) || "null"); return v && typeof v.token === "string" ? v : null; } catch (e) { return null; } },
  set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} },
  drop() { try { localStorage.removeItem(KEY); localStorage.removeItem("talking-systems-links"); } catch (e) {} }
};
const ids = {
  all() { try { const a = JSON.parse(localStorage.getItem(REPLIES) || "[]"); return Array.isArray(a) ? a.filter(x => x && typeof x.id === "string") : []; } catch (e) { return []; } },
  add(id, card) { try { localStorage.setItem(REPLIES, JSON.stringify([...ids.all(), { id, card, day: new Date().toISOString().slice(0, 10) }])); } catch (e) {} },
  drop(id) { try { localStorage.setItem(REPLIES, JSON.stringify(ids.all().filter(x => x.id !== id))); } catch (e) {} },
  of(card) { return ids.all().filter(x => x.card === card); }
};

// ---- the server -------------------------------------------------------------------------
async function call(method, path, body, token) {
  const r = await fetch(API + path, {
    method, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer",
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { "X-Card-Token": token } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  let j = null;
  try { j = await r.json(); } catch (e) {}
  return { status: r.status, ok: r.ok, j: j || {} };
}
// a card's name: "Test card 1", or its place (cards/places.json, by the key the booth stored) and number
let spots = { default: "thingscon", places: [] };
loadPlaces().then(d => { spots = d; });
const label = c => (/^test-/.test(c.id || "") ? "Test card " + (c.no ?? "") : placeName(placeKey(c, spots), spots) + " " + String(c.no ?? "").padStart(3, "0"));
const theirs = () => target === "other";
const pending = {
  get() { try { const v = JSON.parse(localStorage.getItem(PENDING) || "null"); return v && typeof v.code === "string" && Date.now() - v.at < 20 * 60000 ? v : null; } catch (e) { return null; } },
  set(code) { try { localStorage.setItem(PENDING, JSON.stringify({ code, at: Date.now() })); } catch (e) {} },
  drop() { try { localStorage.removeItem(PENDING); } catch (e) {} }
};

// ---- 1. the page opens on the camera; a phone that remembers a card opens that card ---------
function start() {
  // a code shown on another phone (Show my code): connect/#with=<code>. The hash never reaches a server.
  const m = location.hash.match(/^#with=([\w-]{6,20})$/);
  if (m) { pending.set(m[1]); history.replaceState(null, "", location.pathname + location.search); }
  const s = saved.get();
  target = "own";
  // connect/#theirs: the home page's "Connect with someone" opens on scanning their card
  const toTheirs = location.hash === "#theirs";
  if (toTheirs) history.replaceState(null, "", location.pathname + location.search);
  if (s && toTheirs && !pending.get()) { target = "other"; dots = blank(); big = [null, null, null, null]; small = null; cur = null; via = "tap"; return scan(); }
  if (s) return pending.get() ? linkWith({ code: pending.get().code }) : mine();
  dots = blank(); big = [null, null, null, null]; small = null; cur = null; via = "tap";
  if (pending.get()) return codeFirst();
  scan();
}

// someone showed this phone their code, but this phone holds no card yet
function codeFirst() {
  mount(head("Connect", "First, your own card"),
    el("p", "lead", "Someone showed you their card's code. Scan your own card first; then the two cards are linked."),
    el("p", "muted", "Once connected, the two of you see each other's card in its sticker colours."),
    actions(button("Scan my card", "btn", scan)),
    actions(button("Can't scan? Tap your dots instead", "linkbtn", () => check(blankCard()))),
    actions(button("Not now", "linkbtn", () => { pending.drop(); scan(); })));
}

// ---- 1b. scan: the camera, an outline, one picture; the reader runs here ----------------------
const MOCK = new URLSearchParams(location.search).get("mockscan");
let reader = null;
async function loadReader() {
  if (MOCK) return { guideFor: () => null, readCard: async () => {
    await new Promise(r => setTimeout(r, 600));
    if (MOCK === "fail") throw new Error("mock: no card found");
    if (MOCK === "noanchor") return { ok: false, reason: "not-aligned", check: ["Q1", "Q2", "Q3", "Q4", "feel"] };
    return { ok: true, layout: "feel", today: [2, 3, 2, 4], prediction: [4, 4, 4, 4], feel: 2,
      colours: { today: ["red", "blue", "yellow", "green"], prediction: ["yellow", "green", "white", "red"], feel: "blue" },
      check: MOCK === "unsure" ? ["Q4"] : [] };
  } };
  if (!reader) reader = import("./cardreader.js");
  return reader;
}
// The camera is on only while its screen is in front. run counts the camera screens, so an answer
// to the camera question that comes after the visitor has moved on is dropped.
let stream = null, scanning = false, run = 0, away = false;
const stop = () => { if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; };
const leave = () => { scanning = false; run++; stop(); };
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { if (scanning) { away = true; stop(); } }
  else if (away) { away = false; if (scanning) live(); }
});
addEventListener("pagehide", stop);
const byHand = () => check(blankCard());
const tapLabel = () => (theirs() ? "Can't scan? Tap their dots instead" : "Can't scan? Tap your dots instead");

// a photo from the phone's camera app (capture) or its library
function photoInput(capture) {
  const input = el("input");
  input.type = "file"; input.accept = "image/*"; input.className = "photo-in";
  if (capture) input.setAttribute("capture", "environment");
  input.addEventListener("change", async () => {
    const f = input.files && input.files[0];
    if (!f) return;
    let c;
    try { c = await canvasOf(f); } catch (e) { return missed("The picture could not be opened."); }
    readFrame(c, null);
  });
  return input;
}

// 1. a picture first, as on Maks's booth page; the live view one tap away, unless it just failed
function scan(noLive) {
  loadReader().catch(() => {});   // start loading the reader while the visitor takes the picture
  const cam = photoInput(true), any = photoInput(false);
  const canLive = !MOCK && !noLive && !!navigator.mediaDevices?.getUserMedia;
  mount(
    theirs() ? head("Connect", "Connect with their card") : head("Your card", "Connect your card"),
    theirs()
      ? el("p", "lead", "Take a picture of their card to link it with yours. Then the two of you see each other's card in its sticker colours.")
      : el("p", "lead", "Scan your card to read it. Scan someone else's to connect. Your colours are the key to your card: only the people you connect with see them."),
    theirs() ? null : el("p", "muted", "No names. The picture stays on this phone. Then you see your card, and you can comment on it."),
    API ? null : el("p", "note", "This page works on talking.systems. Here it is not connected, so nothing is sent."),
    cam, any,
    stack("stack--s",
      actions(button(MOCK ? "Scan (test)" : "Take a picture", "btn", () => (MOCK ? readFrame(document.createElement("canvas")) : cam.click()))),
      el("p", "note", "The whole card, flat, in good light, with a little room around it. Then check what it read."),
      actions(button("Choose a photo", "linkbtn", () => any.click()), canLive ? button("Use the live camera", "linkbtn", live) : null),
      actions(button(tapLabel(), "linkbtn", byHand))),
    theirs() ? actions(button("Back to my card", "linkbtn", mine)) : null);
}

// the live view: the camera's picture, the card's outline over it, one button
async function live() {
  loadReader().catch(() => {});
  if (!navigator.mediaDevices?.getUserMedia) return scan(true);
  leave();
  const my = run;
  const view = el("div", "scan");
  const video = el("video");
  video.playsInline = true; video.muted = true; video.autoplay = true;
  video.setAttribute("playsinline", "");
  const outline = el("div", "scan__card");
  const mid = el("div", "scan__mid");
  mid.append(outline);
  const brand = el("a", "brand", "talking.systems");
  brand.href = "../";
  const bar = el("div", "scan__bar");
  bar.append(brand, el("h1", "label", theirs() ? "Connect with their card" : "Connect your card"));
  const top = el("div", "scan__top");
  top.append(bar, el("p", "scan__say", "Fill the outline with the card, flat, in good light."));
  const shoot = button("Starting the camera…", "btn", async () => {
    if (!video.videoWidth) return;
    shoot.disabled = true;
    const c = document.createElement("canvas");
    c.width = video.videoWidth; c.height = video.videoHeight;
    c.getContext("2d").drawImage(video, 0, 0);
    // where the outline sat over the video, taken while the video is still on screen
    let guide = null;
    try { guide = (await loadReader()).guideFor(video, outline); } catch (e) {}
    readFrame(c, guide);
  });
  shoot.disabled = true;
  video.addEventListener("loadedmetadata", () => { shoot.disabled = false; shoot.textContent = "Scan"; });
  const bottom = el("div", "scan__bottom");
  bottom.append(shoot, button("Take a picture instead", "linkbtn", () => scan()), button(tapLabel(), "linkbtn", byHand));
  view.append(video, top, mid, bottom);
  screen.textContent = "";
  screen.append(view);
  window.scrollTo(0, 0);
  scanning = true;
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
    if (my !== run) { s.getTracks().forEach(t => t.stop()); return; }     // the visitor has moved on
    stream = s;
    video.srcObject = s;
  } catch (e) { if (my === run) scan(true); }
}

async function readFrame(canvas, guide) {
  mount(head(theirs() ? "Their card" : "Your card", "Reading the card..."), el("p", "muted", "A few seconds. The picture stays on this phone."));
  let r = null;
  try { r = await readAny(await loadReader(), canvas, guide); } catch (e) {}
  if (!r || r.ok === false) return missed();
  check(fromRead(r));
}

function missed(why) {
  mount(head(theirs() ? "Their card" : "Your card", theirs() ? "The scan could not read their card" : "The scan could not read your card"),
    el("p", "lead", why || "Lay the whole card flat in good light, with a little room around it, and take the picture again."),
    stack("stack--s",
      actions(button("Scan again", "btn", () => scan())),
      actions(button(theirs() ? "Tap their dots instead" : "Tap my dots instead", "linkbtn", byHand), theirs() ? button("Back to my card", "linkbtn", mine) : null)));
}

// 2. correct: Maks's check screen; 3. let's go: places and colours to the server
function check(card, message) {
  cur = card;
  via = card.byHand ? "tap" : "scan";
  const go = button("Let's go", "btn", letsGo);
  const left = el("p", "muted");
  const parts = checkParts(cur, () => update());
  function update() {
    const missing = parts.missing();
    const noColour = cur.colours.today.filter(v => !COL(v)).length;
    go.disabled = missing > 0 || noColour > 0;
    left.textContent = missing ? missing + (missing === 1 ? " sticker" : " stickers") + " without a place: tap where " + (missing === 1 ? "it sits." : "they sit.")
      : noColour ? noColour + (noColour === 1 ? " big sticker" : " big stickers") + " without a colour: tap " + (noColour === 1 ? "its" : "their") + " colour." : "";
  }
  // the picture and Let's go; the corrections under "Something wrong? Fix it" (Maks, 11 Dec), open
  // when there is nothing to preview, something must be filled in, or the server said no
  mount(
    head(theirs() ? "Their card" : "Your card", theirs() ? "Check their card" : "Check your card"),
    message ? el("p", "note", message) : null,
    parts.lead,
    parts.pic,
    theirs() ? null : el("p", "muted", "Only you see your colours. Moved a sticker after the booth? Fix it to where it is now."),
    stack("stack--s", left, actions(go), parts.fix),
    actions(button("Scan again", "linkbtn", () => scan()), theirs() ? button("Back to my card", "linkbtn", mine) : button("Back", "linkbtn", start)));
  update();
  if (cur.byHand || message || go.disabled) parts.openFix();
}
function letsGo() {
  dots = { today: [...cur.today], prediction: [...cur.prediction], feel: cur.layout === "feel" ? cur.feel : null };
  big = cur.colours.today.map(COL);
  const sm = cur.colours.prediction.map(COL);
  small = sm.every(Boolean) ? sm : null;
  return theirs() ? linkWith({ ...dots, big, small }) : open();
}
// the server asks for the small stickers' colours when the big ones are all one colour
function needSmall(whose) {
  [0, 1, 2, 3].forEach(i => { if (!COL(cur.colours.prediction[i])) cur.unsure.add(`Q${i + 1}.prediction`); });
  return check(cur, whose + " big stickers are all one colour, so the small stickers' colours are part of the key too. Check them, then Let's go.");
}

async function open() {
  if (!API) return mount(head("Not connected", "This page is not connected here"), el("p", "lead", "Open talking.systems/connect to connect your card."), actions(button("Back", "linkbtn", start)));
  mount(head("Step 2 of 2", "Opening your card..."));
  let r;
  try { r = await call("POST", "/talk/unlock", { ...dots, big, small }); }
  catch (e) { return failed(open, () => check(cur)); }
  if (r.ok && r.j.more === "small") return needSmall("Your");
  if (r.ok && r.j.wrong) {
    const left = Number(r.j.left) || 0;
    return check(cur, "These dots and colours do not open a card. " + (left ? left + (left === 1 ? " try" : " tries") + " left before the card locks for a while. " : "The card is now locked for a while. ") + "Check each sticker against your card.");
  }
  if (r.ok && r.j.token) {
    saved.set({ token: r.j.token, card: r.j.card, now: dots });
    return pending.get() ? linkWith({ code: pending.get().code }) : mine();
  }
  if (r.status === 429 && r.j.error === "locked") {
    const m = Number(r.j.minutes) || 30;
    return mount(head("Locked", "Your card is locked for now"),
      el("p", "lead", "After too many wrong colours the card locks, so nobody can guess their way in. Try again in " + (m >= 90 ? Math.round(m / 60) + " hours." : m + " minutes.")),
      actions(button("Back", "linkbtn", start)));
  }
  if (r.status === 404) return check(cur, "No card from the booth has these dots. Check each sticker against your card. Answered on this site instead? Your card is on the wall as an online card.");
  failed(open, () => check(cur), r.status === 429 ? "Many people are trying right now. Try again in a minute." : null);
}

function failed(again, back, why) {
  mount(head("Not connected", "That did not work"),
    el("p", "lead", why || "The connection failed. Your taps are still here: try again."),
    actions(button("Try again", "btn", again)), actions(button("Back", "linkbtn", back)));
}

// ---- 4. the card, opened ------------------------------------------------------------------
async function mine() {
  const s = saved.get();
  if (!s) return start();
  let d = null;
  if (API) {
    try {
      const r = await call("GET", "/talk/mine", null, s.token);
      if (r.status === 401 || r.status === 404) { saved.drop(); return start(); }
      if (r.ok) d = r.j;
    } catch (e) {}
  }
  const card = d?.card || s.card;
  // your card in its sticker colours, on this phone only (Maks, 11 Dec: "I should see my card in color once logged in")
  myColours = tidy(d?.colours);
  const comments = d?.comments || [];
  const sent = ids.of(card.id);
  target = "own";
  const links = d?.links || [];
  // the sticker on the other pages shows how many cards this one is connected with (js/chrome.js)
  if (d) try { localStorage.setItem("talking-systems-links", JSON.stringify({ n: links.length, at: Date.now() })); } catch (e) {}

  // 1 · the card and the holder's own comment on it
  const mineList = el("ul", "words");
  const STATE = { ok: "Public on your card", no: "Not shown", null: "Waiting for Maks to read it" };
  comments.forEach(c => { const li = el("li"); li.append(el("q", "", c.text), el("span", "muted", " · " + STATE[c.state ?? null])); mineList.append(li); });
  const commentBox = stack("stack--s sec",
    el("h2", "mid", "Comment on your card"),
    el("p", "muted", "What would you add to it? Maks reads each comment first; then it is public on your card, on the wall. No names, please."),
    comments.length ? mineList : null,
    d ? commentForm(card) : el("p", "note", "Could not load your comments right now."));

  // 2 · connect: their card, or my code
  const connectBox = stack("stack--s sec",
    el("div", "kicker", "Step 2"),
    el("h2", "mid", "Connect with someone"),
    el("p", "muted", "Talking with someone who has a card? Scan it to connect the two. Then you both see each other's card in its sticker colours, with its comments, and the wall draws a line between your cards."),
    actions(button("Scan their card", "btn", () => { target = "other"; dots = blank(); big = [null, null, null, null]; small = null; cur = null; via = "tap"; scan(); }),
      button("Show my code", "btn btn--plain", showCode)),
    connected(links));

  const talkBox = stack("stack--s sec",
    el("h2", "mid", "Did this card start a conversation?"),
    sent.length ? el("p", "muted", "You told us " + (sent.length === 1 ? "once" : sent.length + " times") + " from this phone. Thank you.") : null,
    actions(button(sent.length ? "Tell about another one" : "Tell how it went", sent.length ? "btn btn--plain" : "btn", () => { reply = { talk: null, who: null, about: "" }; askTalk(); }),
      sent.length ? button("Delete my last reply", "linkbtn", () => removeReply(sent[sent.length - 1].id)) : null));

  mount(
    head("Step 1 · Your card", label(card)),
    cardRows(card, { feel: !!card.feel, ...(myColours ? { colours: myColours } : {}) }),
    madeOf(card),
    roomOf(card),
    card.wish ? el("p", "", "Is this where you want it to go? " + (WISH[card.wish] || card.wish) + ".") : null,
    commentBox,
    connectBox,
    talkBox,
    stack("stack--s sec",
      actions((() => { const a = el("a", "btn btn--plain", "See the wall"); a.href = "../prediction/wall.html"; return a; })(),
        (() => { const a = el("a", "btn btn--plain", "Close"); a.href = "../"; return a; })()),
      el("p", "muted", "This phone remembers your card: Close keeps it, so you can come back without your stickers' colours."),
      actions(button("Forget this card on this phone", "linkbtn", () => { saved.drop(); start(); }))));
}
// the text the booth makes of the card, as on the wall's card view (Maks, 11 Dec: "what the booth makes of it")
function madeOf(card) {
  const full = a => Array.isArray(a) && a.length === B.axes.length && a.every(v => v >= 1 && v <= B.steps);
  if (!full(card.today) || !full(card.prediction)) return null;
  return reading(card, "How your prediction might be interpreted");
}
// the card against its room: the other cards from the same place (Maks, 11 Dec: "add info on how does a
// card compares to the answers in the room"). Drawn once the cards are in; with fewer than three others
// from its place, against every card so far. Wording: Claude's draft.
let roomsIn = null;
function roomOf(card) {
  if (!full(card)) return null;
  const box = stack("stack--s sec");
  box.hidden = true;
  roomsIn = roomsIn || loadCards();
  roomsIn.then(() => {
    const r = roomFor(card, PLACES, true);
    if (!r) return;
    box.append(
      el("div", "kicker", "Your card and the room"),
      el("h2", "mid", r.where ? "Next to the other cards from " + r.where : "Next to every other card"),
      el("p", "", r.said.join(" ")),
      el("p", "muted small", r.scale),
      pairBlock(card, r.room, r.name, true, myColours));
    box.hidden = false;
  }).catch(() => {});
  return box;
}
const linkTo = (text, cls) => { const a = el("a", cls, text); a.href = "connections.html"; return a; };
// the cards this one is connected with, newest first, each opening on Your connections in its sticker
// colours (Maks, 11 Dec: "i want to see list of connected cards when logged in on connect")
function connected(links) {
  const cards = links.filter(l => l.other).slice().reverse();
  if (!cards.length) return null;
  const grid = el("div", "cardgrid");
  cards.forEach(l => {
    const c = l.other;
    const a = el("a", "cardtile");
    a.href = "connections.html#c-" + encodeURIComponent(c.id);
    a.append(cardRows(c, { small: true, feel: !!c.feel }), el("span", "cardtile__label", label(c)));
    a.setAttribute("aria-label", "Connected card: " + label(c));
    grid.append(a);
  });
  return stack("stack--s connected",
    el("h3", "label", cards.length === 1 ? "Connected with 1 card" : "Connected with " + cards.length + " cards"),
    grid,
    actions(linkTo("Your connections", "btn btn--plain")));
}

// the holder's comment on their own card: held until Maks approves it, then public on the card
function commentForm(card) {
  const form = el("form", "stack stack--s form");
  const lab = el("label", "", "Your comment");
  lab.htmlFor = "my-comment";
  const ta = el("textarea");
  ta.id = "my-comment"; ta.maxLength = 280; ta.rows = 3;
  const sendIt = el("button", "btn", "Send");
  sendIt.type = "submit";
  const msg = el("p", "note");
  msg.setAttribute("aria-live", "polite");
  form.append(lab, ta, actions(sendIt), msg);
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const text = ta.value.trim();
    if (!text) { msg.textContent = "Write something first."; return; }
    const s = saved.get();
    if (!s) return start();
    sendIt.disabled = true; msg.textContent = "Sending...";
    try {
      const r = await call("POST", "/talk/comment", { text }, s.token);
      if (r.status === 429) throw new Error("Many comments are coming in right now. Try again in a minute.");
      if (r.status === 401) { saved.drop(); return start(); }
      if (!r.ok) throw new Error("That did not work. Try again later.");
      return mine();
    } catch (err) { msg.textContent = err.message; }
    sendIt.disabled = false;
  });
  return form;
}

// ---- 4b. another card: link and compare ---------------------------------------------------------
// body: the other card's dots and colours (scan or taps), or {code} (shown on their screen)
async function linkWith(body) {
  const s = saved.get();
  if (!s) return start();
  if (!API) return mount(head("Not connected", "This page is not connected here"), el("p", "lead", "Open talking.systems/connect to connect two cards."), actions(button("Back", "linkbtn", start)));
  mount(head("Connect", "Linking the two cards..."));
  let r;
  try { r = await call("POST", "/talk/link", body, s.token); }
  catch (e) { return failed(() => linkWith(body), mine); }
  const byCode = typeof body.code === "string";
  if (byCode && r.status !== 429) pending.drop();
  if (r.status === 401) { saved.drop(); return start(); }
  if (r.ok && r.j.self) {
    target = "own";
    return mount(head("Connect", "That is your own card"),
      el("p", "lead", byCode ? "This code is for the card this phone already holds." : "To connect, scan the other person's card, or let them scan your code."),
      actions(button("Back to my card", "btn", mine)));
  }
  if (r.ok && r.j.link) { target = "own"; return compare(r.j, true); }
  if (byCode) return mount(head("Connect", "This code no longer works"),
    el("p", "lead", "A code is good for 15 minutes. Ask them to show it again, or scan their card."),
    actions(button("Back to my card", "btn", mine)));
  if (r.ok && r.j.more === "small") return needSmall("Their");
  if (r.ok && r.j.wrong) {
    const left = Number(r.j.left) || 0;
    const msg = (left ? left + (left === 1 ? " try" : " tries") + " left before their card locks for a while. " : "Their card is now locked for a while. ");
    return check(cur, "These dots and colours do not match a card. " + msg + "Check each sticker against their card.");
  }
  if (r.status === 429 && r.j.error === "locked") return mount(head("Locked", "Their card is locked for now"),
    el("p", "lead", "After too many wrong colours a card locks for a while. Let them show you their code instead."),
    actions(button("Back to my card", "btn", mine)));
  if (r.status === 404) return check(cur, "No card from the booth has these dots. Check each sticker against their card.");
  failed(() => linkWith(body), mine, r.status === 429 ? "Many people are connecting right now. Try again in a minute." : null);
}

// how far apart two cards are on each question: today and prediction together
function starter(me, other) {
  const gap = B.axes.map((ax, a) => Math.abs((me.today[a] || 0) - (other.today[a] || 0)) + Math.abs((me.prediction[a] || 0) - (other.prediction[a] || 0)));
  const most = Math.max(...gap), a = gap.indexOf(most);
  return { a, most, near: most <= 1 };
}
function feelTag(c) {
  if (!c.feel) return null;
  const t = el("span", "chiprow");
  const i = el("i", "colourdot"); i.style.setProperty("--c", FEELCOL[c.feel - 1]);
  const w = el("span"); w.append(i, "Hopeful: " + B.levels[c.feel - 1]);
  t.append(w);
  return t;
}
function compare(d, fresh) {
  const me = d.me, other = d.other, l = d.link;
  const st = starter(me, other);
  const side = (c, who) => { const box = el("div", "cardtile"); box.append(cardRows(c, { small: true, feel: !!c.feel, ...(c === me && myColours ? { colours: myColours } : {}) }), el("span", "cardtile__label", who), feelTag(c) || el("span")); return box; };
  const pair = el("div", "pair");
  pair.append(side(me, "You · " + label(me)), side(other, "Them · " + label(other)));
  const step = (c, a) => "today " + B.levels[c.today[a] - 1] + ", going to " + B.levels[c.prediction[a] - 1];
  mount(
    head(fresh && l.made ? "Connected" : "Your conversation", st.near ? "You two see it almost the same." : "You disagree most on: " + B.axes[st.a].q),
    st.near ? el("p", "lead", "Where do you still differ?")
      : el("p", "muted", "You: " + step(me, st.a) + ". Them: " + step(other, st.a) + "."),
    pair,
    el("p", "muted", "You are connected. On your connections you both see each other's card in its sticker colours, with its comments. The wall draws a line between your two cards."),
    actions(linkTo("See your connections", "btn")),
    actions(button("Back to my card", "linkbtn", mine)));
}
// "Show my code": a QR code on screen for the other phone's camera, good for 15 minutes. While it is
// shown, this phone asks every few seconds whether the link has been made, and then shows it.
async function showCode() {
  const s = saved.get();
  if (!s) return start();
  if (!API) return mount(head("Not connected", "This page is not connected here"), el("p", "lead", "Open talking.systems/connect to show your code."), actions(button("Back", "linkbtn", mine)));
  mount(head("Your code", "Making your code..."));
  let r;
  try { r = await call("POST", "/talk/code", null, s.token); } catch (e) { return failed(showCode, mine); }
  if (!r.ok || !r.j.code) return failed(showCode, mine, r.status === 429 ? "Many people are connecting right now. Try again in a minute." : null);
  const url = location.origin + location.pathname + "#with=" + r.j.code;
  const box = el("div", "qrbox");
  box.append(qrSvg(url));
  const status = el("p", "note");
  status.setAttribute("aria-live", "polite");
  const before = new Set();
  try { const m = await call("GET", "/talk/mine", null, s.token); (m.j.links || []).forEach(l => before.add(l.id)); } catch (e) {}
  mount(head("Your code", "Let them scan this"),
    el("p", "lead", "With their phone's own camera. It connects your two cards: then you both see each other's card in its sticker colours."),
    box,
    status,
    el("p", "muted", "Good for 15 minutes. No card on their phone yet? They connect their own first, then the link completes."),
    actions(button("Back to my card", "linkbtn", mine)));
  const my = ++codeRun, until = Date.parse(r.j.until) || Date.now() + 15 * 60000;
  const poll = async () => {
    if (my !== codeRun || !box.isConnected) return;
    if (Date.now() > until) { status.textContent = "This code has run out. Go back and show a new one."; box.style.opacity = ".25"; return; }
    try {
      const m = await call("GET", "/talk/mine", null, s.token);
      const fresh = (m.j.links || []).find(l => !before.has(l.id));
      if (fresh && my === codeRun && box.isConnected) return compare({ link: { ...fresh, made: true }, me: m.j.card, other: fresh.other }, true);
    } catch (e) {}
    setTimeout(poll, 4000);
  };
  setTimeout(poll, 4000);
}
let codeRun = 0;

// ---- 5. "Did this card start a conversation?" (as on the old talk page) --------------------
function askTalk() {
  mount(head("Question", "Did this card start a conversation?"),
    choices("Did this card start a conversation?", TALK, reply.talk, v => { reply.talk = v; if (v === "none") send(); else askWho(); }),
    actions(button("Back", "linkbtn", mine)));
}
function askWho() {
  mount(head("Question", "Who with?"),
    choices("Who with?", WHO, reply.who, v => { reply.who = v; askAbout(); }),
    actions(button("Back", "linkbtn", askTalk)));
}
function askAbout() {
  const f = el("div", "field");
  const l = el("label", "", "One line, optional"); l.htmlFor = "t-about";
  const i = el("input"); i.type = "text"; i.id = "t-about"; i.maxLength = 120; i.autocomplete = "off";
  i.placeholder = "No names, please."; i.value = reply.about;
  f.append(l, i);
  mount(head("Last question", "What did you talk about?"),
    stack("form", f),
    actions(button("Send", "btn", () => { reply.about = i.value.replace(/\s+/g, " ").trim().slice(0, 120); send(); })),
    actions(button("Back", "linkbtn", () => { reply.about = i.value; askWho(); })));
}
async function send() {
  const s = saved.get();
  mount(head("", "Sending..."));
  const none = reply.talk === "none";
  const body = { talk: reply.talk, who: none ? null : reply.who, about: none ? "" : reply.about };
  try {
    const r = await call("POST", "/talk/reply", body, s.token);
    if (!r.ok || typeof r.j.id !== "string") throw new Error(r.status);
    ids.add(r.j.id, s.card.id);
    mount(head("Sent", "Thank you. Your card now counts on the wall."),
      actions(button("Back to my card", "btn", mine)));
  } catch (e) {
    failed(send, none ? askTalk : askAbout);
  }
}
async function removeReply(id) {
  mount(head("", "Deleting..."));
  try {
    const r = await fetch(API + "/talk/reply/" + encodeURIComponent(id), { method: "DELETE", credentials: "omit", referrerPolicy: "no-referrer" });
    if (!r.ok && r.status !== 404) throw new Error(r.status);
    ids.drop(id);
    mount(head("Deleted", "Your reply is deleted."), actions(button("Back to my card", "btn", mine)));
  } catch (e) { failed(() => removeReply(id), mine); }
}

start();
