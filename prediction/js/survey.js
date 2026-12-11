// Survey, made for touch. It opens on the frame, asks four questions, each on two lines (today and
// the prediction), then how they feel about it, then whether this is where they want it to go, then one last step: consent, an optional reason and
// an optional tip of data (how long they have lived in the country, how much they work with
// digital technology). Then the card: its dots as on the wall, and the text the booth makes of
// them. Since 6 Dec the booth scans paper cards and prints nothing; an answer given here is sent
// to the talk server (talk/config.js) and joins the cards, or, while it is not connected, says so
// and stays on this device. One clear action per screen.
import { BOOTH as B } from "./content.js";
import { el, feelEnd } from "./dots.js";
import { createScale } from "./scale.js";
import { add, addEmail, validEmail } from "./store.js";
import { complete, compose, titleOf } from "./compose.js";
import { rows, key } from "./rows.js";
import { API } from "../talk/config.js";

// Until the site has a store of its own (planned with the move to other hosting), an email
// typed here stays on the device. The sign-up says so. Set to true once addresses are delivered.
const EMAILS_CONNECTED = false;

const screen = document.getElementById("screen");
const fresh = () => ({
  today: [null, null, null, null], prediction: [null, null, null, null], feel: null,
  wish: null, because: "", lived: null, tech: null, consent: null, email: ""
});
let state = fresh();

// The order of screens: the frame, the four questions, the feeling, the wish, the last step.
// Since 6 Dec the feeling is asked where the years were.
const REMIND = new URLSearchParams(location.search).get("remind") === "1";
const FLOW = [{ k: "frame" }];
B.axes.forEach((_, a) => FLOW.push({ k: "question", a }));
FLOW.push({ k: "feel" }, { k: "wish" }, { k: "last" });
const STEPS = B.axes.length + 1;   // what the bar counts: the four questions and the last step
let pos = 0;
let view = null;   // the scale screen now showing

// ---- small builders ----------------------------------------------------
const stack = (cls, ...nodes) => { const s = el("div", "stack " + (cls || "")); s.append(...nodes.filter(Boolean)); return s; };
function link(href, text) { const a = el("a", "", text); a.href = href; return a; }
function button(text, cls, role, on) {
  const b = el("button", cls, text);
  b.type = "button";
  if (role) b.dataset.role = role;
  b.addEventListener("click", on);
  return b;
}
function mount(...nodes) {
  screen.textContent = "";
  const s = el("div", "screen");
  s.append(...nodes.filter(Boolean));
  screen.appendChild(s);
  window.scrollTo(0, 0);
}
function progress(step) {
  const bar = el("div", "progress");
  for (let i = 1; i <= STEPS; i++) bar.appendChild(el("i", i < step ? "done" : i === step ? "now" : ""));
  bar.setAttribute("role", "img");
  bar.setAttribute("aria-label", step ? "Step " + Math.ceil(step) + " of " + STEPS : STEPS + " steps ahead");
  return bar;
}
const head = (step, kicker, title) => stack("", progress(step), stack("stack--s", el("div", "kicker", kicker), el("h1", "big", title)));

function go(n) {
  if (n < 0) { location.href = "index.html"; return; }   // back from the first screen: the landing page
  pos = Math.min(FLOW.length - 1, n);
  render();
}
function render() {
  const f = FLOW[pos];
  view = null;
  if (f.k === "frame") frameScreen();
  else if (f.k === "wish") wishScreen();
  else if (f.k === "feel") view = scaleScreen(null);
  else if (f.k === "question") view = scaleScreen(f.a);
  else lastScreen();
  if (view) view.paint();
}

// ---- a scale screen: the feeling (one line) or a question (two lines) -----------------
// Tap or drag a line to choose; the meaning of the chosen step appears under it.
function scaleScreen(a) {
  const isFeel = a == null;
  const ax = isFeel ? B.feel : B.axes[a];
  const next = button("Next", "btn", "next", () => go(pos + 1));
  const actions = el("div", "actions");
  actions.append(next, button("Back", "linkbtn", "back", () => go(pos - 1)));

  // one line = a label on the left, a scale, and under it what the chosen step means
  const line = (key, labelText, promptText, keyCls) => {
    const get = () => (isFeel ? state.feel : (key === "pred" ? state.prediction : state.today)[a]);
    const set = i => { if (isFeel) state.feel = i; else (key === "pred" ? state.prediction : state.today)[a] = i; };
    const row = el("div", "line");
    const label = el("div", "line__label");
    const name = el("div", "line__name");
    name.append(el("i", "key " + keyCls), document.createTextNode(labelText));
    label.append(name);
    if (promptText) label.append(el("div", "line__ask", promptText));
    // five dots to tap, for the questions and the feeling alike
    const scale = createScale({ label: isFeel ? ax.q : labelText + (promptText ? ": " + promptText : ""), onPick: i => { set(i); paint(); } });
    scale.el.classList.add("scale--" + key);
    const cap = el("div", "line__cap");
    cap.setAttribute("aria-live", "polite");
    const body = el("div", "line__body");
    body.append(scale.el, cap);
    row.append(label, body);
    const paintLine = () => {
      const i = get();
      scale.set(key === "pred" ? { today: null, pred: i, mode: "pred" } : { today: i, pred: null, mode: "today" });
      cap.textContent = "";
      if (i == null) { cap.append(el("p", "muted", isFeel ? "Tap a step." : "Tap a step. Its meaning shows here.")); return; }
      // the feeling has words on its two ends only; the steps between are dots
      // since 8 Dec (the statements card) every step says its level: "somewhat agree"
      const says = (isFeel ? B.feel : ax).steps?.[i - 1] || B.levels[i - 1];
      cap.append(el("div", "line__step", "Step " + i + " of " + B.steps));
      if (says) cap.append(el("p", "", says.charAt(0).toUpperCase() + says.slice(1) + "."));
    };
    return { row, get, set, paintLine };
  };
  // The question screens stay concise: two short labels, "Today" and "Prediction". That it is a
  // prediction and not a wish is said once, at the start. survey.html?remind=1 adds one short
  // reminder where the first prediction is placed, to compare.
  const remind = REMIND && a === 0 ? "Your prediction, not your wish." : "";
  const lines = isFeel
    ? [line("pred", "You", "", "key--pred")]
    : [line("today", "Today", "", "key--today"),
       line("pred", "Prediction", remind, "key--pred")];

  // the two ends of the scale, named once above the lines
  const ends = el("div", "line line--ends");
  const poles = el("div", "poles");
  poles.append(el("span", "", ax.l), el("span", "", ax.r));
  ends.append(el("div"), poles);
  const board = el("div", "lines");
  board.append(ends, ...lines.map(l => l.row));

  const top = isFeel ? head(B.axes.length + 0.5, "One more thing", ax.q)
    : head(a + 1, "Statement " + (a + 1) + " of " + B.axes.length, ax.q);
  if (!isFeel && ax.already) {   // one line of what is already happening, under the question
    const now = el("p", "already");
    now.append(el("span", "kicker", "Already happening"), document.createTextNode(ax.already));
    top.append(now);
  }
  mount(stack("stack--l wide", top, board, actions));

  function paint() {
    lines.forEach(l => l.paintLine());
    next.disabled = !lines.every(l => l.get() != null);
    next.textContent = isFeel ? "Next: one more question" : a < B.axes.length - 1 ? "Next statement" : "Next: one more statement";
  }
  // number keys: fill the first empty line, then change the last one
  const pick = i => {
    if (i > B.steps) return;
    const l = lines.find(x => x.get() == null) || lines[lines.length - 1];
    l.set(i); paint();
  };
  return { paint, pick };
}

// What the frame is followed by: one short sentence. It is the only place that says the
// answer is a prediction and not a wish.
function frameIntro() {
  return el("p", "lead read", "Four statements. For each one: where it is today, and where you think it is going, not where you want it to go. " + B.gut);
}

// The frame on a screen of its own: the survey opens on it.
function frameScreen() {
  const actions = el("div", "actions");
  actions.append(button("Start: question 1", "btn", "next", () => go(pos + 1)), button("Back", "linkbtn", "back", () => go(pos - 1)));
  mount(stack("stack--l wide", head(0, "The question", B.frame), frameIntro(), actions));
}

// ---- after the prediction: is this where you want it to go? ---------------------------
function wishScreen() {
  const next = button("Next: last step", "btn", "next", () => go(pos + 1));
  const ready = () => { next.disabled = state.wish == null; };
  const actions = el("div", "actions");
  actions.append(next, button("Back", "linkbtn", "back", () => go(pos - 1)));
  ready();
  mount(stack("stack--l wide",
    head(B.axes.length + 0.5, "One more question", B.wish.q),
    choices("Your answer", B.wish.options, state.wish, v => { state.wish = v; ready(); }),
    actions));
}

// A row of large choices; one is chosen. options: [[value, label], ...]. An optional row can
// be un-chosen by tapping the chosen one again.
function choices(labelText, options, current, onPick, optional) {
  const box = el("div", "stack stack--s");
  const group = el("div", "choices");
  group.setAttribute("role", "radiogroup");
  group.setAttribute("aria-label", labelText);
  const buttons = options.map(([value, text]) => {
    const b = el("button", "choice", text);
    b.type = "button";
    b.setAttribute("role", "radio");
    b.addEventListener("click", () => { current = optional && current === value ? null : value; paint(); onPick(current); });
    group.appendChild(b);
    return { b, value };
  });
  const paint = () => buttons.forEach(o => o.b.setAttribute("aria-checked", o.value === current ? "true" : "false"));
  paint();
  box.append(el("div", "mid", labelText), group);
  return box;
}

// ---- the last step: consent (required), a reason and a tip of data (both optional) -----
function lastScreen() {
  const field = (id, labelText, max, value) => {
    const f = el("div", "field");
    const l = el("label", "", labelText); l.htmlFor = id;
    const i = el("input"); i.type = "text"; i.id = id; i.maxLength = max; i.value = value || ""; i.autocomplete = "off";
    f.append(l, i);
    return { f, i };
  };
  const because = field("w-because", "I predict this because (one line, if you like)", 120, state.because);
  const email = field("w-email", "Email (optional)", 120, state.email);
  email.i.type = "email"; email.i.inputMode = "email"; email.i.autocomplete = "email";
  const keep = () => { state.because = because.i.value; state.email = email.i.value.trim(); };

  const give = button("Add my card", "btn", "", () => { keep(); donate(); });
  const hint = el("p", "note");
  const ready = () => {
    const badMail = email.i.value.trim() !== "" && !validEmail(email.i.value);
    give.disabled = state.consent == null || badMail;
    hint.textContent = badMail ? "That email does not look complete. Fix it or clear the field."
      : state.consent == null ? "Answer the consent question to add your card."
      : state.consent ? "Ready. Shown without your name: there is no name to show."
      : "Ready. Your card still counts among the cards; it will not appear in the publication.";
  };
  const actions = el("div", "actions");
  actions.append(give, button("Back", "linkbtn", "back", () => { keep(); go(pos - 1); }));
  email.i.addEventListener("input", ready);
  ready();

  mount(stack("stack--l wide",
    head(STEPS, "Last step", "Consent, then add your card"),
    stack("",
      el("p", "lead", "A photo of my card, my marks and my words may be shown, without my name, in a master's research publication."),
      choices("Your consent", [[true, "Yes, they may be shown"], [false, "No, keep them out of the publication"]], state.consent, v => { state.consent = v; ready(); })),
    stack("form", because.f),
    stack("",
      stack("stack--s", el("div", "kicker", "Optional"), el("h2", "big big--s", "Tip your data"),
        el("p", "muted", "Like a tip on a bill: two more answers, only if you want to give them. They help read the cards together.")),
      choices(B.lived.q, B.lived.options, state.lived, v => { state.lived = v; }, true),
      choices(B.tech.q, B.tech.options, state.tech, v => { state.tech = v; }, true)),
    stack("",
      stack("stack--s", el("div", "kicker", "Optional"), el("h2", "big big--s", "Stay in the loop"),
        el("p", "muted", "Leave an email to get the results of the booth and news about this research. It is kept apart from your answers."),
        EMAILS_CONNECTED ? null : el("p", "note", "Prototype: this sign-up is not connected yet. For now your address stays on this device.")),
      stack("form", email.f)),
    stack("stack--s", el("p", "note", "The booth keeps your marks, your consent answer, and whatever you add here. Never your name."), hint),
    actions));
}

function donate() {
  if (!complete(state) || state.consent == null || state.wish == null) { go(0); return; }
  const answer = { ...state, frame: B.frame };
  const saved = add(answer);   // a copy on this device; never the email
  if (state.email) addEmail(state.email);
  const card = saved || { ...answer, at: new Date().toISOString() };
  state = fresh();
  showResult(card, { mine: true });
  send(answer);
}

// ---- sending: the talk server keeps online answers apart from the scanned cards ----------
// POST <API>/talk/online -> {id, no}; DELETE <API>/talk/online/<id> removes it. The id stays on
// this device only, so the answer can be deleted from here.
const SENT = "prediction-booth-online-answers";
const sentIds = () => { try { return JSON.parse(localStorage.getItem(SENT) || "[]"); } catch (e) { return []; } };
const keepId = id => { try { localStorage.setItem(SENT, JSON.stringify([...sentIds(), { id, day: new Date().toISOString().slice(0, 10) }])); } catch (e) {} };
const dropId = id => { try { localStorage.setItem(SENT, JSON.stringify(sentIds().filter(x => x.id !== id))); } catch (e) {} };

async function send(a) {
  const say = sending();
  if (!API) { say("off"); return; }
  say("busy");
  try {
    const body = { today: a.today, prediction: a.prediction, feel: a.feel, wish: a.wish, consent: a.consent === true,
      because: a.because || "", lived: a.lived, tech: a.tech, frame: a.frame };
    const r = await fetch(API + "/talk/online", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body), credentials: "omit", referrerPolicy: "no-referrer" });
    if (r.status === 429) { say("busy-server", null, () => send(a)); return; }
    if (!r.ok) throw new Error("status " + r.status);
    const d = await r.json();
    keepId(d.id);
    say("sent", { ...d, consent: a.consent === true });
  } catch (e) { say("failed", null, () => send(a)); }
}
// the line under the card that says where the answer went
let sending = () => () => {};
function statusBox() {
  const box = el("div", "stack stack--s");
  sending = () => (what, d, retry) => {
    box.textContent = "";
    if (what === "off") box.append(el("p", "note", "Not connected yet: nothing is sent, so this card does not count yet. It stays on this device."));
    if (what === "busy") box.append(el("p", "note", "Adding your card…"));
    if (what === "failed") box.append(el("p", "note", "Your card could not be sent just now, so it does not count yet. It stays on this device."), button("Try again", "linkbtn", "", retry));
    if (what === "busy-server") box.append(el("p", "note", "Many answers are arriving at once: try again in a minute. Your card stays on this device until then."), button("Try again", "linkbtn", "", retry));
    if (what === "sent") {
      box.append(el("p", "", "Your card now counts among the cards" + (d && d.no ? ", as online card " + String(d.no).padStart(3, "0") : "") + "." +
          (d && d.consent === false ? " As you chose, it stays out of the publication: the site counts it but does not show its dots." : "")));
      // on the wall it pulses among the others (wall.html?mine=): the loop from this card to the wall
      if (d && d.consent !== false && d.id) box.append(link("wall.html?mine=" + encodeURIComponent(d.id), "See it on the wall"));
      box.append(button("Delete my card", "linkbtn", "", () => remove(d.id, box)));
    }
  };
  return box;
}
async function remove(id, box) {
  box.textContent = "";
  box.append(el("p", "note", "Deleting…"));
  try {
    const r = await fetch(API + "/talk/online/" + encodeURIComponent(id), { method: "DELETE", credentials: "omit", referrerPolicy: "no-referrer" });
    if (!r.ok && r.status !== 404) throw new Error("status " + r.status);
    dropId(id);
    box.textContent = "";
    box.append(el("p", "", "Deleted. Your card no longer counts."));
  } catch (e) {
    box.textContent = "";
    box.append(el("p", "note", "It could not be deleted just now. Try again later."), button("Try again", "linkbtn", "", () => remove(id, box)));
  }
}

// ---- the card: its dots, as on the wall, and the text the booth makes of them --------------
function presetChips(active) {
  const chips = el("div", "chips");
  B.presets.forEach((pr, k) => {
    const c = el("button", "chip", pr.name);
    c.type = "button";
    c.setAttribute("aria-pressed", k === active ? "true" : "false");
    c.addEventListener("click", () => usePreset(k));
    chips.appendChild(c);
  });
  return chips;
}

function showResult(card, meta) {
  view = null;
  const again = () => { state = fresh(); history.replaceState(null, "", location.pathname); go(0); };
  const actions = el("div", "actions");
  const see = meta.preset != null ? link("scenarios.html#" + (meta.preset + 1), "Back to trends") : link("wall.html", "See every card");
  if (meta.mine) { see.className = "btn"; actions.append(see); }
  else { see.className = "linkbtn"; actions.append(button("Answer yourself", "btn", "next", again), see); }

  const top = meta.mine
    ? stack("", stack("stack--s", el("div", "kicker", "Your card"), el("h1", "big", "Thank you.")), statusBox(), actions)
    : stack("", stack("stack--s", el("div", "kicker", "Example, not sent"), el("h1", "big", meta.title)),
        el("p", "lead", meta.note), meta.preset != null ? presetChips(meta.preset) : null, actions);

  const text = compose(card);
  const words = stack("stack--s text",
    el("div", "kicker", "How your prediction might be interpreted"),
    el("h2", "big big--s", titleOf(card)),
    el("p", "", text.today), el("p", "", text.prediction), el("p", "", (text.priceLead ? text.priceLead + " " : "") + text.price));
  // a small note in context: where the text comes from
  const info = el("details", "info");
  info.append(el("summary", "", "How this text is made"));
  const why = el("p", "", "It is put together from sentences written in advance: one for each step you chose, and a line on what your biggest move costs. ");
  why.append(link("about.html#how", "The three rules"), ".");
  info.append(why);

  mount(stack("stack--l wide", top, rows([card], { one: true, feel: !!card.feel }), key({ colours: !!card.feel, shift: false }), stack("stack--s", words, info)));
}

function usePreset(k) {
  const pr = B.presets[k];
  if (!pr) return;
  const mid = Math.ceil(B.steps / 2);
  showResult({ today: [mid, mid, mid, mid], prediction: pr.pred.slice(), feel: null, frame: B.frame, at: new Date().toISOString() },
    { preset: k, title: pr.name,
      note: "A scenario shown as a card: today sits in the middle of every scale, and the prediction is this scenario." +
        (pr.text ? " From the zine: " + pr.text : "") });
}

// ---- keys (quiet helpers): Enter = the main action, Esc = back, 1-5 = choose a step ----
document.addEventListener("keydown", e => {
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
  const inField = e.target instanceof Element && e.target.matches("input, textarea, select");
  const press = role => { const b = screen.querySelector('[data-role="' + role + '"]:not([disabled])'); if (b) { e.preventDefault(); b.click(); } };
  if (e.key === "Escape") press("back");
  if (inField) return;
  if (e.key === "Enter" && !(e.target instanceof Element && e.target.closest("button, a"))) press("next");
  if (/^[1-9]$/.test(e.key) && view) { e.preventDefault(); view.pick(parseInt(e.key, 10)); }
});

// ?m=232344532 opens an answer without saving it: four digits for today, four for the
// prediction, one for the feeling, 1 = worried to 5 = hopeful (each 1 to 5). ?preset=3 opens a ready-made answer.
const qs = new URLSearchParams(location.search);
const digits = (qs.get("m") || "").replace(/[^1-9]/g, "").split("").map(Number);
if (digits.length === 9 && digits.slice(0, 8).every(v => v <= B.steps) && digits[8] <= B.feel.stops) {
  showResult({ today: digits.slice(0, 4), prediction: digits.slice(4, 8), feel: digits[8], frame: B.frame, at: new Date().toISOString() },
    { title: "An answer from a link", note: "Opened from a link. Nothing is saved or sent." });
} else if (qs.get("preset") !== null && B.presets[parseInt(qs.get("preset"), 10)]) {
  usePreset(parseInt(qs.get("preset"), 10));
} else render();
