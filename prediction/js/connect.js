// The card page (talking.systems/connect/, since 7 Dec): where a booth card comes back to the site.
// The QR code on the card opens it; talking.systems/talk/ and /prediction/talk/ forward here.
//
// The wall shows where every sticker went, never which colours were picked (Maks: "We show where
// your stickers went, never which colours you picked. The colours are your key."). So:
//   1. Scan (first, experimental; Maks, 7 Dec: "fine to have nice scanning as long as we have a
//      fallback with input"). The page opens on it (Maks, 7 Dec: "opening access to the camera by
//      default and having a button", "a full-screen page with minimal UI"): the camera's picture
//      fills the screen, a card outline, one button, and under it the way to the fallback. A phone
//      that remembers a card opens that card instead, and no camera is asked for. The card reader runs
//      in the browser (./cardreader.js, copied from s3/prototypes/card-reader/browser, plain JS, no
//      OpenCV: readCard(canvas, {guide}) -> {ok, today, prediction, feel, colours, check}, its
//      README); the picture never leaves the phone. ok: false (the printed dots did not anchor the
//      grid) is no read at all: nothing is filled in from it. A clean read shows "Is this your
//      card?" and opens it with the read positions and all eight colours. A refused camera, a failed
//      read or an unsure one drops into the fallback with whatever was read filled in.
//   2. Fallback, the part that must always work: the visitor copies the dots on their card (as it
//      is now: 8 taps, plus the feeling), the site says how many booth cards have dots like these
//      (POST /talk/find), then they pick the colour of each big sticker (4 taps; the small ones too
//      when the big ones are all one colour).
//   POST /talk/unlock checks positions and colours on the server, where the colours are kept.
//   5 wrong tries lock the card for a while (30 min, then longer).
//   3. Their card opens: its dots, their wish, the comments approved on it (GET /talk/mine), and
//      "Did this card start a conversation?" (POST /talk/reply, linked to the card by its token).
//   4. Another card (8 Dec, Maks: "Scan your card to see it. Scan someone else's to connect."): a
//      phone that holds card A and reads card B (scan, taps, or the code B's holder shows on screen,
//      read with any phone camera) never opens B and never shows B's comments: it links A and B
//      (POST /talk/link). Then the two cards side by side, the question they differ on most as a
//      way in, and after the talk "Did it move anything?": the dot the holder would move, or "No,
//      same" (POST /talk/link/move). The wall draws a line between linked cards. A phone without a
//      card that opens a code connects its own card first; the link completes after that.
// The token stays on this phone (localStorage) until "Forget this card". No names, no photo sent.
// ?mockscan=ok|unsure|fail|noanchor stands in for the reader when testing (the local test card t-001);
// with it the page opens without the camera, on the plain page a refused camera gets.
import { BOOTH as B } from "./content.js";
import { el } from "./dots.js";
import { cardRows } from "./hist.js";
import { createScale } from "./scale.js";
import { API } from "../talk/config.js";
import { FEELCOL } from "./piles.js";
import { svg as qrSvg } from "./qr.js";
import { loadPlaces, placeKey, placeName } from "./places.js";

const KEY = "talking-systems-card";                    // {token, card, now}: the card opened on this phone
const REPLIES = "prediction-booth-talk-replies";       // reply ids, so a reply can be deleted (as before)
const PENDING = "talking-systems-pending-link";        // {code, at}: a code opened before this phone had a card
const COLOURS = [["red", "Red", "#e8483b"], ["yellow", "Yellow", "#f4c22f"], ["green", "Green", "#3cae5c"],
  ["blue", "Blue", "#3b80db"], ["pink", "Pink", "#f07db3"], ["white", "White", "#f3efe6"]];
const TALK = [["none", "No"], ["one", "One"], ["several", "Several"]];
const WHO = [["new", "Someone new"], ["little", "Someone I know a little"], ["well", "Someone I know well"]];
const MOVED = [["yes", "Yes"], ["partly", "Partly"], ["no", "No"]];
const WISH = { yes: "Yes", partly: "Partly", no: "No" };

const screen = document.getElementById("screen");
const blank = () => ({ today: [null, null, null, null], prediction: [null, null, null, null], feel: null });
let dots = blank();
let big = [null, null, null, null], small = null;
let read = null;        // what the scan read: {today, prediction, feel, big, small, unsure[]}
let via = "tap";        // "scan" when the colours sent are the scan's
let target = "own";     // "other": the card being read is someone else's, to link with (never to open)
let reply = { talk: null, who: null, moved: null, about: "" };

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
  d.append(brand, ...nodes.filter(Boolean));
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
  drop() { try { localStorage.removeItem(KEY); } catch (e) {} }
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
  if (s) return pending.get() ? linkWith({ code: pending.get().code }) : mine();
  dots = blank(); big = [null, null, null, null]; small = null; read = null; via = "tap";
  if (pending.get()) return codeFirst();
  scan();
}

// someone showed this phone their code, but this phone holds no card yet
function codeFirst() {
  mount(head("Connect", "First, your own card"),
    el("p", "lead", "Someone showed you their card's code. Scan your own card first; then the two cards are linked."),
    el("p", "muted", "They won't see your comments, and you won't see theirs."),
    actions(button("Scan my card", "btn", scan)),
    actions(button("Can't scan? Tap your dots instead", "linkbtn", () => copy())),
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
    return { ok: true, rows: { today: [2, 3, 2, 4], prediction: [4, 4, 4, 4], feel: 2 },
      colours: { today: ["red", "blue", "yellow", "green"], prediction: ["pink", "pink", "white", "red"], feel: "blue" },
      check: MOCK === "unsure" ? ["Q4.today"] : [] };
  } };
  if (!reader) reader = import("./cardreader.js");
  return reader;
}
// the reader's answer, whatever its exact shape, as this page uses it
const STEP = v => (Number.isInteger(v) && v >= 1 && v <= 5 ? v : null);
const COL = v => { const c = String(v || "").replace("inside ", "").trim(); return COLOURS.some(x => x[0] === c) ? c : null; };
function adapt(r) {
  let src = r?.rows && !Array.isArray(r.rows) ? r.rows : r || {};
  if (Array.isArray(r?.rows)) src = { today: r.rows.map(x => x?.today), prediction: r.rows.map(x => x?.prediction ?? x?.pred), feel: r.feel ?? r.rows.feel };
  const four = (a, f) => [0, 1, 2, 3].map(i => f(Array.isArray(a) ? a[i] : null));
  const c = r?.colours || {};
  const out = { today: four(src.today, STEP), prediction: four(src.prediction, STEP), feel: STEP(src.feel),
    big: four(c.today, COL), small: four(c.prediction, COL) };
  const unsure = new Set((r?.check || []).map(x => Number(String(x).match(/Q(\d)/)?.[1])).filter(n => n >= 1 && n <= 4));
  [0, 1, 2, 3].forEach(i => { if (out.today[i] == null || out.prediction[i] == null || out.big[i] == null) unsure.add(i + 1); });
  out.unsure = [...unsure].sort();
  out.clean = !out.unsure.length && !(r?.check || []).length && out.small.every(Boolean);
  return out;
}

// The camera is on only while its screen is in front. run counts the camera screens, so an answer
// to the camera question that comes after the visitor has moved on is dropped.
let stream = null, scanning = false, run = 0, away = false;
const stop = () => { if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; };
const leave = () => { scanning = false; run++; stop(); };
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { if (scanning) { away = true; stop(); } }
  else if (away) { away = false; if (scanning) scan(); }
});
addEventListener("pagehide", stop);

async function scan() {
  loadReader().catch(() => {});   // start loading the reader while the visitor lines up the card
  if (MOCK || !navigator.mediaDevices?.getUserMedia) return noCamera();
  leave();
  const my = run;
  // the whole screen: the camera's picture, the card's outline over it, and as little else as will do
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
  top.append(bar, el("p", "scan__say", theirs()
    ? "Scan their card to link it with yours. You won't see their comments."
    : "Scan your card to see it. Scan someone else's to connect."));
  const shoot = button("Starting the camera…", "btn", async () => {
    if (!video.videoWidth) return;
    shoot.disabled = true;
    const c = document.createElement("canvas");
    c.width = video.videoWidth; c.height = video.videoHeight;
    c.getContext("2d").drawImage(video, 0, 0);
    // where the outline sat over the video, taken while the video is still on screen: it helps the
    // reader find a black card on a dark table
    let guide = null;
    try { guide = (await loadReader()).guideFor(video, outline); } catch (e) {}
    readFrame(c, guide);
  });
  shoot.disabled = true;
  video.addEventListener("loadedmetadata", () => { shoot.disabled = false; shoot.textContent = "Scan"; });
  const bottom = el("div", "scan__bottom");
  bottom.append(shoot,
    button(theirs() ? "Can't scan? Tap their dots instead" : "Can't scan? Tap your dots instead", "linkbtn", () => copy()),
    theirs() ? button("Back to my card", "linkbtn", mine) : null,
    el("p", "note", (API ? "Fill the outline with the card, flat, in good light. Scanning is experimental. " : "This page works on talking.systems. Here it is not connected, so nothing is sent. ") + "No names. The picture stays on this phone."));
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
  } catch (e) { if (my === run) noCamera(); }
}

// No live camera here (refused, none, or not https), or the test stand-in: a plain page that says
// what this is, and one picture through the phone's own camera app (a file input).
function noCamera() {
  const input = el("input");
  input.type = "file"; input.accept = "image/*"; input.setAttribute("capture", "environment"); input.className = "photo-in";
  input.addEventListener("change", async () => {
    const f = input.files && input.files[0];
    if (!f) return;
    try {
      const img = await createImageBitmap(f, { imageOrientation: "from-image" });
      const c = document.createElement("canvas");
      c.width = img.width; c.height = img.height;
      c.getContext("2d").drawImage(img, 0, 0);
      readFrame(c);
    } catch (e) { copy("The picture could not be opened. Tap your dots instead."); }
  });
  mount(
    theirs() ? head("Connect", "Connect with their card") : head("Your card", "Connect your card"),
    theirs()
      ? el("p", "lead", "Take a picture of their card to link it with yours. You won't see their comments, and they won't see yours.")
      : el("p", "lead", "Scan your card to see it. Scan someone else's to connect. The colours of your stickers are your key: the wall shows where your stickers went, never which colours you picked."),
    theirs() ? null : el("p", "muted", "No names. The picture stays on this phone. Then you see your card, the comments people left on it, and you can say if it started a conversation."),
    API ? null : el("p", "note", "This page works on talking.systems. Here it is not connected, so nothing is sent."),
    input,
    stack("stack--s",
      actions(button(MOCK ? "Scan (test)" : "Take a picture", "btn", () => (MOCK ? readFrame(document.createElement("canvas")) : input.click()))),
      el("p", "note", "Take a picture of the whole card, flat, in good light. Scanning is experimental. If it misses, tap " + (theirs() ? "their" : "your") + " dots.")),
    actions(button(theirs() ? "Can't scan? Tap their dots instead" : "Can't scan? Tap your dots instead", "linkbtn", () => copy())),
    theirs() ? actions(button("Back to my card", "linkbtn", mine)) : null);
}

// The reader is set for the booth card, whose fifth row is the feeling. If it cannot line that up,
// it tries the pilot card of 2 Dec (a years line as the fifth row). A picture with no outline (the
// phone's camera app) where the card fills the whole frame has no edges to find: then the whole
// picture is taken as the card. The first read that lines up wins.
async function readAny(mod, canvas, guide) {
  const whole = [[0, 0], [canvas.width, 0], [canvas.width, canvas.height], [0, canvas.height]];
  const tries = [[guide, "feel"], [guide, "years"]];
  if (!guide) tries.push([whole, "feel"], [whole, "years"]);
  let r = null;
  try {
    for (const [g, layout] of tries) {
      if (mod.configure) mod.configure({ layout });
      r = await mod.readCard(canvas, g ? { guide: g, noThrow: true } : { noThrow: true });
      if (r && r.ok !== false) break;
    }
  } finally { if (mod.configure) mod.configure({ layout: "feel" }); }
  return r;
}

async function readFrame(canvas, guide) {
  mount(head("Step 1 of 2", "Reading your card..."), el("p", "muted", "This takes a few seconds. The picture stays on this phone."));
  let raw;
  try {
    raw = await readAny(await loadReader(), canvas, guide);
  } catch (e) { raw = null; }
  // no read: the reader failed, or it could not line up the card's printed dots (ok: false), when
  // its dots may be a whole row off. Nothing is filled in from it.
  if (!raw || raw.ok === false) return missed();
  const r = adapt(raw);
  read = r;
  // fill in the fallback with what was read, so an unsure scan costs only the unsure taps
  dots = { today: [...r.today], prediction: [...r.prediction], feel: r.feel };
  big = [...r.big];
  if (!r.clean) {
    const qs = r.unsure.length ? r.unsure.join(r.unsure.length === 2 ? " and " : ", ").replace(/, (\d)$/, " and $1") : "";
    return copy("The scan filled in what it read" + (qs ? " but was not sure about question " + qs : "") + ". Check the dots against " + (theirs() ? "their" : "your") + " card, then the colours.");
  }
  // their card: no "is this your card?", the link is made at once (the colours are checked as for unlock)
  if (theirs()) { via = "scan"; small = [...r.small]; return linkWith({ ...dots, big, small }); }
  confirmScan();
}

function missed() {
  mount(head("Step 1 of 2", theirs() ? "The scan could not read their card" : "The scan could not read your card"),
    el("p", "lead", "Lay the whole card flat in good light and fill the outline, or tap " + (theirs() ? "their" : "your") + " dots instead."),
    el("p", "note", "Scanning is experimental."),
    actions(button("Scan again", "btn", scan)),
    actions(button(theirs() ? "Tap their dots instead" : "Tap my dots instead", "linkbtn", () => { dots = blank(); big = [null, null, null, null]; read = null; copy(); })),
    theirs() ? actions(button("Back to my card", "linkbtn", mine)) : null);
}

function confirmScan() {
  const chips = el("div", "stack stack--s");
  B.axes.forEach((ax, a) => {
    const row = el("div", "chiprow");
    const chip = (c, t) => { const i = el("i", "colourdot"); i.style.setProperty("--c", COLOURS.find(x => x[0] === c)?.[2] || "transparent"); const w = el("span"); w.append(i, t); return w; };
    row.append(el("span", "line__name", (a + 1) + "."), chip(read.big[a], "big"), chip(read.small[a], "small"));
    chips.append(row);
  });
  mount(
    head("Step 2 of 2", "Is this your card?"),
    cardRows({ id: "scan", today: dots.today, prediction: dots.prediction, feel: dots.feel }, { feel: !!dots.feel }),
    stack("stack--s", el("p", "muted", "The colours it read (only you see them):"), chips),
    actions(button("Yes, open my card", "btn", () => { via = "scan"; small = [...read.small]; open(); })),
    actions(button("No, let me check the dots", "linkbtn", () => copy())));
}

// ---- 2. copy the dots: one line per sticker, as on the card ------------------------------
function line(name, keyCls, get, set, onChange) {
  const row = el("div", "line");
  const lab = el("div", "line__label");
  const nm = el("div", "line__name");
  nm.append(el("i", "key " + keyCls), document.createTextNode(name));
  lab.append(nm);
  const mode = keyCls === "key--today" ? "today" : "pred";
  const scale = createScale({ label: name, onPick: i => { set(i); paint(); onChange(); } });
  scale.el.classList.add("scale--" + mode);
  const paint = () => scale.set(mode === "pred" ? { today: null, pred: get(), mode: "pred" } : { today: get(), pred: null, mode: "today" });
  const body = el("div", "line__body");
  body.append(scale.el);
  row.append(lab, body);
  paint();
  return row;
}
function copy(message) {
  via = "tap"; small = null;
  const find = button("Find my card", "btn", look);
  const left = el("p", "muted");
  const check = () => {
    const missing = [...dots.today, ...dots.prediction].filter(v => v == null).length;
    find.disabled = missing > 0;
    left.textContent = missing ? missing + (missing === 1 ? " dot" : " dots") + " to go. The last row is optional." : "";
  };
  const blocks = B.axes.map((ax, a) => {
    const ends = el("div", "line line--ends");
    const poles = el("div", "poles");
    poles.append(el("span", "", ax.l), el("span", "", ax.r));
    ends.append(el("div"), poles);
    const board = el("div", "lines");
    board.append(ends,
      line("Big sticker", "key--today", () => dots.today[a], v => { dots.today[a] = v; }, check),
      line("Small sticker", "key--pred", () => dots.prediction[a], v => { dots.prediction[a] = v; }, check));
    return stack("stack--s", el("h2", "mid", (a + 1) + ". " + ax.q), board);
  });
  const fe = el("div", "line line--ends");
  const fp = el("div", "poles");
  fp.append(el("span", "", B.feel.l), el("span", "", B.feel.r));
  fe.append(el("div"), fp);
  const fboard = el("div", "lines");
  fboard.append(fe, line("Sticker", "key--pred", () => dots.feel, v => { dots.feel = v; }, check));
  mount(
    head("Step 1 of 2", theirs() ? "Copy the dots on their card" : "Copy the dots on your card"),
    el("p", "lead", theirs() ? "Tap where each sticker sits on their card now." : "Tap where each sticker sits on your card now. If you moved a sticker after the booth, tap where it is now."),
    typeof message === "string" ? el("p", "note", message) : null,
    ...blocks,
    stack("stack--s", el("h2", "mid", B.feel.q), fboard),
    left,
    actions(find, button("Back", "linkbtn", theirs() ? mine : start)));
  check();
}

async function look() {
  if (!API) return colours();
  mount(head("Step 1 of 2", "Looking for your card..."));
  try {
    const r = await call("POST", "/talk/find", dots);
    if (!r.ok) throw new Error(r.status);
    if (!r.j.count) return notFound();
    if (theirs()) return colours(r.j.count);
    colours(r.j.count);
  } catch (e) { failed(look, copy); }
}
function notFound() {
  mount(
    head("Step 1 of 2", "No card from the booth has these dots"),
    el("p", "lead", "Check each dot against your card. Only cards scanned at the booth can be connected."),
    el("p", "muted", "Answered on this site instead? Your card is on the wall as an online card."),
    actions(button("Check my dots", "btn", copy)));
}

// ---- 3. the key: the colour of each big sticker (then the small ones, if needed) ----------
function swatches(label, current, onPick) {
  const group = el("div", "swatches");
  group.setAttribute("role", "radiogroup");
  group.setAttribute("aria-label", label);
  COLOURS.forEach(([value, name, hex]) => {
    const b = el("button", "swatch");
    b.type = "button";
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", value === current ? "true" : "false");
    b.setAttribute("aria-label", name);
    b.title = name;
    b.style.setProperty("--c", hex);
    b.addEventListener("click", () => {
      group.querySelectorAll(".swatch").forEach(x => x.setAttribute("aria-checked", x === b ? "true" : "false"));
      onPick(value);
    });
    group.append(b);
  });
  return group;
}
function colours(count, kind = "big", message) {
  const list = kind === "big" ? big : small;
  const go = button(theirs() ? "Link the two cards" : "Open my card", "btn", () => (theirs() ? linkWith({ ...dots, big, small }) : open()));
  const check = () => { go.disabled = list.some(v => v == null); };
  const rowsOf = B.axes.map((ax, a) => stack("stack--s colourrow",
    el("div", "line__name", (a + 1) + ". " + ax.q),
    swatches("Question " + (a + 1) + ", " + (kind === "big" ? "big" : "small") + " sticker", list[a], v => { list[a] = v; check(); })));
  mount(
    head("Step 2 of 2", kind === "big" ? "What colour is each big sticker?" : "And each small sticker?"),
    el("p", "lead", kind === "big"
      ? "The big sticker is today, under the line." + (count > 1 ? " " + count + " cards have dots like " + (theirs() ? "theirs: the colours tell which one is theirs." : "yours: the colours tell which one is yours.") : "")
      : (theirs() ? "Their big stickers are all one colour, so the small ones are part of the key too." : "Your big stickers are all one colour, so the small ones are part of your key too.")),
    message ? el("p", "note", message) : null,
    ...rowsOf,
    actions(go, button("Back", "linkbtn", kind === "big" ? copy : () => colours(count))));
  check();
}

async function open() {
  if (!API) return mount(head("Not connected", "This page is not connected here"), el("p", "lead", "Open talking.systems/connect to connect your card."), actions(button("Back", "linkbtn", start)));
  mount(head("Step 2 of 2", "Opening your card..."));
  let r;
  try { r = await call("POST", "/talk/unlock", { ...dots, big, small }); }
  catch (e) { return failed(open, () => colours()); }
  if (r.ok && r.j.more === "small") { small = read ? [...read.small] : [null, null, null, null]; return colours(0, "small"); }
  if (r.ok && r.j.wrong) {
    const left = Number(r.j.left) || 0;
    if (via === "scan") return copy("The scan did not open a card. " + (left ? left + (left === 1 ? " try" : " tries") + " left before the card locks for a while. " : "The card is now locked for a while. ") + "Check the dots against your card, then the colours.");
    if (small) small = [null, null, null, null];
    return colours(0, "big", left
      ? "These colours do not open a card with these dots. " + left + (left === 1 ? " try" : " tries") + " left before the card locks for a while."
      : "These colours do not open a card with these dots, and the card is now locked for a while. Try again later, or check your dots.");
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
  if (r.status === 404) return via === "scan" ? copy("No card from the booth matched the scan. Check the dots against your card.") : notFound();
  failed(open, () => colours(), r.status === 429 ? "Many people are trying right now. Try again in a minute." : null);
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
  const comments = d?.comments || [];
  const sent = ids.of(card.id);
  target = "own";
  const links = d?.links || [];
  const linkList = el("ul", "links");
  links.forEach(l => { const li = el("li"); li.append(button(label(l.other) + (l.moved?.length ? " · you moved a dot" : ""), "linkbtn", () => compare({ link: l, me: card, other: l.other }))); linkList.append(li); });
  const meetBox = stack("stack--s",
    el("h2", "mid", "Talking with someone?"),
    el("p", "muted", "Scan their card to connect the two. You won't see their comments, and they won't see yours. The wall draws a line between your cards."),
    actions(button("Scan their card", "btn", () => { target = "other"; dots = blank(); big = [null, null, null, null]; small = null; read = null; via = "tap"; scan(); })),
    actions(button("Show my code", "btn btn--plain", showCode)),
    links.length ? stack("stack--s", el("p", "muted", links.length === 1 ? "Your card is connected with:" : "Your card is connected with " + links.length + " cards:"), linkList) : null);

  const talkBox = stack("stack--s",
    el("h2", "mid", "Did this card start a conversation?"),
    sent.length ? el("p", "muted", "You told us " + (sent.length === 1 ? "once" : sent.length + " times") + " from this phone. Thank you.") : null,
    actions(button(sent.length ? "Tell about another one" : "Tell how it went", sent.length ? "btn btn--plain" : "btn", () => { reply = { talk: null, who: null, moved: null, about: "" }; askTalk(); })),
    sent.length ? actions(button("Delete my last reply", "linkbtn", () => removeReply(sent[sent.length - 1].id))) : null);

  const list = el("ul", "words");
  comments.forEach(c => { const li = el("li"); li.append(el("q", "", c.text)); list.append(li); });
  const commentBox = stack("stack--s",
    el("h2", "mid", "Comments on your card"),
    comments.length ? list : el("p", "muted", "None yet. Anyone looking at the wall can open your card and leave one; Maks reads each one before it reaches you."),
    d ? null : el("p", "note", "Could not load the comments right now."));

  mount(
    head("Your card", label(card)),
    cardRows(card, { feel: !!card.feel }),
    card.wish ? el("p", "", "Is this where you want it to go? " + (WISH[card.wish] || card.wish) + ".") : null,
    meetBox,
    commentBox,
    talkBox,
    stack("stack--s",
      actions((() => { const a = el("a", "btn btn--plain", "See the wall"); a.href = "../prediction/wall.html"; return a; })()),
      el("p", "muted", "This phone remembers your card, so you can come back without your stickers' colours."),
      actions(button("Forget this card on this phone", "linkbtn", () => { saved.drop(); start(); }))));
}

// ---- 4b. another card: link, compare, and what moved -------------------------------------------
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
  if (r.ok && r.j.more === "small") { small = read ? [...read.small] : [null, null, null, null]; return colours(0, "small"); }
  if (r.ok && r.j.wrong) {
    const left = Number(r.j.left) || 0;
    const msg = (left ? left + (left === 1 ? " try" : " tries") + " left before their card locks for a while. " : "Their card is now locked for a while. ");
    if (via === "scan") return copy("The scan did not match a card. " + msg + "Check the dots against their card, then the colours.");
    if (small) small = [null, null, null, null];
    return colours(0, "big", "These colours do not match a card with these dots. " + msg);
  }
  if (r.status === 429 && r.j.error === "locked") return mount(head("Locked", "Their card is locked for now"),
    el("p", "lead", "After too many wrong colours a card locks for a while. Let them show you their code instead."),
    actions(button("Back to my card", "btn", mine)));
  if (r.status === 404) return copy("No card from the booth has these dots. Check them against their card.");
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
  const side = (c, who) => { const box = el("div", "cardtile"); box.append(cardRows(c, { small: true, feel: !!c.feel }), el("span", "cardtile__label", who), feelTag(c) || el("span")); return box; };
  const pair = el("div", "pair");
  pair.append(side(me, "You · " + label(me)), side(other, "Them · " + label(other)));
  const step = (c, a) => "today " + B.levels[c.today[a] - 1] + ", going to " + B.levels[c.prediction[a] - 1];
  mount(
    head(fresh && l.made ? "Connected" : "Your conversation", st.near ? "You two see it almost the same." : "You disagree most on: " + B.axes[st.a].q),
    st.near ? el("p", "lead", "Where do you still differ?")
      : el("p", "muted", "You: " + step(me, st.a) + ". Them: " + step(other, st.a) + "."),
    pair,
    el("p", "muted", "Positions only: no colours and no comments. The wall draws a line between your two cards."),
    stack("stack--s", el("h2", "mid", "After your talk"),
      actions(button(l.moved ? (l.moved.length ? "You moved a dot. Change it?" : "You said: no, same. Change it?") : "Did it move anything?", l.moved ? "btn btn--plain" : "btn", () => askMove(d)))),
    actions(button("Back to my card", "linkbtn", mine)));
}
// "Did it move anything?": the holder's own card, as it stands, and one tap on the dot that moves
function askMove(d) {
  const me = d.me;
  const now = { today: [...me.today], prediction: [...me.prediction], feel: me.feel ?? null };
  for (const m of d.link.moved || []) { if (m.field === "feel") now.feel = m.to; else { const [q, k] = m.field.split("."); now[k][Number(q.slice(1)) - 1] = m.to; } }
  const save = button("Save", "btn", () => sendMove(d, now));
  const changed = () => {
    const out = [];
    B.axes.forEach((_, a) => ["today", "prediction"].forEach(k => { if (now[k][a] !== me[k][a]) out.push({ field: "Q" + (a + 1) + "." + k, to: now[k][a] }); }));
    if (now.feel && now.feel !== me.feel) out.push({ field: "feel", to: now.feel });
    return out;
  };
  const check = () => { save.disabled = !changed().length; };
  const blocks = B.axes.map((ax, a) => {
    const ends = el("div", "line line--ends");
    const poles = el("div", "poles");
    poles.append(el("span", "", ax.l), el("span", "", ax.r));
    ends.append(el("div"), poles);
    const board = el("div", "lines");
    board.append(ends,
      line("Big sticker", "key--today", () => now.today[a], v => { now.today[a] = v; }, check),
      line("Small sticker", "key--pred", () => now.prediction[a], v => { now.prediction[a] = v; }, check));
    return stack("stack--s", el("h2", "mid", (a + 1) + ". " + ax.q), board);
  });
  const fboard = el("div", "lines");
  fboard.append(line("Sticker", "key--pred", () => now.feel, v => { now.feel = v; }, check));
  mount(head("After your talk", "Did it move anything?"),
    el("p", "lead", "Your card as it is. Tap where a dot would go now, or say no."),
    actions(button("No, same", "btn btn--plain", () => sendMove(d, null))),
    ...blocks,
    stack("stack--s", el("h2", "mid", B.feel.q), fboard),
    actions(save, button("Back", "linkbtn", () => compare(d))));
  check();
}
async function sendMove(d, now) {
  const s = saved.get();
  if (!s) return start();
  const moved = [];
  if (now) {
    B.axes.forEach((_, a) => ["today", "prediction"].forEach(k => { if (now[k][a] !== d.me[k][a]) moved.push({ field: "Q" + (a + 1) + "." + k, to: now[k][a] }); }));
    if (now.feel && now.feel !== d.me.feel) moved.push({ field: "feel", to: now.feel });
  }
  mount(head("", "Saving..."));
  try {
    const r = await call("POST", "/talk/link/move", { link: d.link.id, moved }, s.token);
    if (!r.ok) throw new Error(r.status);
    d.link.moved = r.j.moved || [];
    mount(head("Saved", moved.length ? "Thank you. The wall shows the move: a ring where the dot was, a dotted line to where it is now." : "Thank you. Noted: nothing moved."),
      actions(button("Back to the two cards", "btn", () => compare(d))), actions(button("Back to my card", "linkbtn", mine)));
  } catch (e) { failed(() => sendMove(d, now), () => compare(d)); }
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
    el("p", "lead", "With their phone's own camera. It connects your two cards; they won't see your comments, and you won't see theirs."),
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
function movedDots() {
  const s = saved.get();
  if (!s?.now || !s.card) return [];
  const out = [];
  B.axes.forEach((_, a) => ["today", "prediction"].forEach(k => {
    const from = s.card[k]?.[a], to = s.now[k]?.[a];
    if (from && to && from !== to) out.push({ label: "Statement " + (a + 1) + ", " + (k === "today" ? "big sticker" : "small sticker"), from, to });
  }));
  if (s.card.feel && s.now.feel && s.card.feel !== s.now.feel) out.push({ label: "Hopeful", from: s.card.feel, to: s.now.feel });
  return out;
}
function askTalk() {
  mount(head("Question", "Did this card start a conversation?"),
    choices("Did this card start a conversation?", TALK, reply.talk, v => { reply.talk = v; if (v === "none") send(); else askWho(); }),
    actions(button("Back", "linkbtn", mine)));
}
function askWho() {
  mount(head("Question", "Who with?"),
    choices("Who with?", WHO, reply.who, v => { reply.who = v; movedDots().length ? askMoved() : askAbout(); }),
    actions(button("Back", "linkbtn", askTalk)));
}
function askMoved() {
  const list = el("ul", "moved");
  movedDots().forEach(m => list.append(el("li", "", m.label + ": " + B.levels[m.from - 1] + " to " + B.levels[m.to - 1])));
  mount(head("Question", "Did a conversation make you move them?"),
    stack("stack--s", el("p", "muted", "Since the booth, these dots moved on your card:"), list),
    choices("Did a conversation make you move them?", MOVED, reply.moved, v => { reply.moved = v; askAbout(); }),
    actions(button("Back", "linkbtn", askWho)));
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
    actions(button("Back", "linkbtn", () => { reply.about = i.value; movedDots().length ? askMoved() : askWho(); })));
}
async function send() {
  const s = saved.get();
  mount(head("", "Sending..."));
  const none = reply.talk === "none";
  const body = { now: s.now, talk: reply.talk, who: none ? null : reply.who,
    moved: none || !movedDots().length ? null : reply.moved, about: none ? "" : reply.about };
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
