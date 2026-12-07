// The card page (talking.systems/connect/, since 7 Dec): where a booth card comes back to the site.
// The QR code on the card opens it; talking.systems/talk/ and /prediction/talk/ forward here.
//
// The wall shows where every sticker went, never which colours were picked (Maks: "We show where
// your stickers went, never which colours you picked. The colours are your key."). So:
//   1. the visitor copies the dots on their card (as it is now: 8 taps, plus the feeling),
//      and the site says how many booth cards have dots like these (POST /talk/find);
//   2. they pick the colour of each of their four big stickers (4 taps; the small ones too when
//      the big ones are all one colour). POST /talk/unlock checks them on the server, where the
//      colours are kept. 5 wrong tries lock the card for a while (30 min, then longer).
//   3. their card opens: its dots, their wish, the comments approved on it (GET /talk/mine), and
//      "Did this card start a conversation?" (POST /talk/reply, linked to the card by its token).
// The token stays on this phone (localStorage) until "Forget this card". No names, no photo.
import { BOOTH as B } from "./content.js";
import { el } from "./dots.js";
import { rows } from "./rows.js";
import { createScale } from "./scale.js";
import { API } from "../talk/config.js";

const KEY = "talking-systems-card";                    // {token, card, now}: the card opened on this phone
const REPLIES = "prediction-booth-talk-replies";       // reply ids, so a reply can be deleted (as before)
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
let reply = { talk: null, who: null, moved: null, about: "" };

// ---- small builders (as in the survey and the old talk page) ---------------------------
const stack = (cls, ...nodes) => { const d = el("div", "stack " + (cls || "")); d.append(...nodes.filter(Boolean)); return d; };
function button(text, cls, on) { const b = el("button", cls, text); b.type = "button"; b.addEventListener("click", on); return b; }
const actions = (...nodes) => { const d = el("div", "actions"); d.append(...nodes.filter(Boolean)); return d; };
const head = (kicker, title) => stack("stack--s", kicker ? el("div", "kicker", kicker) : null, el("h1", "big", title));
function mount(...nodes) {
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
const label = c => "Amsterdam " + String(c.no ?? "").padStart(3, "0");

// ---- 1. what this is ----------------------------------------------------------------------
function start() {
  const s = saved.get();
  if (s) return mine();
  dots = blank(); big = [null, null, null, null]; small = null;
  mount(
    head("Your card", "Connect your card"),
    el("p", "lead", "Copy the dots on your card, then tell the colours of your stickers. The colours are your key: the wall shows where your stickers went, never which colours you picked."),
    el("p", "muted", "About 15 taps. No names, no photo. Then you see your card, the comments people left on it, and you can say if it started a conversation."),
    API ? null : el("p", "note", "This page works on talking.systems. Here it is not connected, so nothing is sent."),
    actions(button("Start", "btn", copy)));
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
function copy() {
  const find = button("Find my card", "btn", look);
  const left = el("p", "muted");
  const check = () => {
    const missing = [...dots.today, ...dots.prediction].filter(v => v == null).length;
    find.disabled = missing > 0;
    left.textContent = missing ? missing + (missing === 1 ? " dot" : " dots") + " to go. The feeling is optional." : "";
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
    head("Step 1 of 2", "Copy the dots on your card"),
    el("p", "lead", "Tap where each sticker sits on your card now. If you moved a sticker after the booth, tap where it is now."),
    ...blocks,
    stack("stack--s", el("h2", "mid", B.feel.q), fboard),
    left,
    actions(find, button("Back", "linkbtn", start)));
  check();
}

async function look() {
  if (!API) return colours();
  mount(head("Step 1 of 2", "Looking for your card..."));
  try {
    const r = await call("POST", "/talk/find", dots);
    if (!r.ok) throw new Error(r.status);
    if (!r.j.count) return notFound();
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
  const go = button("Open my card", "btn", () => open());
  const check = () => { go.disabled = list.some(v => v == null); };
  const rowsOf = B.axes.map((ax, a) => stack("stack--s colourrow",
    el("div", "line__name", (a + 1) + ". " + ax.q),
    swatches("Question " + (a + 1) + ", " + (kind === "big" ? "big" : "small") + " sticker", list[a], v => { list[a] = v; check(); })));
  mount(
    head("Step 2 of 2", kind === "big" ? "What colour is each big sticker?" : "And each small sticker?"),
    el("p", "lead", kind === "big"
      ? "The big sticker is today, under the line." + (count > 1 ? " " + count + " cards have dots like yours: the colours tell which one is yours." : "")
      : "Your big stickers are all one colour, so the small ones are part of your key too."),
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
  if (r.ok && r.j.more === "small") { small = [null, null, null, null]; return colours(0, "small"); }
  if (r.ok && r.j.wrong) {
    const left = Number(r.j.left) || 0;
    if (small) small = [null, null, null, null];
    return colours(0, "big", left
      ? "These colours do not open a card with these dots. " + left + (left === 1 ? " try" : " tries") + " left before the card locks for a while."
      : "These colours do not open a card with these dots, and the card is now locked for a while. Try again later, or check your dots.");
  }
  if (r.ok && r.j.token) {
    saved.set({ token: r.j.token, card: r.j.card, now: dots });
    return mine();
  }
  if (r.status === 429 && r.j.error === "locked") {
    const m = Number(r.j.minutes) || 30;
    return mount(head("Locked", "Your card is locked for now"),
      el("p", "lead", "After too many wrong colours the card locks, so nobody can guess their way in. Try again in " + (m >= 90 ? Math.round(m / 60) + " hours." : m + " minutes.")),
      actions(button("Back", "linkbtn", start)));
  }
  if (r.status === 404) return notFound();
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
    rows([card], { one: true, feel: !!card.feel }),
    card.wish ? el("p", "", "Is this where you want it to go? " + (WISH[card.wish] || card.wish) + ".") : null,
    commentBox,
    talkBox,
    stack("stack--s",
      actions((() => { const a = el("a", "btn btn--plain", "See the wall"); a.href = "../prediction/wall.html"; return a; })()),
      el("p", "muted", "This phone remembers your card, so you can come back without your stickers' colours."),
      actions(button("Forget this card on this phone", "linkbtn", () => { saved.drop(); start(); }))));
}

// ---- 5. "Did this card start a conversation?" (as on the old talk page) --------------------
function movedDots() {
  const s = saved.get();
  if (!s?.now || !s.card) return [];
  const out = [];
  B.axes.forEach((_, a) => ["today", "prediction"].forEach(k => {
    const from = s.card[k]?.[a], to = s.now[k]?.[a];
    if (from && to && from !== to) out.push({ label: "Question " + (a + 1) + ", " + (k === "today" ? "big sticker" : "small sticker"), from, to });
  }));
  if (s.card.feel && s.now.feel && s.card.feel !== s.now.feel) out.push({ label: "How you feel", from: s.card.feel, to: s.now.feel });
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
  movedDots().forEach(m => list.append(el("li", "", m.label + ": step " + m.from + " to " + m.to)));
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
