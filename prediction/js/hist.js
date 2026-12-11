// The website's drawing (7 Dec 2026): the wall as histogram-like shapes (js/wallsite.js), and one
// card as its dots (the wall's cards, the project page's row of cards, scenarios, the card page).
// The projector (js/wall.js) and the survey still draw piles of dots (js/piles.js, js/rows.js).
// One row per question: its two end labels at the ends of the axis, five steps on the line, and
// the room's answers as two mirrored stacks: the prediction above the line, today below it, the
// same sides as on the projector.
// One block is one card, in full ink. Today is a halftone block, the prediction a solid one. The
// room's shift (average today to average prediction) is the arrow on the line. A card can be
// "yours" (the one just added on this device, or the one opened on this phone on connect/): its two
// answers are dots on the line, big for today and small for the prediction.
//
// One card on its own (cardRows) is drawn as the paper card is: five small dots per row and the
// card's own dots on them. No line.
//
// Everything is ink. Sticker colours are private: since 7 Dec the site shows where a card's
// stickers went, never which colours were picked, because the colours are the key that opens a
// card on connect/ (Maks: "We show where your stickers went, never which colours you picked. The
// colours are your key."). Nothing here knows a sticker colour, except cardRows' o.colours (10 Dec): on
// connect/connections.html, connected holders see each other's card in its sticker colours (Maks: "you
// see not the grayscale version of the card, but the color version of their card").
//
// Nothing here names a question or an end label: every text comes from the content object
// (js/content.js), so a change of wording needs no change here.
import { BOOTH } from "./content.js";

const NS = "http://www.w3.org/2000/svg";
const S = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.append(e);
  return e;
};
const H = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const ok = (v, n) => Number.isInteger(v) && v >= 1 && v <= n;
const feelOf = (c, F) => { const v = Number(c.feel ?? c.feeling); return F && ok(v, F.stops) ? v : null; };
const sentence = s => s.charAt(0).toUpperCase() + s.slice(1) + (/[.?!]$/.test(s) ? "" : ".");
const signed = d => (d > 0 ? "+" : d < 0 ? "−" : "") + Math.abs(d).toFixed(1);

// the two names of the lanes, and how a step is said, as on the survey (js/survey.js)
const LANES = { today: "Today", pred: "Prediction" };
// which of the two is drawn above the line. The live wall has the prediction above; "today" flips it.
const ABOVE = "pred";
const side = k => (k === ABOVE ? "above" : "below") + " the line";
const LEAD = "A country where ";

// ---- counting -------------------------------------------------------------------------------
// rows: one per question, then the feeling when a card has one.
export function summarise(cards, B = BOOTH) {
  const n = B.steps;
  const rows = B.axes.map((a, i) => {
    const t = Array(n).fill(0), p = Array(n).fill(0);
    let both = 0, st = 0, sp = 0, right = 0, left = 0;
    for (const c of cards) {
      const v = c.today?.[i], w = c.prediction?.[i];
      if (ok(v, n)) t[v - 1]++;
      if (ok(w, n)) p[w - 1]++;
      if (ok(v, n) && ok(w, n)) { both++; st += v; sp += w; if (w > v) right++; else if (w < v) left++; }
    }
    return {
      kind: "axis", i, n, q: a.q, l: a.l, r: a.r, steps: a.steps, lead: a.lead,
      lanes: [{ k: "today", name: LANES.today, counts: t }, { k: "pred", name: LANES.pred, counts: p }],
      mean: both ? [st / both, sp / both] : null,
      moves: { both, right, left, same: both - right - left }
    };
  });
  const F = B.feel;
  if (F) {
    const f = Array(F.stops).fill(0);
    cards.forEach(c => { const v = feelOf(c, F); if (v) f[v - 1]++; });
    if (f.some(Boolean)) rows.push({ kind: "feel", n: F.stops, q: F.q, l: F.l, r: F.r, lanes: [{ k: "pred", name: "", counts: f }], mean: null });
  }
  const most = Math.max(1, ...rows.flatMap(r => r.lanes.flatMap(l => l.counts)));
  return { rows, most, count: cards.length };
}

// a plain sentence per question for screen readers (the chart itself is hidden from them)
export function describe(cards, B = BOOTH) {
  const n = B.steps;
  if (cards.length === 1) {
    const c = cards[0];
    return B.axes.map((a, i) => `${sentence(a.q)} Today step ${c.today?.[i] ?? "none"}, going to step ${c.prediction?.[i] ?? "none"} of ${n}, from ${a.l} to ${a.r}.`).join(" ")
      + (feelOf(c, B.feel) ? ` ${B.feel.q} ${B.levels?.[feelOf(c, B.feel) - 1] || "Step " + feelOf(c, B.feel)}.` : "");
  }
  return cards.length + " cards. " + summarise(cards, B).rows.filter(r => r.kind === "axis").map(r =>
    `${sentence(r.q)} ${r.moves.right} move toward ${r.r}, ${r.moves.same} stay, ${r.moves.left} move toward ${r.l}.`).join(" ");
}

// ---- drawing ----------------------------------------------------------------------------------
// One block per card while the tallest stack fits; past that the blocks thin into lines and the
// stack reads as a bar. Every row of one wall shares the block size, so heights compare.
// The height of one block. One size for every row of a wall, set by its tallest stack, so that a
// block is the same card everywhere; whole pixels while blocks are still told apart.
function pitch(most, W) {
  const room = W < 520 ? 66 : 120;                // the most a stack may rise from the line
  let p = Math.min(W < 520 ? 12 : 14, room / most);
  if (p >= 3) p = Math.floor(p);
  return p;
}

// a stack of `count` blocks at x, growing from y0 in direction dir (-1 up, 1 down)
function stack(svg, kind, count, x, y0, dir, bw, p) {
  if (!count) return;
  const g = S("g", { class: "h-stack h-stack--" + kind }, svg);
  const gapU = p >= 9 ? 3 : p >= 5 ? 2 : p >= 3 ? 1 : 0;      // air between two blocks
  const h = p - gapU;
  const x0 = Math.round(x - bw / 2);
  if (kind === "pred") {
    if (!gapU) { S("rect", { x: x0, y: dir < 0 ? y0 - count * p : y0, width: bw, height: count * p }, g); return; }
    for (let k = 0; k < count; k++) S("rect", { x: x0, y: dir < 0 ? y0 - k * p - h : y0 + k * p, width: bw, height: h }, g);
    return;
  }
  // today: a halftone block. Rows of round dots, every other row shifted by half a step.
  const rowsPer = Math.max(1, Math.floor((h + 1) / 4));
  const d = Math.max(1.5, Math.min(3, (h / rowsPer) * 0.74));
  const step = Math.max(d * 1.6, 3.2);
  const dots = Math.max(2, Math.floor((bw - d) / step) + 1);
  const span = (dots - 1) * step;
  let line = 0;
  const total = gapU ? count : Math.max(1, Math.round((count * p) / 3.2));     // lines in a solid bar
  for (let k = 0; k < total; k++) {
    for (let j = 0; j < (gapU ? rowsPer : 1); j++, line++) {
      const off = gapU ? k * p + ((j + 0.5) * h) / rowsPer : (k + 0.5) * ((count * p) / total);
      const y = y0 + dir * off;
      const shift = line % 2 ? step / 2 : 0, len = line % 2 ? span - step : span;
      const xa = x - span / 2 + shift;
      S("line", { x1: xa, x2: xa + len + 0.01, y1: y, y2: y, "stroke-width": d, "stroke-dasharray": "0.01 " + (step - 0.01) }, g);
    }
  }
}

// What one card put on a row: its two steps (the feeling row has one answer, any one sticker
// on the card since 10 Dec, drawn as the small dot). c may also be the card's dots after a conversation ({today, prediction, feel}).
const marksOf = (c, row, F) => (row.kind === "feel"
  ? { today: null, pred: feelOf(c, F) }
  : { today: c.today?.[row.i], pred: c.prediction?.[row.i] });

// One card's two dots on a row, as on the paper card: a big one for today and a small one for the
// prediction; the small one lies on the big one where they share a step. In ink: a halftone disc
// for today, a solid one for the prediction.
const todayDot = (svg, cx, cy, r) => { S("circle", { cx, cy, r, class: "h-own-bg" }, svg); S("circle", { cx, cy, r, class: "h-own-today" }, svg); };
const predDot = (svg, cx, cy, r) => S("circle", { cx, cy, r, class: "h-own-pred" }, svg);
// the stickers' own colours, as connect.js names them
const HEX = { red: "#e8483b", yellow: "#f4c22f", green: "#3cae5c", blue: "#3b80db", pink: "#f07db3", white: "#f3efe6" };
function sticker(svg, cx, cy, r, name, ink) {
  if (!HEX[name]) return ink(svg, cx, cy, r);
  S("circle", { cx, cy, r, fill: HEX[name], class: "h-sticker" }, svg);
}
function own(svg, X, y, m, n, o) {
  if (o.c) {
    if (ok(m.today, n)) sticker(svg, X(m.today), y, o.rT, o.c.today, todayDot);
    if (ok(m.pred, n)) sticker(svg, X(m.pred), y, o.rP, o.c.pred, predDot);
    return;
  }
  if (ok(m.today, n)) todayDot(svg, X(m.today), y, o.rT);
  if (ok(m.pred, n)) predDot(svg, X(m.pred), y, o.rP);
}
// After a conversation (connect/) a card's holder may have moved dots. As on the projector: a ring
// round each dot the card put down at the booth; where a dot was moved, a dotted line to its place
// now and the dot again there, ringed. was, now: what marksOf gives for the card then and now.
function movedMarks(svg, X, y, was, now, n, o) {
  for (const [k, r, draw] of [["today", o.rT, todayDot], ["pred", o.rP, predDot]]) {
    const a = was[k], b = now?.[k];
    if (!ok(a, n)) continue;
    const ring = r + Math.max(2.5, r * 0.4);
    S("circle", { cx: X(a), cy: y, r: ring, class: "h-moved" }, svg);
    if (!ok(b, n) || b === a) continue;
    const d = Math.sign(b - a);
    S("line", { x1: X(a) + d * ring, x2: X(b) - d * ring, y1: y, y2: y, class: "h-nowline" }, svg);
    draw(svg, X(b), y, r);
    S("circle", { cx: X(b), cy: y, r: ring, class: "h-moved" }, svg);
  }
}

function drawRow(svg, row, g) {
  const W = Math.max(220, Math.round(svg.clientWidth || svg.parentNode?.clientWidth || 600));
  const n = row.n, band = W / n, X = s => (s - 0.5) * band;
  const small = W < 480;
  const p = pitch(g.most, W);
  // each row is as tall as its own tallest stack needs, mirrored, so the line stays in the middle
  const reach = Math.max(24, Math.ceil(Math.max(...row.lanes.flatMap(l => l.counts)) * p));
  const two = row.lanes.length === 2;
  const cap = 18, num = 15, gap = 14;               // caption line, count line, air round the line
  const y0 = cap + num + reach + gap;               // the line
  const Ht = two ? y0 + gap + reach + num + cap : y0 + 16;
  svg.setAttribute("height", Ht);
  svg.setAttribute("viewBox", `0 0 ${W} ${Ht}`);
  svg.replaceChildren();
  const bw = Math.round(Math.min(band * 0.68, 96));

  // the lane names, in the corners
  const up = two ? row.lanes.find(l => l.k === ABOVE) : row.lanes[0], down = two ? row.lanes.find(l => l.k !== ABOVE) : null;
  if (two) {
    S("text", { x: 0, y: 11, class: "h-cap" }, svg).textContent = up.name;
    S("text", { x: 0, y: Ht - 4, class: "h-cap" }, svg).textContent = down.name;
  }
  // the line, the room's shift on it, the five steps
  S("line", { x1: 0, x2: W, y1: y0, y2: y0, class: "h-axis" }, svg);
  // the room's shift: from the average today to the average prediction, on the line
  const x1 = row.mean ? X(row.mean[0]) : 0, x2 = row.mean ? X(row.mean[1]) : 0, d = Math.sign(x2 - x1);
  const far = Math.abs(x2 - x1) >= 16;
  if (row.mean && far) S("line", { x1, x2: x2 - d * 8, y1: y0, y2: y0, class: "h-shift" }, svg);
  for (let s = 1; s <= n; s++) S("circle", { cx: X(s), cy: y0, r: small ? 3.5 : 4, class: "h-step" }, svg);
  if (row.mean && far) S("path", { d: `M${x2 - d * 11} ${y0 - 6.5} L${x2} ${y0} L${x2 - d * 11} ${y0 + 6.5} Z`, class: "h-shift-head" }, svg);
  else if (row.mean) S("circle", { cx: (x1 + x2) / 2, cy: y0, r: 4.5, class: "h-shift-head" }, svg);

  // the stacks and their counts
  const lane = (l, dir) => l.counts.forEach((c, k) => {
    const x = X(k + 1);
    stack(svg, l.k, c, x, y0 + dir * gap, dir, bw, p);
    if (c) S("text", { x, y: dir < 0 ? y0 - gap - c * p - 5 : y0 + gap + c * p + 12, class: "h-count" }, svg).textContent = c;
  });
  lane(up, -1);
  if (down) lane(down, 1);

  // cards linked on connect/ (8 Dec): a light arc on the line between where the two cards' small
  // stickers sit (the prediction; the feeling on its row), in the air between the line and the
  // stacks. One arc per pair of steps, thicker the more pairs share it; none where two linked cards
  // agree.
  if (g.links.length) {
    const lk = S("g", { class: "h-links" }, svg), seen = new Map();
    for (const [a, b] of g.links) {
      const p = marksOf(g.byId.get(a), row, g.F).pred, q = marksOf(g.byId.get(b), row, g.F).pred;
      if (!ok(p, n) || !ok(q, n) || p === q) continue;
      const k = Math.min(p, q) + "-" + Math.max(p, q);
      seen.set(k, (seen.get(k) || 0) + 1);
    }
    for (const [k, count] of seen) {
      const [p, q] = k.split("-").map(Number), x1 = X(p), x2 = X(q), h = gap - 5;
      S("path", { d: `M${x1} ${y0 - 5} Q${(x1 + x2) / 2} ${y0 - 5 - 2 * h} ${x2} ${y0 - 5}`, class: "h-link", style: `stroke-width:${Math.min(4, 1 + (count - 1) * 0.5)}` }, lk);
    }
  }

  // the visitor's own cards: their two dots on the line; one just added pulses for a few seconds
  // g.colours: Map of card id -> its sticker colours, known only for the phone's own card (wallsite.js)
  for (const c of g.mine) {
    const k = g.colours?.get(c.id);
    const col = !k ? null : row.kind === "axis" ? { today: k.today?.[row.i], pred: k.prediction?.[row.i] } : k.feel ? { today: null, pred: k.feel } : null;
    own(S("g", { class: "h-mine" + (g.fresh.has(c.id) ? " is-new" : "") }, svg), X, y0, marksOf(c, row, g.F), n, { rT: 11, rP: 6.8, c: col });
  }

  // one target per step: reading what a step means
  if (g.onStep) for (let s = 1; s <= n; s++) {
    const hit = S("rect", { x: (s - 1) * band, y: 0, width: band, height: Ht, class: "h-hit", tabindex: -1 }, svg);
    let seen = false;      // a mouse click on a step already pointed at changes nothing
    hit.addEventListener("pointerenter", e => { if (e.pointerType === "mouse") { seen = true; g.onStep(row, s, false); } });
    hit.addEventListener("pointerleave", () => { seen = false; });
    hit.addEventListener("click", () => { if (!seen) g.onStep(row, s, true); });
  }
}

// the halftone of a card's "today" disc, defined once per page
function defs() {
  if (document.getElementById("h-ht")) return;
  const svg = S("svg", { width: 0, height: 0, style: "position:absolute", "aria-hidden": "true" }, document.body);
  const pat = S("pattern", { id: "h-ht", width: 5, height: 5, patternUnits: "userSpaceOnUse" }, S("defs", {}, svg));
  S("circle", { cx: 1.25, cy: 1.25, r: 1.15, class: "h-ht-dot" }, pat);
  S("circle", { cx: 3.75, cy: 3.75, r: 1.15, class: "h-ht-dot" }, pat);
}

// How many cards move which way, in the row's own end words when they are short enough to say
// ("toward agree"), otherwise as right and left: the tooltip of the shift. Where the content
// gives a sentence for each step (js/content.js does), pointing at a step, or tapping it, puts that
// step there instead: its number and counts, then the sentence it stands for.
const brief = s => s.length <= 14;
const toward = (row, k) => (brief(row.l) && brief(row.r) ? "toward " + row[k].toLowerCase() : k === "r" ? "right" : "left");
function rest(row, first) {
  const box = document.createDocumentFragment();
  // the counts of who moved which way are not printed under the chart since 8 Dec (Maks: too much detail);
  // the shift above the chart and the step read on hover stay
  // and no hint under the first chart since 10 Dec (Maks: remove "Point at a step, or tap it, ...")
  return box;
}
function read(row, s) {
  const box = document.createDocumentFragment();
  const counts = row.lanes.map(l => (l.name ? l.name + " " : "") + l.counts[s - 1]).join(" \u00b7 ") + (row.lanes.length === 1 ? (row.lanes[0].counts[s - 1] === 1 ? " card" : " cards") : "");
  box.append(H("span", "label", `Step ${s} of ${row.n} \u00b7 ${counts}`));
  if (row.kind === "axis" && row.steps?.[s - 1]) box.append(H("span", "", sentence((row.lead ?? LEAD) + row.steps[s - 1])));
  else if (s === 1 || s === row.n) box.append(H("span", "", sentence(s === 1 ? row.l : row.r)));
  return box;
}

// ---- the wall: every card, one row per question --------------------------------------------------
// cards: [{id, today[4], prediction[4], feel}], o.B: the content (default js/content.js),
// o.mine: a Set of card ids, the visitor's own: those found among the cards are drawn as "yours";
// o.fresh: a Set of card ids just added on this device (their dots pulse for a few seconds).
export const ownCards = (cards, ids) => (ids?.size ? cards.filter(c => ids.has(c.id)) : []);
export function distribution(cards, o = {}) {
  defs();
  const B = o.B || BOOTH;
  const sum = summarise(cards, B);
  const mine = ownCards(cards, o.mine), fresh = o.fresh || new Set();
  // o.links: [[id, id]], cards linked on connect/; only pairs whose two cards are both shown
  const byId = new Map(cards.map(c => [c.id, c]));
  const links = (o.links || []).filter(([a, b]) => byId.has(a) && byId.has(b));
  const box = H("div", "dist");
  const draws = [];
  let hinted = false;
  sum.rows.forEach(row => {
    const sec = H("section", "q" + (row.kind === "feel" ? " q--one" : ""));
    sec.append(H("div", "q__idx label", row.kind === "axis" ? String(row.i + 1).padStart(2, "0") : ""));
    const body = H("div", "q__body");
    const head = H("div", "q__head");
    head.append(H("h3", "q__text", row.q));
    if (row.mean) {
      const d = row.mean[1] - row.mean[0], m = row.moves;
      const meta = H("div", "q__meta label");
      meta.append("Shift ", H("b", "", signed(d)), " ", H("span", "q__arrow", Math.abs(d) < 0.05 ? "" : d > 0 ? "→" : "←"));
      meta.title = `${m.right} of ${m.both} move ${toward(row, "r")}, ${m.same} stay, ${m.left} move ${toward(row, "l")}`;
      head.append(meta);
    }
    const svg = S("svg", { class: "q__chart", "aria-hidden": "true" });
    // a step can be read only where the content has a sentence for it; the counts are on the chart already
    const speaks = row.kind === "axis" && !!row.steps?.length;
    const said = H("p", "q__read" + (speaks ? " q__read--steps" : ""));
    said.setAttribute("aria-live", "off");
    said.hidden = !speaks && !row.moves;
    body.append(head, H("div", "q__pole q__pole--l", row.l), svg, H("div", "q__pole q__pole--r", row.r), said);
    sec.append(body);
    box.append(sec);
    const first = speaks && !hinted;
    if (first) hinted = true;
    let shown = 0;
    const show = s => { shown = s; said.replaceChildren(s ? read(row, s) : rest(row, first)); };
    show(0);
    if (speaks) svg.addEventListener("pointerleave", e => { if (e.pointerType === "mouse") show(0); });
    // pointing shows a step; a tap shows it too, and a second tap on the same step puts it away
    const g = { most: sum.most, mine, fresh, F: B.feel, links, byId, colours: o.colours, onStep: speaks ? (r, s, tap) => show(tap && shown === s ? 0 : s) : null };
    draws.push(() => drawRow(svg, row, g));
  });
  let w = 0;
  new ResizeObserver(() => { if (box.clientWidth && box.clientWidth !== w) { w = box.clientWidth; draws.forEach(d => d()); } }).observe(box);
  box.setAttribute("role", "img");
  box.setAttribute("aria-label", describe(cards, B));
  return box;
}

// ---- one card, drawn as the paper card is ------------------------------------------------------------
// Five small dots per row and the card's own dots on them: big for today, small for the prediction.
// No line and no arrow. In ink.
// The two ends are printed once when every row shares them, otherwise under each row.
// o.small: a thumbnail (no text; every card's rows at the same heights); o.feel: the feeling row
// (default: when the card has one); o.moved: the card's holder moved dots after a conversation
// (rings), o.now: {today, prediction, feel}, where its dots are now (dotted lines);
// o.colours: {today[4], prediction[4], feel}, the sticker colours by name: the dots are drawn in them.
export function cardRows(card, o = {}) {
  defs();
  const B = o.B || BOOTH, F = B.feel, small = !!o.small;
  const box = H("div", "one" + (small ? " one--small" : ""));
  const rows = B.axes.map((a, i) => ({ kind: "axis", i, n: B.steps, q: a.q, l: a.l, r: a.r }));
  if (F && (o.feel ?? !!feelOf(card, F))) rows.push({ kind: "feel", n: F.stops, q: F.q, l: F.l, r: F.r });
  const axes = rows.filter(r => r.kind === "axis");
  const shared = axes.length > 1 && axes.every(r => r.l === axes[0].l && r.r === axes[0].r);
  const ends = (l, r) => { const p = H("div", "one__poles"); p.append(H("span", "", l), H("span", "", r)); return p; };

  if (!small) {
    // which dot is which, as the card's own legend has it
    const key = H("div", "one__key label");
    const mark = (r, cls, text) => {
      const it = H("span");
      const svg = S("svg", { viewBox: "0 0 24 24", width: 24, height: 24, "aria-hidden": "true" }, it);
      if (cls === "h-own-today") S("circle", { cx: 12, cy: 12, r, class: "h-own-bg" }, svg);
      S("circle", { cx: 12, cy: 12, r, class: cls }, svg);
      it.append(text);
      return it;
    };
    // a ready-made scenario has a prediction and no "today": its key names the one mark it has
    if (card.today?.some(v => ok(v, B.steps))) key.append(mark(10, "h-own-today", "Today"));
    key.append(mark(6.2, "h-key-dot", "Prediction"));
    box.append(key);
    if (shared) box.append(ends(axes[0].l, axes[0].r));
  }

  const draws = rows.map(row => {
    const sec = H("div", "one__row" + (row.kind === "feel" ? " one__row--feel" : ""));
    if (!small) {
      const q = H("div", "one__q");
      q.append(H("span", "label", row.kind === "axis" ? String(row.i + 1) : ""), H("span", "", row.q));
      sec.append(q);
    }
    const svg = S("svg", { class: "one__chart", "aria-hidden": "true" });
    sec.append(svg);
    if (!small && (!shared || row.kind === "feel")) sec.append(ends(row.l, row.r));
    box.append(sec);
    return () => {
      // the proportions of the paper card: a big sticker is about two thirds of the way from dot to dot
      const W = Math.max(60, Math.round(svg.clientWidth || 300));
      const pad = small ? W * 0.085 : 20, gap = (W - 2 * pad) / (row.n - 1);
      const rT = Math.min(small ? 13 : 18, gap * 0.34), rP = rT * 0.62;
      const Ht = Math.ceil(2 * rT + (small ? 2 : 6)), y = Ht / 2, X = s => pad + (s - 1) * gap;
      svg.setAttribute("height", Ht); svg.setAttribute("viewBox", `0 0 ${W} ${Ht}`);
      svg.replaceChildren();
      for (let s = 1; s <= row.n; s++) S("circle", { cx: X(s), cy: y, r: small ? 1 : 1.75, class: "h-dot" }, svg);
      const was = marksOf(card, row, F);
      const c = !o.colours ? null : row.kind === "axis" ? { today: o.colours.today?.[row.i], pred: o.colours.prediction?.[row.i] }
        : o.colours.feel ? { today: null, pred: o.colours.feel } : null;
      own(svg, X, y, was, row.n, { rT, rP, c });
      if (o.moved) movedMarks(svg, X, y, was, o.now ? marksOf(o.now, row, F) : null, row.n, { rT, rP });
    };
  });
  let w = 0;
  new ResizeObserver(() => { if (box.clientWidth && box.clientWidth !== w) { w = box.clientWidth; draws.forEach(d => d()); } }).observe(box);
  box.setAttribute("role", "img");
  box.setAttribute("aria-label", describe([card], B));
  return box;
}

// ---- the key: what each mark is ------------------------------------------------------------------------
export function keyline(o = {}) {
  defs();
  const k = H("div", "keyline label");
  const item = (draw, text, w = 30) => {
    const it = H("span", "keyline__item");
    const svg = S("svg", { viewBox: `0 0 ${w} 14`, width: w, height: 14, "aria-hidden": "true" }, it);
    draw(svg);
    it.append(text);
    k.append(it);
  };
  item(svg => stack(svg, "today", 1, 15, 13, -1, 30, 12), "Today \u00b7 " + side("today"));
  item(svg => stack(svg, "pred", 1, 15, 13, -1, 30, 12), "Prediction \u00b7 " + side("pred"));
  if (o.shift !== false) item(svg => { S("line", { x1: 1, x2: 20, y1: 7, y2: 7, class: "h-shift" }, svg); S("path", { d: "M17 1.5 L28 7 L17 12.5 Z", class: "h-shift-head" }, svg); }, "The room’s shift");
  // o.mine: the visitor's own card is among the cards shown
  if (o.mine) item(svg => own(svg, s => (s === 1 ? 8 : 30), 7, { today: 1, pred: 2 }, 2, { rT: 6.5, rP: 4.2 }), "Your card \u00b7 big today, small prediction", 36);
  k.append(H("span", "keyline__item", "One block, one card"));
  return k;
}
