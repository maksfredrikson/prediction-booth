// The talk page (talking.systems/prediction/talk/, reached from the project page at talking.systems): the address the QR code on the back of every card opens, after a
// conversation the card started. One step per screen, taps only, phone first:
// consent, a photo of the card, "Is this your card?", then up to four short questions, then thanks
// and "Delete my reply". The photo goes to the online card reader, which reads the dots, finds the
// booth scan with the closest dots and drops the photo. No names, no IP address.
// Spec: s3/trajectory/prediction-booth-talk-followup-2026-12-06.md. Server contract (card reader):
// s3/prototypes/card-reader/TALK-API.md. The path /talk/ is printed on the cards (from Tue 8 Dec)
// and must not change.
import { BOOTH as B } from "./content.js";
import { el } from "./dots.js";
import { rows } from "./rows.js";
import { API } from "../talk/config.js";

const qs = new URLSearchParams(location.search);
// ?mock=1 answers as the server would (a card found, two dots moved); ?mock=nomatch reads the card
// but finds no booth card; ?mock=unread reads nothing.
// For testing the page before the server exists. Nothing is sent.
const MOCK = qs.get("mock");
const KEY = "prediction-booth-talk-replies";   // only the reply ids, so a reply can be deleted

const TALK = [["none", "No"], ["one", "One"], ["several", "Several"]];
const WHO = [["new", "Someone new"], ["little", "Someone I know a little"], ["well", "Someone I know well"]];
const MOVED = [["yes", "Yes"], ["partly", "Partly"], ["no", "No"]];

const screen = document.getElementById("screen");
const fresh = () => ({ look: null, talk: null, who: null, moved: null, about: "", id: null });
let s = fresh();

// ---- small builders (as in the survey) ------------------------------------
const stack = (cls, ...nodes) => { const d = el("div", "stack " + (cls || "")); d.append(...nodes.filter(Boolean)); return d; };
function button(text, cls, on) { const b = el("button", cls, text); b.type = "button"; b.addEventListener("click", on); return b; }
function mount(...nodes) {
  screen.textContent = "";
  const d = el("div", "screen stack stack--l");
  const brand = el("a", "brand", "talking.systems");
  brand.href = "../../";
  d.append(brand, ...nodes.filter(Boolean));
  screen.appendChild(d);
  window.scrollTo(0, 0);
}
const head = (kicker, title) => stack("stack--s", kicker ? el("div", "kicker", kicker) : null, el("h1", "big", title));
const actions = (...nodes) => { const d = el("div", "actions"); d.append(...nodes.filter(Boolean)); return d; };
const note = () => (API ? null : el("p", "note", MOCK ? "Test mode: nothing is sent." : "Prototype: this page is not connected yet, so nothing is sent."));

// A row of large choices; a tap chooses and moves on.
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
      setTimeout(() => onPick(value), 180);   // a moment to see the tap land
    });
    group.appendChild(b);
  });
  return group;
}

// ---- the card's dots, drawn as on the wall, in the colours read from the photo ---------------
function dots(m) {
  const colours = s.look && s.look.colours && s.look.colours.now;
  return rows([{ id: "now", today: m.today, prediction: m.prediction, feel: m.feel, colours }], { one: true, feel: !!m.feel });
}

// Which dots differ between the booth scan and the photo: [{ label, from, to }]
function movedDots(look) {
  if (!look || !look.found || !look.booth || !look.now) return [];
  const out = [];
  B.axes.forEach((_, a) => {
    [["today", "today"], ["prediction", "prediction"]].forEach(([k, name]) => {
      const from = look.booth[k] && look.booth[k][a], to = look.now[k] && look.now[k][a];
      if (from && to && from !== to) out.push({ label: "Question " + (a + 1) + ", " + name, from, to });
    });
  });
  if (look.booth.feel && look.now.feel && look.booth.feel !== look.now.feel) out.push({ label: "How you feel", from: look.booth.feel, to: look.now.feel });
  return out;
}

// ---- the server -------------------------------------------------------------------
const valid = m => m && Array.isArray(m.today) && Array.isArray(m.prediction) && m.today.length === 4 && m.prediction.length === 4;

async function lookUp(photo) {
  if (MOCK) {
    await new Promise(r => setTimeout(r, 700));
    if (MOCK === "nomatch") return { found: false, reason: "no-match", now: { today: [2, 3, 2, 4], prediction: [4, 5, 4, 4], feel: 4 } };
    if (MOCK === "unread") return { found: false, reason: "unreadable", now: null };
    return { found: true, match: "mock-card",
      booth: { today: [2, 3, 2, 4], prediction: [4, 4, 4, 4], feel: 3 },
      now: { today: [2, 3, 2, 4], prediction: [4, 5, 4, 4], feel: 4 } };
  }
  if (!API) return { found: false, reason: "offline" };
  const body = new FormData();
  body.append("photo", photo, "card.jpg");
  const r = await fetch(API + "/talk/look", { method: "POST", body, credentials: "omit", referrerPolicy: "no-referrer" });
  if (!r.ok) throw new Error("look " + r.status);
  const j = await r.json();
  return j && j.found && valid(j.booth) && valid(j.now) ? j : { found: false, reason: (j && j.reason) || "unreadable", now: null };
}

async function sendReply(reply) {
  if (MOCK) { await new Promise(r => setTimeout(r, 400)); return "mock-" + Date.now().toString(36); }
  if (!API) throw new Error("not connected");
  const r = await fetch(API + "/talk/reply", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(reply),
    credentials: "omit", referrerPolicy: "no-referrer"
  });
  if (!r.ok) throw new Error("reply " + r.status);
  const j = await r.json();
  if (!j || typeof j.id !== "string" || !j.id) throw new Error("no id");
  return j.id;
}

async function deleteReply(id) {
  if (MOCK || String(id).startsWith("mock-")) { await new Promise(r => setTimeout(r, 300)); return; }
  const r = await fetch(API + "/talk/reply/" + encodeURIComponent(id), { method: "DELETE", credentials: "omit", referrerPolicy: "no-referrer" });
  if (!r.ok && r.status !== 404) throw new Error("delete " + r.status);
}

const ids = {
  all() { try { const a = JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(a) ? a.filter(x => x && typeof x.id === "string") : []; } catch (e) { return []; } },
  add(id) { try { localStorage.setItem(KEY, JSON.stringify([...ids.all(), { id, day: new Date().toISOString().slice(0, 10) }])); } catch (e) {} },
  drop(id) { try { localStorage.setItem(KEY, JSON.stringify(ids.all().filter(x => x.id !== id))); } catch (e) {} },
  last() { const a = ids.all(); return a.length ? a[a.length - 1].id : null; }
};

// A phone photo is large: shrink it to at most 1600 px on the long side before it is sent.
// It is never kept on the phone.
async function shrink(file) {
  let img;
  try { img = await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch (e) {
    img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(file); });
  }
  const w = img.width, h = img.height, k = Math.min(1, 1600 / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  return new Promise(ok => c.toBlob(ok, "image/jpeg", 0.85));
}

// ---- screens --------------------------------------------------------------------------
// 1. What is kept, before the camera.
function start() {
  s = fresh();
  const earlier = ids.last();
  mount(
    head("After a conversation", "Tell how it went"),
    el("p", "lead", "Take a photo of your card, then answer a few taps. One minute, no names."),
    el("p", "", "We keep your card's dots and your answers. No names, no IP address. Your photo is read and then deleted."),
    note(),
    actions(button("OK, take a photo", "btn", camera)),
    earlier ? actions(button("Delete my earlier reply", "linkbtn", () => removeScreen(earlier))) : null);
}

// 2. The camera: the phone's own, opened from a file input, so it works on any phone.
function camera(message) {
  const input = el("input");
  input.type = "file"; input.accept = "image/*"; input.setAttribute("capture", "environment"); input.className = "photo-in";
  input.setAttribute("aria-label", "Take a photo of your card");
  input.addEventListener("change", () => { const f = input.files && input.files[0]; if (f) read(f); });
  mount(
    head("Your card", "Take a photo of your card."),
    el("p", "lead", "Lay it flat in good light, the whole card in the picture."),
    typeof message === "string" ? el("p", "note", message) : null,
    input,
    actions(button("Take a photo", "btn", () => input.click())),
    actions(button("Answer without a photo", "linkbtn", () => { s.look = null; askTalk(); }), button("Back", "linkbtn", start)));
}

async function read(file) {
  mount(head("Your card", "Reading your card..."), el("p", "muted", "This takes a few seconds."));
  let look;
  try { look = await lookUp(await shrink(file)); }
  catch (e) { look = { found: false, reason: "error" }; }
  s.look = look;
  if (look.found) confirm();
  else notFound(look.reason);
}

// 3. "Is this your card?"
function confirm() {
  mount(
    head("Your card", "Is this your card?"),
    dots(s.look.now),
    actions(button("Yes", "btn", askTalk)),
    actions(button("No, take another photo", "linkbtn", () => camera())));
}

// The photo could not be read, or matched no booth card: another photo, or carry on without
// the link to the card.
function notFound(reason) {
  s.look = null;
  if (reason === "offline") {
    mount(head("Your card", "We could not find your card"),
      el("p", "lead", "The card reader is not connected yet. Nothing is sent."),
      actions(button("Carry on", "btn", askTalk)), actions(button("Back", "linkbtn", start)));
    return;
  }
  if (reason === "no-reader") {
    // the site's server (Netlify) cannot read photos: the card reader needs Python and OpenCV
    mount(head("Your card", "We could not read your card"),
      el("p", "lead", "Reading cards from a photo is not online yet. Your photo was not kept."),
      el("p", "muted", "Carry on: your reply counts, without your card's dots."),
      actions(button("Carry on", "btn", askTalk)), actions(button("Back", "linkbtn", start)));
    return;
  }
  const why = reason === "error" ? "The card reader did not answer."
    : reason === "no-match" ? "We could read your card but did not find it among the cards from the booth."
    : "We could not read the dots in this photo. Lay the card flat in good light, the whole card in the picture.";
  mount(
    head("Your card", "We could not find your card"),
    el("p", "lead", why),
    actions(button("Take another photo", "btn", () => camera())),
    el("p", "muted", "Or answer without it: your reply counts, without your card's dots."),
    actions(button("Carry on without it", "linkbtn", askTalk)));
}

// 4. Did this card start a conversation? "No" sends at once: the rest is about the conversation.
function askTalk() {
  mount(
    head("Question", "Did this card start a conversation?"),
    choices("Did this card start a conversation?", TALK, s.talk, v => { s.talk = v; if (v === "none") { s.who = s.moved = null; s.about = ""; send(); } else askWho(); }),
    actions(button("Back", "linkbtn", s.look ? confirm : start)));
}

// 5. Who with?
function askWho() {
  mount(
    head("Question", "Who with?"),
    choices("Who with?", WHO, s.who, v => { s.who = v; movedDots(s.look).length ? askMoved() : askAbout(); }),
    actions(button("Back", "linkbtn", askTalk)));
}

// 6. Only if dots moved since the booth: which ones, and did a conversation move them?
function askMoved() {
  const list = el("ul", "moved");
  movedDots(s.look).forEach(m => list.append(el("li", "", m.label + ": step " + m.from + " to " + m.to)));
  mount(
    head("Question", "Did a conversation make you move them?"),
    stack("stack--s", el("p", "muted", "Since the booth, these dots moved on your card:"), list),
    choices("Did a conversation make you move them?", MOVED, s.moved, v => { s.moved = v; askAbout(); }),
    actions(button("Back", "linkbtn", askWho)));
}

// 7. What did you talk about? One line, optional.
function askAbout() {
  const f = el("div", "field");
  const l = el("label", "", "One line, optional"); l.htmlFor = "t-about";
  const i = el("input"); i.type = "text"; i.id = "t-about"; i.maxLength = 120; i.autocomplete = "off";
  i.placeholder = "No names, please."; i.value = s.about;
  f.append(l, i);
  mount(
    head("Last question", "What did you talk about?"),
    stack("form", f),
    actions(button("Send", "btn", () => { s.about = i.value.replace(/\s+/g, " ").trim().slice(0, 120); send(); })),
    actions(button("Back", "linkbtn", () => { s.about = i.value; movedDots(s.look).length ? askMoved() : askWho(); })));
}

async function send() {
  mount(head("", "Sending..."));
  const linked = !!(s.look && s.look.found);
  const reply = {
    match: linked ? s.look.match : null,
    now: linked ? s.look.now : null,
    talk: s.talk,
    who: s.talk === "none" ? null : s.who,
    moved: s.talk === "none" || !movedDots(s.look).length ? null : s.moved,
    about: s.talk === "none" ? "" : s.about
  };
  try {
    s.id = await sendReply(reply);
    ids.add(s.id);
    done(linked);
  } catch (e) {
    mount(
      head("Not sent", API || MOCK ? "Your reply could not be sent" : "This page is not connected yet"),
      el("p", "lead", API || MOCK ? "The connection failed. Your answers are still here: try again." : "Your reply was not sent. Thank you for trying."),
      API || MOCK ? actions(button("Try again", "btn", send)) : null,
      actions(button("Back", "linkbtn", s.talk === "none" ? askTalk : askAbout)));
  }
}

// the way on: every card on the wall, this one among them
const wall = () => { const a = el("a", "btn", "See the wall"); a.href = "../wall.html"; return a; };
// 8. Thanks, and a way to take it back.
function done(linked) {
  mount(
    head("Sent", linked ? "Thank you. Your card now counts on the wall." : "Thank you. Your reply now counts on the wall."),
    note(),
    actions(wall()),
    el("p", "muted", "Changed your mind? Tap Delete my reply."),
    actions(button("Delete my reply", "btn btn--plain", () => removeScreen(s.id))));
}

async function removeScreen(id) {
  mount(head("", "Deleting..."));
  try {
    await deleteReply(id);
    ids.drop(id);
    mount(head("Deleted", "Your reply is deleted."), actions(button("Start again", "linkbtn", start)));
  } catch (e) {
    mount(head("Not deleted", "Your reply could not be deleted"),
      el("p", "lead", "The connection failed. Try again, or show your card at the booth."),
      actions(button("Try again", "btn", () => removeScreen(id))), actions(button("Back", "linkbtn", start)));
  }
}

start();
