// One card read and checked, the same on Maks's booth page (booth.html) and for visitors on connect/
// (Maks, 11 Dec: "user side connect should be simpler, work as my scan page: scan, correct, let's go").
//   readAny(reader, canvas, guide)  the reader, trying the booth card and the 2 Dec pilot card
//   fromRead(r) / blankCard()       a card to check: dots, sticker colours, what to check
//   checkParts(card, onChange)      the card picture and one line per sticker (place and colour)
// The colours are the visitor's key to their card, so they are checked here, sticker by sticker.
import { el } from "./dots.js";
import { cardRows } from "./hist.js";
import { createScale } from "./scale.js";
import { BOOTH as B } from "./content.js";

// no pink sticker at the booth (Maks, 11 Dec)
export const COLOURS = [["red", "Red", "#e8483b"], ["yellow", "Yellow", "#f4c22f"], ["green", "Green", "#3cae5c"],
  ["blue", "Blue", "#3b80db"], ["white", "White", "#f3efe6"]];
export const COL = v => { const c = String(v || "").replace("inside ", "").trim(); return COLOURS.some(x => x[0] === c) ? c : null; };
const hex = c => COLOURS.find(x => x[0] === c)?.[2] || "transparent";
const nameOf = c => COLOURS.find(x => x[0] === c)?.[1] || "Not read";
const STEP = v => (Number.isInteger(v) && v >= 1 && v <= 5 ? v : null);
const four = f => [0, 1, 2, 3].map(f);

// The booth card has the feeling as its fifth row; the 2 Dec pilot card a years line. A picture with
// no outline where the card fills the frame has no edges to find: then the whole picture is the card.
export async function readAny(mod, canvas, guide) {
  const whole = [[0, 0], [canvas.width, 0], [canvas.width, canvas.height], [0, canvas.height]];
  const tries = [[guide, "feel"], [guide, "years"]];
  if (!guide) tries.push([whole, "feel"], [whole, "years"]);
  let r = null;
  try {
    for (const [g, layout] of tries) {
      if (mod.configure) mod.configure({ layout });
      r = await mod.readCard(canvas, { ...(g ? { guide: g } : {}), noThrow: true, debug: true });
      if (r && r.ok !== false) break;
    }
  } finally { if (mod.configure) mod.configure({ layout: "feel" }); }
  return r;
}

// a photo (the phone's camera app or its library) as a canvas for the reader
export async function canvasOf(file) {
  let img;
  try { img = await createImageBitmap(file, { imageOrientation: "from-image" }); } catch (e) { img = await createImageBitmap(file); }
  const c = document.createElement("canvas");
  c.width = img.width; c.height = img.height;
  c.getContext("2d").drawImage(img, 0, 0);
  return c;
}

// ---- the read, as the laptop stores it ----------------------------------------------------------
// server.py signature(): every sticker as [x, y, d, colour] in mm; a pale centre is a white sticker
const signatureOf = stickers => (stickers || []).map(s => [s.x, s.y, s.d, s.colour === "pale" ? "white" : s.colour]);
export function blankCard() {
  return { layout: "feel", today: four(() => null), prediction: four(() => null), feel: null, years: null, yearsLabel: null,
    colours: { today: four(() => null), prediction: four(() => null), feel: null, years: null },
    unsure: new Set(), signature: [], byHand: true };
}
export function fromRead(r) {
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

// ---- the check: the card picture, and one line per sticker -----------------------------------------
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
function stickerLine(card, name, field, kind, get, set, getCol, setCol, onChange) {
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
    flag.hidden = !card.unsure.has(field);
    row.classList.toggle("is-unsure", card.unsure.has(field));
  };
  function touched() { card.unsure.delete(field); paint(); onChange(); }
  chip.addEventListener("click", () => {
    pick.hidden = !pick.hidden;
    pick.textContent = "";
    if (!pick.hidden) pick.append(swatches(name + " colour", getCol(), v => { setCol(v); pick.hidden = true; touched(); }));
  });
  row.append(top, scale.el, pick);
  paint();
  return row;
}

// The card picture and the sticker lines. onChange runs after every tap (and once now, by the caller).
// The lead says what is left to check; missing() counts stickers without a place.
export function checkParts(card, onChange) {
  const pic = el("div", "booth-pic");
  const lead = el("p", "lead");
  const draw = () => {
    pic.textContent = "";
    pic.append(cardRows({ id: "card-check", today: card.today, prediction: card.prediction, feel: card.feel },
      { small: true, feel: card.layout === "feel", colours: { today: card.colours.today.map(COL), prediction: card.colours.prediction.map(COL), feel: COL(card.colours.feel) } }));
    const doubts = card.unsure.size;
    lead.textContent = card.byHand ? "Tap where each sticker sits, and its colour."
      : "Compare the picture with the card." + (doubts ? " The scan was unsure about " + doubts + (doubts === 1 ? " sticker." : " stickers.") : "");
  };
  const changed = () => { draw(); onChange(); };
  const blocks = B.axes.map((ax, a) => {
    const s = el("div", "stack stack--s bq");
    s.append(el("h2", "mid", (a + 1) + ". " + ax.q),
      stickerLine(card, "Big sticker · today", `Q${a + 1}.today`, "today", () => card.today[a], v => { card.today[a] = v; },
        () => card.colours.today[a], v => { card.colours.today[a] = v; }, changed),
      stickerLine(card, "Small sticker · prediction", `Q${a + 1}.prediction`, "pred", () => card.prediction[a], v => { card.prediction[a] = v; },
        () => card.colours.prediction[a], v => { card.colours.prediction[a] = v; }, changed));
    return s;
  });
  if (card.layout === "feel") {
    const s = el("div", "stack stack--s bq");
    // any one sticker, big or small (Maks, 10 Dec: "Any one sticker.")
    s.append(el("h2", "mid", B.feel.q),
      stickerLine(card, "One sticker, big or small", "feel", "any", () => card.feel, v => { card.feel = v; }, () => card.colours.feel, v => { card.colours.feel = v; }, changed));
    blocks.push(s);
  }
  draw();
  // the corrections, folded under one button (Maks, 11 Dec: "preview and manual input under a button
  // to fix if wrong"); open from the start when there is nothing to preview or something must be filled
  const fixBody = el("div", "stack stack--l");
  fixBody.append(...blocks);
  const fixBtn = el("button", "linkbtn", "Something wrong? Fix it");
  fixBtn.type = "button";
  const setOpen = open => {
    fixBody.hidden = !open;
    fixBtn.textContent = open ? "Hide the corrections" : "Something wrong? Fix it";
    fixBtn.setAttribute("aria-expanded", open ? "true" : "false");
  };
  fixBtn.addEventListener("click", () => setOpen(fixBody.hidden));
  const fix = el("div", "stack stack--l");
  const fixBar = el("div", "actions");
  fixBar.append(fixBtn);
  fix.append(fixBar, fixBody);
  setOpen(false);
  return {
    fix, openFix: () => setOpen(true),
    pic, lead, fields: blocks,
    clean: () => !card.byHand && !card.unsure.size,
    missing: () => [...card.today, ...card.prediction].filter(v => v == null).length
  };
}
