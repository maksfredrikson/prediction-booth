// Cards compared with rooms (11 Dec, Maks: "on card page, add info on how does a card compares to the
// answers in the room", and on Trends "add block of comparison between the rooms there"). A room is a
// place in cards/places.json (Rotterdam, Amsterdam), or Online. Used by connect.js (one card against its
// room) and scenarios.js (the rooms against each other).
// Each statement is one line per row, as on the wall: five steps, a halftone disc where the row's today
// sits, a solid dot where its prediction sits, and its shift between them; the hopeful statement has one
// dot. A room is its average; a card is itself. All in ink: sticker colours are private.
import { BOOTH as B } from "./content.js";
import { el } from "./dots.js";

const NS = "http://www.w3.org/2000/svg";
const S = (tag, attrs, parent) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); if (parent) parent.appendChild(n); return n; };
const ok = v => Number.isFinite(v) && v >= 1 && v <= B.steps;
export const full = c => [c.today, c.prediction].every(a => Array.isArray(a) && a.length === B.axes.length && a.every(ok));
const avg = vs => { const g = vs.filter(ok); return g.length ? g.reduce((s, v) => s + v, 0) / g.length : null; };

// a room's average card: today and prediction on each statement, and the hopeful statement
export function meanOf(cards) {
  const cs = cards.filter(full);
  return {
    n: cs.length,
    today: B.axes.map((_, a) => avg(cs.map(c => c.today[a]))),
    prediction: B.axes.map((_, a) => avg(cs.map(c => c.prediction[a]))),
    feel: avg(cs.map(c => c.feel))
  };
}

// the halftone of a "today" disc (as js/hist.js defines it), once per page
function defs() {
  if (document.getElementById("h-ht")) return;
  const svg = S("svg", { width: 0, height: 0, style: "position:absolute", "aria-hidden": "true" }, document.body);
  const pat = S("pattern", { id: "h-ht", width: 5, height: 5, patternUnits: "userSpaceOnUse" }, S("defs", {}, svg));
  S("circle", { cx: 1.25, cy: 1.25, r: 1.15, class: "h-ht-dot" }, pat);
  S("circle", { cx: 3.75, cy: 3.75, r: 1.15, class: "h-ht-dot" }, pat);
}

const H = 30;
// x as a share of the line's width, so the line takes any width and its dots stay round
const X = v => ((v - 0.5) / B.steps * 100).toFixed(2) + "%";
const fmt = v => (v == null ? "no answer" : (Math.round(v * 10) / 10).toString());
// one row on one statement: t = today, p = prediction (the hopeful statement: p only)
function line(t, p) {
  const svg = S("svg", { class: "cmp__svg", height: H, "aria-hidden": "true" });
  const y = H / 2;
  S("line", { x1: "0%", x2: "100%", y1: y, y2: y, class: "h-axis" }, svg);
  for (let s = 1; s <= B.steps; s++) S("circle", { cx: X(s), cy: y, r: 3.5, class: "h-step" }, svg);
  if (ok(t) && ok(p) && Math.abs(p - t) >= 0.25) S("line", { x1: X(t), x2: X(p), y1: y, y2: y, class: "cmp__shift" }, svg);
  if (ok(t)) S("circle", { cx: X(t), cy: y, r: 10, class: "h-own-today" }, svg);
  if (ok(p)) S("circle", { cx: X(p), cy: y, r: 6.5, class: "h-own-pred" }, svg);
  return svg;
}

// rows: [{ name, today[4], prediction[4], feel }]; one block per statement, then the hopeful one
export function compareBlock(rows) {
  defs();
  const box = el("div", "cmp");
  const statements = [...B.axes.map((ax, a) => ({ q: ax.q, a })), { q: B.feel.q, a: -1 }];
  statements.forEach(({ q, a }, i) => {
    const st = el("div", "cmp__q");
    const head = el("p", "cmp__text");
    head.append(el("span", "cmp__no", String(i + 1)), q);
    st.append(head);
    rows.forEach(r => {
      const t = a < 0 ? null : r.today[a], p = a < 0 ? r.feel : r.prediction[a];
      const row = el("div", "cmp__row");
      row.append(el("span", "cmp__name", r.name), line(t, p));
      row.setAttribute("aria-label", r.name + ": " + (a < 0 ? fmt(p) : "today " + fmt(t) + ", prediction " + fmt(p)) + " of 5, from Disagree to Agree");
      row.setAttribute("role", "img");
      st.append(row);
    });
    box.append(st);
  });
  const poles = el("div", "cmp__poles");
  poles.append(el("span", "", B.axes[0].l), el("span", "", B.axes[0].r));
  box.append(poles);
  return box;
}

// where two rows differ most: the statement whose predictions are furthest apart, and the hopeful one
export function apart(x, y) {
  let most = null;
  B.axes.forEach((ax, a) => {
    const d = (x.prediction[a] ?? NaN) - (y.prediction[a] ?? NaN);
    if (Number.isFinite(d) && (!most || Math.abs(d) > Math.abs(most.d))) most = { a, d, q: ax.q.replace(/\.$/, ""), x: fmt(x.prediction[a]), y: fmt(y.prediction[a]) };
  });
  const feel = ok(x.feel) && ok(y.feel) ? { d: x.feel - y.feel, x: fmt(x.feel), y: fmt(y.feel) } : null;
  return { most, feel };
}

// A card against its room: the other cards from the same place, or every other card when its place has
// fewer than three others. places: PLACES from cards.js (All first). you: true on the holder's own card
// page ("you"), else "this card". Returns null with too few to say. Two sentences, today and where it is
// going, from the average of the card's step differences from the room (Maks, 11 Dec: "make 'Next to the
// other cards' block simpler, focus on comparing today and prediction in some concise way").
// Wording: Claude's draft.
export function roomFor(card, places, you) {
  if (!full(card)) return null;
  const P = places.slice(1).find(p => p.cards.some(c => c.id === card.id));
  let others = (P ? P.cards : []).filter(c => c.id !== card.id && full(c)), where = P ? P.name : null;
  if (others.length < 3) { others = places[0].cards.filter(c => c.id !== card.id && full(c)); where = null; }
  if (others.length < 3) return null;
  const room = meanOf(others);
  // quantified (Maks, 11 Dec: "make comparison to the room quantified"): the average step over the
  // four statements, the card's and the room's, and how many steps apart
  const avg = v => v.reduce((s, x) => s + x, 0) / v.length;
  const them = where ? "the room" : "the others";
  const say = (head, k) => {
    const x = avg(card[k]), y = avg(room[k]), d = Math.round((x - y) * 10) / 10;
    return head + (you ? "you " : "this card ") + (you ? "are" : "is") + " at " + x.toFixed(1) + ", " + them + " at " + y.toFixed(1)
      + (d === 0 ? ", the same." : ": " + Math.abs(d).toFixed(1) + (Math.abs(d) === 1 ? " step" : " steps") + " more toward " + (d > 0 ? "agree" : "disagree") + ".");
  };
  const said = [say("Today ", "today"), say("Where it is going, ", "prediction")];
  const scale = "Averages over the four statements, from 1, disagree, to 5, agree.";
  return { where, others, room, said, scale, name: where ? where + ", " + others.length + " other cards" : "Everyone else, " + others.length + " cards" };
}

// The card and its room on one line per statement: the card's today (halftone) and prediction (solid),
// the room's average as two rings, today (big) and prediction (small).
// colours: the card's sticker colours, given only on the phone holding it (connect.js)
const HEX = { red: "#e8483b", yellow: "#f4c22f", green: "#3cae5c", blue: "#3b80db", pink: "#f07db3", white: "#f3efe6" };
export function pairBlock(card, room, roomName, you, colours) {
  defs();
  const box = el("div", "cmp cmp--pair");
  const key = el("div", "cmp__key");
  const mark = (cls, r) => { const s = S("svg", { width: 22, height: 22, viewBox: "0 0 22 22", "aria-hidden": "true" }); S("circle", { cx: 11, cy: 11, r, class: cls }, s); return s; };
  const item = (nodes, text) => { const i = el("span", "cmp__keyitem"); i.append(...nodes, text); return i; };
  key.append(item([mark("h-own-today", 9), mark("h-own-pred", 6)], you ? "Your card: today, going to" : "This card: today, going to"),
    item([mark("cmp__ring", 9), mark("cmp__ring", 5.5)], roomName + ", average"));
  box.append(key);
  const statements = [...B.axes.map((ax, a) => ({ q: ax.q, a })), { q: B.feel.q, a: -1 }];
  statements.forEach(({ q, a }, i) => {
    const st = el("div", "cmp__q");
    const head = el("p", "cmp__text");
    head.append(el("span", "cmp__no", String(i + 1)), q);
    const svg = S("svg", { class: "cmp__svg", height: H, "aria-hidden": "true" });
    const y = H / 2;
    // the numbers, next to the statement
    const n1 = v => (ok(v) ? (Math.round(v * 10) / 10).toString() : "–");
    const vals = a < 0
      ? (you ? "You " : "Card ") + n1(card.feel) + " · room " + n1(room.feel)
      : (you ? "You " : "Card ") + n1(card.today[a]) + " → " + n1(card.prediction[a]) + " · room " + n1(room.today[a]) + " → " + n1(room.prediction[a]);
    head.append(el("span", "cmp__val", vals));
    // the five steps as the card's printed dots, no line (Maks, 11 Dec: "make 5 steps dots, rather than circles")
    for (let s = 1; s <= B.steps; s++) S("circle", { cx: X(s), cy: y, r: 1.75, class: "h-dot" }, svg);
    const rt = a < 0 ? null : room.today[a], rp = a < 0 ? room.feel : room.prediction[a];
    const ct = a < 0 ? null : card.today[a], cp = a < 0 ? card.feel : card.prediction[a];
    if (ok(rt)) S("circle", { cx: X(rt), cy: y, r: 11, class: "cmp__ring" }, svg);
    if (ok(rp)) S("circle", { cx: X(rp), cy: y, r: 7, class: "cmp__ring" }, svg);
    const kt = a < 0 ? null : HEX[colours?.today?.[a]], kp = HEX[a < 0 ? colours?.feel : colours?.prediction?.[a]];
    if (ok(ct)) S("circle", { cx: X(ct), cy: y, r: 9, ...(kt ? { fill: kt, class: "h-sticker" } : { class: "h-own-today" }) }, svg);
    if (ok(cp)) S("circle", { cx: X(cp), cy: y, r: 5.5, ...(kp ? { fill: kp, class: "h-sticker" } : { class: "h-own-pred" }) }, svg);
    st.setAttribute("role", "img");
    st.setAttribute("aria-label", q + " " + (a < 0 ? "Card " + fmt(cp) + ", room " + fmt(rp) : "Today: card " + fmt(ct) + ", room " + fmt(rt) + ". Going to: card " + fmt(cp) + ", room " + fmt(rp)) + ". Of 5, from Disagree to Agree.");
    st.append(head, svg);
    box.append(st);
  });
  const poles = el("div", "cmp__poles");
  poles.append(el("span", "", B.axes[0].l), el("span", "", B.axes[0].r));
  box.append(poles);
  return box;
}
