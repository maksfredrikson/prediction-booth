// The booth's backup page, prediction/booth.html (10 Dec 2026). Maks: "a separate link, which is hidden
// from others, to add new votes. This link, I will open on my phone and will be scanning cards, and they
// will be landing in the wall." The laptop scanner (the card reader's server.py) stays the main way in.
//
//   1. The booth key, once: checked with GET /talk/booth and kept on this phone (localStorage).
//   2. Scan: the camera and the card outline, as on connect/, and the browser reader (js/cardreader.js);
//      or a photo. The picture stays on the phone.
//   3. Check: the card drawn from the read in its sticker colours, uncertain fields marked "Check". A tap
//      on a dot moves a sticker; a tap on a colour changes it. The colours are the visitor's key to their
//      card on connect/, so a wrong colour locks them out: they are shown here (this page is behind the
//      key and on Maks's own phone) and nowhere else.
//   4. Save. No wish (Maks, 10 Dec: "Yes, drop it": the card's fifth statement, "I'm hopeful about where
//      this is going.", covers it), so a phone card has no wish field.
//   6. The card goes into a queue on this phone first and is sent from there with POST /talk/cards and
//      the key, in order, again and again until it is through ("2 waiting"). A card is never lost.
//   7. Saved: "Saved as Amsterdam 501", Undo (sends {id, deleted: true}), Next card, the last few cards.
//
// The record is the laptop's (server.py, Pusher.add): id, no, at, updated, place, layout, today,
// prediction, feel, years, colours {today, prediction, feel, years}, check, signature (no wish). Ids are
// "phone-<date>-<time>-<4 hex>" and numbers start at 501 (the laptop: "scan-...", from 1), so the two
// never meet; the function gives the next number (GET /talk/booth), and this phone counts on while
// offline. The place is ?place=<key> (cards/places.json), else the file's default.
import { el } from "./dots.js";
import { cardRows } from "./hist.js";
import { createScale } from "./scale.js";
import { API } from "../talk/config.js";
import { BOOTH as B } from "./content.js";
import { loadPlaces, placeName } from "./places.js";

const KEY = "talking-systems-booth-key";
const QUEUE = "talking-systems-booth-queue";    // [{q, rec}]: waiting to be sent, oldest first
const SAVED = "talking-systems-booth-saved";    // [{id, no, place, at, state: waiting|sent|undone}], newest first
const NEXT = "talking-systems-booth-next";      // the next number this phone gives
const PHONE_FROM = 501;
const COLOURS = [["red", "Red", "#e8483b"], ["yellow", "Yellow", "#f4c22f"], ["green", "Green", "#3cae5c"],
  ["blue", "Blue", "#3b80db"], ["white", "White", "#f3efe6"]];   // no pink sticker at the booth (Maks, 11 Dec)

const screen = document.getElementById("screen");
const params = new URLSearchParams(location.search);
let spots = { default: "thingscon", places: [] };
let place = "thingscon";
let serverNext = null;
let cur = null;          // the card being checked
let problem = null;      // why the queue is not moving: "offline", "key", or the server's answer

// ---- this phone's memory ----------------------------------------------------------------------
const store = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem(k) || "null"); return v ?? d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
let key = store.get(KEY, "");
const queue = { all: () => store.get(QUEUE, []), set: v => store.set(QUEUE, v) };
const saved = { all: () => store.get(SAVED, []), set: v => store.set(SAVED, v.slice(0, 30)) };
function setState(id, state) { saved.set(saved.all().map(s => (s.id === id && s.state !== "undone" ? { ...s, state } : s))); }

// ---- small builders (as on connect/) ------------------------------------------------------------
const stack = (cls, ...nodes) => { const d = el("div", "stack " + (cls || "")); d.append(...nodes.filter(Boolean)); return d; };
function button(text, cls, on) { const b = el("button", cls, text); b.type = "button"; b.addEventListener("click", on); return b; }
const actions = (...nodes) => { const d = el("div", "actions"); d.append(...nodes.filter(Boolean)); return d; };
const head = (kicker, title) => stack("stack--s", kicker ? el("div", "kicker", kicker) : null, el("h1", "big", title));
const label = c => placeName(c.place || spots.default, spots) + " " + String(c.no ?? "").padStart(3, "0");
const hex = c => COLOURS.find(x => x[0] === c)?.[2] || "transparent";
const nameOf = c => COLOURS.find(x => x[0] === c)?.[1] || "Not read";
function mount(...nodes) {
  leave();
  screen.textContent = "";
  const d = el("div", "screen stack stack--l");
  d.append(...(key ? [bar()] : []), ...nodes.filter(Boolean));
  screen.appendChild(d);
  window.scrollTo(0, 0);
}
// the line on every screen: where, and what is still on this phone
let barEls = [];
function bar() {
  const b = el("div", "booth-bar");
  const where = el("span", "label", "Booth · " + placeName(place, spots));
  const st = el("span", "booth-bar__state");
  b.append(where, st);
  barEls = [st, ...barEls.filter(x => x.isConnected)];
  paintBar();
  return b;
}
function paintBar() {
  const n = queue.all().length;
  const text = !n ? "All sent" : n + " waiting" + (problem === "key" ? ": the key is not right" : problem === "offline" ? ": no connection, trying again" : problem ? ": " + problem : "");
  barEls.forEach(s => { s.textContent = text; s.classList.toggle("is-waiting", n > 0); });
}

// ---- the server ----------------------------------------------------------------------------------
async function boothCall(method, path, body) {
  const r = await fetch(API + path, {
    method, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer",
    headers: { Authorization: "Bearer " + key, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  let j = null;
  try { j = await r.json(); } catch (e) {}
  return { status: r.status, ok: r.ok, j: j || {} };
}

// The queue: each card (and each undo) is written to this phone first, then sent in order. A failed
// send leaves it where it is and tries again in 15 s, when the phone is back online, and when the
// page comes back into view.
let flushing = false, retry = null;
async function flush() {
  if (flushing || !API || !key) return;
  flushing = true;
  try {
    for (;;) {
      const q = queue.all();
      if (!q.length) { problem = null; break; }
      const { q: qid, rec } = q[0];
      let r;
      try { r = await boothCall("POST", "/talk/cards", rec); }
      catch (e) { problem = "offline"; break; }
      if (r.status === 401) { problem = "key"; break; }
      if (!r.ok) { problem = "the site answered " + r.status; break; }
      queue.set(queue.all().filter(x => x.q !== qid));
      if (!rec.deleted) setState(rec.id, "sent");
      problem = null;
    }
  } finally {
    flushing = false;
    paintBar();
    paintSaved();
    clearTimeout(retry);
    if (queue.all().length && problem !== "key") retry = setTimeout(flush, 15000);
  }
}
function enqueue(rec) {
  queue.set([...queue.all(), { q: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), rec }]);
  paintBar();
  flush();
}
addEventListener("online", flush);
document.addEventListener("visibilitychange", () => { if (!document.hidden) flush(); });

// the next number: the function's, or this phone's own count when it is further (or offline)
function takeNumber() {
  const n = Math.max(Number(store.get(NEXT, PHONE_FROM)) || PHONE_FROM, serverNext || PHONE_FROM, PHONE_FROM);
  store.set(NEXT, n + 1);
  return n;
}
async function checkKey() {
  const r = await boothCall("GET", "/talk/booth");
  if (r.status === 401) return false;
  if (!r.ok) throw new Error(String(r.status));
  serverNext = Number(r.j.next) || null;
  return true;
}

// ---- 1. the key ------------------------------------------------------------------------------------
function needKey(message) {
  const input = el("input");
  input.type = "password"; input.id = "booth-key"; input.autocomplete = "off"; input.autocapitalize = "off"; input.spellcheck = false;
  const lab = el("label", "", "Booth key");
  lab.htmlFor = "booth-key";
  const go = button("Keep it on this phone", "btn", async () => {
    const v = input.value.trim();
    if (!v) return;
    key = v; input.value = "";
    go.disabled = true;
    try {
      if (!(await checkKey())) { key = ""; return needKey("That key is not right."); }
    } catch (e) {
      // no connection: keep it; the first card sent checks it
      store.set(KEY, key);
      return scan("The key could not be checked (no connection). It is checked when the first card is sent.");
    }
    store.set(KEY, key);
    problem = null;
    flush();
    scan();
  });
  input.addEventListener("keydown", e => { if (e.key === "Enter") go.click(); });
  mount(head(null, "Booth key"),
    message ? el("p", "note", message) : null,
    stack("stack--s field", lab, input),
    actions(go));
  input.focus();
}

// ---- 2. scan ---------------------------------------------------------------------------------------
let reader = null;
const loadReader = () => (reader ??= import("./cardreader.js"));
let stream = null, scanning = false, run = 0, away = false;
const stop = () => { if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; };
const leave = () => { scanning = false; run++; stop(); };
document.addEventListener("visibilitychange", () => {
  if (document.hidden) { if (scanning) { away = true; stop(); } }
  else if (away) { away = false; if (scanning) live(); }
});
addEventListener("pagehide", stop);

function photoInput(capture) {
  const input = el("input");
  input.type = "file"; input.accept = "image/*"; input.className = "photo-in";
  if (capture) input.setAttribute("capture", "environment");
  input.addEventListener("change", async () => {
    const f = input.files && input.files[0];
    if (!f) return;
    try {
      let img;
      try { img = await createImageBitmap(f, { imageOrientation: "from-image" }); } catch (e) { img = await createImageBitmap(f); }
      const c = document.createElement("canvas");
      c.width = img.width; c.height = img.height;
      c.getContext("2d").drawImage(img, 0, 0);
      readFrame(c, null);
    } catch (e) { missed("The picture could not be opened."); }
  });
  return input;
}

// The live camera view reads worse than a photo from the camera app (Maks's Riso card, 11 Dec): a video
// frame is softer and its colours drift on the dark card. So a photo comes first (Maks: "Yes, photo
// first"); the live view stays one tap away.
async function live(message) {
  loadReader().catch(() => {});
  if (!navigator.mediaDevices?.getUserMedia) return scan(message, true);
  leave();
  const my = run;
  const view = el("div", "scan");
  const video = el("video");
  video.playsInline = true; video.muted = true; video.autoplay = true;
  video.setAttribute("playsinline", "");
  const outline = el("div", "scan__card");
  const mid = el("div", "scan__mid");
  mid.append(outline);
  const top = el("div", "scan__top");
  top.append(bar(), el("p", "scan__say", message || "Lay the card flat and fill the outline."));
  const photo = photoInput(false);
  const shoot = button("Starting the camera…", "btn", async () => {
    if (!video.videoWidth) return;
    shoot.disabled = true;
    const c = document.createElement("canvas");
    c.width = video.videoWidth; c.height = video.videoHeight;
    c.getContext("2d").drawImage(video, 0, 0);
    let guide = null;
    try { guide = (await loadReader()).guideFor(video, outline); } catch (e) {}
    readFrame(c, guide);
  });
  shoot.disabled = true;
  video.addEventListener("loadedmetadata", () => { shoot.disabled = false; shoot.textContent = "Scan"; });
  const bottom = el("div", "scan__bottom");
  bottom.append(shoot, photo,
    button("Use a photo instead", "linkbtn", () => photo.click()),
    button("Cards saved here (" + saved.all().filter(s => s.state !== "undone").length + ")", "linkbtn", savedList));
  view.append(video, top, mid, bottom);
  screen.textContent = "";
  screen.append(view);
  window.scrollTo(0, 0);
  scanning = true;
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
    if (my !== run) { s.getTracks().forEach(t => t.stop()); return; }
    stream = s;
    video.srcObject = s;
  } catch (e) { if (my === run) scan(message, true); }
}

// the phone's own camera app or a photo; the live view as a second way, unless it just failed
function scan(message, noLive) {
  loadReader().catch(() => {});
  leave();
  const cam = photoInput(true), any = photoInput(false);
  const canLive = !noLive && !!navigator.mediaDevices?.getUserMedia;
  mount(head("New card", "Take a picture of the card"),
    message ? el("p", "note", message) : null,
    el("p", "muted", "The whole card, flat, in good light, with a little room around it. The picture stays on this phone."),
    cam, any,
    actions(button("Take a picture", "btn", () => cam.click())),
    actions(button("Choose a photo", "linkbtn", () => any.click()),
      canLive ? button("Use the live camera", "linkbtn", () => live()) : null,
      button("Cards saved here (" + saved.all().filter(s => s.state !== "undone").length + ")", "linkbtn", savedList)));
}

// The booth card has the feeling as its fifth row; the 2 Dec pilot card a years line. A picture with
// no outline where the card fills the frame has no edges to find: then the whole picture is the card.
async function readAny(mod, canvas, guide) {
  const whole = [[0, 0], [canvas.width, 0], [canvas.width, canvas.height], [0, canvas.height]];
  const tries = [[guide, "feel"], [guide, "years"]];
  if (!guide) tries.push([whole, "feel"], [whole, "years"]);
  let r = null;
  try {
    for (const [g, layout] of tries) {
      mod.configure({ layout });
      r = await mod.readCard(canvas, { ...(g ? { guide: g } : {}), noThrow: true, debug: true });
      if (r && r.ok !== false) break;
    }
  } finally { mod.configure({ layout: "feel" }); }
  return r;
}

async function readFrame(canvas, guide) {
  mount(head("New card", "Reading the card…"), el("p", "muted", "A few seconds."));
  let r = null;
  try { r = await readAny(await loadReader(), canvas, guide); } catch (e) {}
  if (!r || r.ok === false) return missed();
  check(fromRead(r));
}

function missed(why) {
  mount(head("New card", "The scan could not read this card"),
    el("p", "lead", why || "Lay the whole card flat in good light, with a little room around it, and take the picture again."),
    actions(button("Scan again", "btn", () => scan())),
    actions(button("Fill it in by hand", "linkbtn", () => check(blankCard()))));
}

// ---- the read, as the laptop stores it ----------------------------------------------------------
const STEP = v => (Number.isInteger(v) && v >= 1 && v <= 5 ? v : null);
const COL = v => { const c = String(v || "").replace("inside ", "").trim(); return COLOURS.some(x => x[0] === c) ? c : null; };
const four = f => [0, 1, 2, 3].map(f);
// server.py signature(): every sticker as [x, y, d, colour] in mm; a pale centre is a white sticker
const signatureOf = stickers => (stickers || []).map(s => [s.x, s.y, s.d, s.colour === "pale" ? "white" : s.colour]);
function blankCard() {
  return { layout: "feel", today: four(() => null), prediction: four(() => null), feel: null, years: null, yearsLabel: null,
    colours: { today: four(() => null), prediction: four(() => null), feel: null, years: null },
    unsure: new Set(), signature: [], byHand: true };
}
function fromRead(r) {
  const c = blankCard();
  c.byHand = false;
  c.layout = r.layout || "feel";
  c.today = four(i => STEP(r.today?.[i]));
  c.prediction = four(i => STEP(r.prediction?.[i]));
  // the colours as the reader names them ("inside red" stays as the laptop has it; the key check reads past it)
  c.colours.today = four(i => r.colours?.today?.[i] ?? null);
  c.colours.prediction = four(i => r.colours?.prediction?.[i] ?? null);
  if (c.layout === "feel") { c.feel = STEP(r.feel); c.colours.feel = r.colours?.feel ?? null; }
  else if (r.years) {
    // years (2 Dec pilot): the most common stop, as server.py
    const ys = r.years.per_sticker || [];
    const top = ys.length ? ys.slice().sort((a, b) => ys.filter(v => v === b).length - ys.filter(v => v === a).length)[0] : null;
    if (top != null) { c.yearsLabel = String(top); c.years = [5, 10, 15, 20, 25, 30].indexOf(top) + 1 || null; c.colours.years = (r.years.colours || [])[ys.indexOf(top)] ?? null; }
  }
  // the reader's doubts in the laptop's names: Q1 -> Q1.today and Q1.prediction
  for (const x of r.check || []) {
    if (/^Q\d$/.test(x)) { c.unsure.add(x + ".today"); c.unsure.add(x + ".prediction"); } else c.unsure.add(x);
  }
  four(i => {
    if (c.today[i] == null || !COL(c.colours.today[i])) c.unsure.add(`Q${i + 1}.today`);
    if (c.prediction[i] == null || !COL(c.colours.prediction[i])) c.unsure.add(`Q${i + 1}.prediction`);
  });
  if (c.layout === "feel" && c.feel == null) c.unsure.add("feel");
  c.signature = signatureOf(r.debug?.stickers);
  return c;
}

// ---- 3. check ------------------------------------------------------------------------------------
function swatches(labelText, current, onPick) {
  const group = el("div", "swatches");
  group.setAttribute("role", "radiogroup");
  group.setAttribute("aria-label", labelText);
  COLOURS.forEach(([value, name, h]) => {
    const b = el("button", "swatch");
    b.type = "button";
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", value === COL(current) ? "true" : "false");
    b.setAttribute("aria-label", name);
    b.title = name;
    b.style.setProperty("--c", h);
    b.addEventListener("click", () => onPick(value));
    group.append(b);
  });
  return group;
}

// one sticker: its five places (tap to move it) and its colour (tap to change it)
function stickerLine(name, field, kind, get, set, getCol, setCol, onChange) {
  const row = el("div", "bline");
  const top = el("div", "bline__top");
  const nm = el("div", "line__name");
  nm.append(el("i", "key " + (kind === "today" ? "key--today" : kind === "any" ? "key--any" : "key--pred")), document.createTextNode(name));
  const flag = el("span", "bline__check", "Check");
  const chip = el("button", "bline__colour");
  chip.type = "button";
  const dot = el("i", "colourdot");
  const word = el("span");
  chip.append(dot, word);
  top.append(nm, flag, chip);
  const mode = kind === "today" ? "today" : "pred";
  const scale = createScale({ label: name, onPick: i => { set(i); touched(); } });
  scale.el.classList.add("scale--" + mode);
  const pick = el("div", "bline__pick");
  pick.hidden = true;
  const paint = () => {
    scale.set(mode === "pred" ? { today: null, pred: get(), mode: "pred" } : { today: get(), pred: null, mode: "today" });
    dot.style.setProperty("--c", hex(COL(getCol())));
    word.textContent = nameOf(COL(getCol()));
    chip.setAttribute("aria-label", name + " colour: " + nameOf(COL(getCol())) + ". Change");
    flag.hidden = !cur.unsure.has(field);
    row.classList.toggle("is-unsure", cur.unsure.has(field));
  };
  function touched() { cur.unsure.delete(field); paint(); onChange(); }
  chip.addEventListener("click", () => {
    pick.hidden = !pick.hidden;
    pick.textContent = "";
    if (!pick.hidden) pick.append(swatches(name + " colour", getCol(), v => { setCol(v); pick.hidden = true; touched(); }));
  });
  row.append(top, scale.el, pick);
  paint();
  return row;
}

function check(card) {
  cur = card;
  const pic = el("div", "booth-pic");
  const drawPic = () => {
    pic.textContent = "";
    pic.append(cardRows({ id: "booth-check", today: cur.today, prediction: cur.prediction, feel: cur.feel },
      { small: true, feel: cur.layout === "feel", colours: { today: cur.colours.today.map(COL), prediction: cur.colours.prediction.map(COL), feel: COL(cur.colours.feel) } }));
  };
  const save = button("Save", "btn", () => keep());
  const left = el("p", "muted");
  const lead = el("p", "lead");
  const onChange = () => {
    drawPic();
    const missing = [...cur.today, ...cur.prediction].filter(v => v == null).length;
    const doubts = cur.unsure.size;
    save.disabled = missing > 0;
    left.textContent = missing ? missing + (missing === 1 ? " sticker" : " stickers") + " without a place: tap where " + (missing === 1 ? "it sits" : "they sit") + "." : "";
    lead.textContent = cur.byHand ? "Tap where each sticker sits, and its colour."
      : doubts ? doubts + (doubts === 1 ? " field" : " fields") + " to check, marked Check. Tap a dot to move a sticker, a colour to change it."
      : "Read clearly. Tap a dot or a colour to correct it.";
  };
  const blocks = B.axes.map((ax, a) => stack("stack--s bq",
    el("h2", "mid", (a + 1) + ". " + ax.q),
    stickerLine("Big sticker · today", `Q${a + 1}.today`, "today", () => cur.today[a], v => { cur.today[a] = v; },
      () => cur.colours.today[a], v => { cur.colours.today[a] = v; }, onChange),
    stickerLine("Small sticker · prediction", `Q${a + 1}.prediction`, "pred", () => cur.prediction[a], v => { cur.prediction[a] = v; },
      () => cur.colours.prediction[a], v => { cur.colours.prediction[a] = v; }, onChange)));
  const feel = cur.layout === "feel" ? stack("stack--s bq",
    el("h2", "mid", B.feel.q),
    // any one sticker, big or small (Maks, 10 Dec: "Any one sticker.")
    stickerLine("One sticker, big or small", "feel", "any", () => cur.feel, v => { cur.feel = v; }, () => cur.colours.feel, v => { cur.colours.feel = v; }, onChange)) : null;
  // a clean read: Save first, the corrections under it; with doubts, the fields first
  const fields = [...blocks, feel];
  const clean = !cur.byHand && !cur.unsure.size;
  mount(head("New card", "Check the card"), lead, pic,
    ...(clean ? [actions(save)] : []),
    ...fields,
    ...(clean ? [] : [left, actions(save)]),
    actions(button("Scan again", "linkbtn", () => scan())));
  onChange();
}

// ---- 4. save: to this phone's queue first, then to the site ----------------------------------------
function now() {
  // the laptop's form: local time with its offset, to the second
  const d = new Date(), p = n => String(Math.abs(n)).padStart(2, "0"), o = -d.getTimezoneOffset();
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}${o >= 0 ? "+" : "-"}${p(Math.floor(Math.abs(o) / 60))}:${p(Math.abs(o) % 60)}`;
}
function newId() {
  const t = now().slice(0, 19).replace(/[-:]/g, "").replace("T", "-");
  const r = crypto.getRandomValues(new Uint8Array(2));
  return "phone-" + t + "-" + [...r].map(b => b.toString(16).padStart(2, "0")).join("");
}
function keep() {
  const at = now();
  const rec = {
    id: newId(), no: takeNumber(), at, updated: at, place, layout: cur.layout,
    today: [...cur.today], prediction: [...cur.prediction], feel: cur.layout === "feel" ? cur.feel : null,
    years: cur.layout === "feel" ? null : cur.years,
    colours: { today: [...cur.colours.today], prediction: [...cur.colours.prediction], feel: cur.colours.feel, years: cur.colours.years },
    check: [...cur.unsure], signature: cur.signature
  };
  saved.set([{ id: rec.id, no: rec.no, place, at, state: "waiting" }, ...saved.all()]);
  enqueue(rec);
  cur = null;
  done(rec);
}

// ---- 5. saved ----------------------------------------------------------------------------------------
let savedEls = [];
function savedRows(n) {
  const list = el("ol", "booth-saved");
  list.dataset.n = n;
  savedEls = [list, ...savedEls.filter(x => x.isConnected)];
  paintSaved();
  return list;
}
function paintSaved() {
  const all = saved.all();
  savedEls.forEach(list => {
    list.textContent = "";
    all.slice(0, Number(list.dataset.n) || 5).forEach(s => {
      const li = el("li");
      const state = s.state === "sent" ? "On the wall" : s.state === "undone" ? "Undone" : "Waiting to send";
      li.append(el("span", "booth-saved__no", label(s)), el("span", "muted", s.at.slice(11, 16)), el("span", "booth-saved__state is-" + s.state, state));
      list.append(li);
    });
    if (!all.length) list.append(el("li", "muted", "None yet."));
  });
}

const fieldName = f => f === "feel" ? "the feeling" : f === "years" ? "the years" : f.replace(/^Q(\d)\.today$/, "question $1, big sticker").replace(/^Q(\d)\.prediction$/, "question $1, small sticker");
function done(rec) {
  const undo = button("Undo", "btn btn--plain", () => {
    const s = saved.all().find(x => x.id === rec.id);
    if (!s || s.state === "undone") return;
    saved.set(saved.all().map(x => (x.id === rec.id ? { ...x, state: "undone" } : x)));
    enqueue({ id: rec.id, deleted: true, updated: now() });
    undone(rec);
  });
  mount(head("Saved", "Saved as card " + rec.no),
    el("p", "lead", label(rec) + ". It goes on the wall as soon as it is sent: see the list below." + (rec.check.length ? " Left marked as unsure: " + rec.check.map(fieldName).join(", ") + "." : "")),
    actions(button("Next card", "btn", () => scan())),
    actions(undo),
    stack("stack--s", el("h2", "mid", "Saved from this phone"), savedRows(5)));
}
function undone(rec) {
  mount(head("Undone", label(rec) + " is taken off"),
    el("p", "lead", "It is deleted from the wall as soon as the phone can reach the site. Its number is not used again."),
    actions(button("Next card", "btn", () => scan())),
    stack("stack--s", el("h2", "mid", "Saved from this phone"), savedRows(5)));
}
function savedList() {
  mount(head("Booth", "Cards saved from this phone"),
    el("p", "muted", "The newest first. A card waiting to send stays on this phone until it is through."),
    savedRows(30),
    actions(button("Next card", "btn", () => scan())),
    actions(button("Forget the key on this phone", "linkbtn", () => {
      store.set(KEY, ""); key = "";
      needKey(queue.all().length ? "The cards waiting to send stay on this phone and go once the key is back." : null);
    })));
}

// ---- start ---------------------------------------------------------------------------------------------
async function start() {
  spots = await loadPlaces();
  const want = params.get("place");
  place = spots.places.some(p => p.key === want) ? want : spots.default;
  if (!API) {
    return mount(head(null, "Not connected here"), el("p", "lead", "This page works on talking.systems only."));
  }
  if (!key) return needKey();
  scan();
  try {
    if (!(await checkKey())) { problem = "key"; paintBar(); store.set(KEY, ""); key = ""; return needKey("That key is not right any more."); }
  } catch (e) { /* offline: the numbers this phone counts go on */ }
  flush();
}
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register(new URL("../../sw.js", import.meta.url), { scope: new URL("../../", import.meta.url).pathname }).catch(() => {});
}
setInterval(() => { if (queue.all().length && !flushing && problem !== "key") flush(); }, 30000);
start();
