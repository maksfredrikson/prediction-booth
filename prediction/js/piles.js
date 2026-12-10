// The one drawing of the cards, shared by the projected wall (js/wall.js) and the website
// (js/rows.js: the wall page, the project page, the card view, the end of the survey, the talk page).
// One line per question with its five points. Each card adds a big sticker below the line (today)
// and a small one above it (where it is going), coloured by how the card feels about it (worried to
// hopeful), in ink when it gave no feeling. Never in the sticker's own colour: since 7 Dec the colours
// are private, the key to the card (Maks: "We show where your stickers went, never which colours you
// picked. The colours are your key."). Dots pile round their point like stickers on a poster:
// each takes the free place nearest the point along a jittered spiral seeded by the card's id, so a
// card keeps its place as others arrive. A thick arrow behind the dots runs from the room's average
// today to its average prediction. After a conversation (the talk page), a card's moved dots get a
// ring, and a dotted line runs to where the card has them now. Two cards linked on connect/ (8 Dec:
// their holders met and scanned each other's card) get a thin, faint line between their small dots,
// behind every dot, so the piles stay readable.
import { BOOTH as B } from "./content.js";

const NS = "http://www.w3.org/2000/svg";
export const S = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.append(e);
  return e;
};

const ok = (v, n) => Number.isInteger(v) && v >= 1 && v <= n;
export const FEEL = B.feel || { q: "How do you feel about it?", stops: 5, l: "worried", r: "hopeful" };
export const feelOf = c => { const v = Number(c.feel ?? c.feeling); return ok(v, FEEL.stops) ? v : null; };

// The dot colour is the card's feeling, from worried (1, orange) through undecided (3, stone) to
// hopeful (5, blue): a diverging scale that also reads for red-green colour blindness.
export const FEELCOL = ["#e4572e", "#f0a35e", "#bdb5a6", "#7fa8e0", "#3b7ddb"];
export const tint = c => FEELCOL[(feelOf(c) || 0) - 1] || null;

// the halftone fill for "today" in ink, defined once per page
export function halftone(cell = 6) {
  if (document.getElementById("ht")) return;
  const svg = S("svg", { width: 0, height: 0, style: "position:absolute", "aria-hidden": "true" }, document.body);
  const pat = S("pattern", { id: "ht", width: cell, height: cell, patternUnits: "userSpaceOnUse" }, S("defs", {}, svg));
  S("circle", { cx: cell / 4, cy: cell / 4, r: cell * 0.23, class: "pred" }, pat);
  S("circle", { cx: cell * 3 / 4, cy: cell * 3 / 4, r: cell * 0.23, class: "pred" }, pat);
}

export function rng(seed) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  return () => { h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; };
}
// list: cards; at: {x, y} the point; r: dot radius; dir: 1 grows down, -1 up, 0 all round;
// half: how far sideways; reach: how far from the line; lo/hi: the drawing's left and right edge.
// Returns [{c, x, y}].
export function pile(list, at, r, dir, half, salt, reach = Infinity, lo = -Infinity, hi = Infinity) {
  const placed = [];
  for (const c of list) {
    const rand = rng(String(c.id) + salt);
    const turn = rand() * Math.PI * 2;
    let best = null;
    for (let k = 0; k < 900; k++) {
      const a = turn + k * 2.39996, d = r * 0.6 * Math.sqrt(k) * (0.85 + 0.3 * rand());
      const x = at.x + Math.cos(a) * d, y = at.y + dir * r * 0.3 + Math.sin(a) * d;
      if (Math.abs(x - at.x) > half - r * 0.5 || x < lo + r || x > hi - r) continue;
      if (dir < 0 && y > at.y + r * 0.35) continue;
      if (dir > 0 && y < at.y - r * 0.35) continue;
      if (Math.abs(y - at.y) > reach - r) continue;
      best = { c, x, y };
      if (placed.every(q => (q.x - x) ** 2 + (q.y - y) ** 2 >= (1.68 * r) ** 2)) break;
    }
    if (best) placed.push(best);
  }
  return placed;
}
// the largest radius that lets the biggest pile (n dots) fill at most about 60% of a w by h box
export const pileR = (n, w, h, cap) => Math.min(cap, Math.sqrt(w * h * 0.6 / (Math.max(1, n) * Math.PI)));
// the biggest pile on any question, today or prediction, so every row uses one dot size
export function most(cards) {
  let m = 1;
  B.axes.forEach((_, qi) => ["today", "prediction"].forEach(f => {
    const n = Array(B.steps).fill(0);
    cards.forEach(c => { const v = c[f]?.[qi]; if (ok(v, B.steps)) n[v - 1]++; });
    m = Math.max(m, ...n);
  }));
  return m;
}

const cls = (base, colour, isNew) => (colour ? "sticker" : base) + (isNew ? " is-new" : "");
const dot = (svg, x, y, r, colour, base, isNew) =>
  S("circle", colour ? { cx: x, cy: y, r, class: cls(base, colour, isNew), style: "fill:" + colour } : { cx: x, cy: y, r, class: cls(base, null, isNew) }, svg);
const ring = (svg, x, y, r) => S("circle", { cx: x, cy: y, r: r + Math.max(3, r * 0.4), class: "moved" }, svg);
// the dot's new place after the talk: same height, at the new step, joined to the booth dot by a line
function nowMark(svg, was, x) {
  const d = Math.sign(x - was.x), gap = was.r + Math.max(3, was.r * 0.4);
  S("line", { x1: was.x + d * gap, y1: was.y, x2: x - d * gap, y2: was.y, class: "nowline" }, svg);
  dot(svg, x, was.y, was.r, was.colour, was.base, false);
  ring(svg, x, was.y, was.r);
}

// The geometry of one row, set by the page that draws it:
//   X(s) the x of step s; y the line's height; n steps; stepR the points' radius;
//   r the big (today) radius, rP the small one; half how far a pile reaches sideways;
//   reach how far from the line; lo/hi the drawing's edges;
//   arrow: false, or a scale for the arrow (1 = the wall's size in its 200-unit rows) and
//   optionally its stroke width; colours: false draws every dot in ink;
//   fresh, moved: Sets of card ids (pulse; ring); nowOf: Map card id -> {today, prediction, feel};
//   links: [[card id, card id]] (a faint line between the two cards' small dots);
//   place: optional (list, step, dir, r, kind) -> [{c, x, y, r}] to stack instead of pile (?dots=stack).
function base(svg, g, n) {
  svg.replaceChildren();
  S("line", { x1: g.X(1), x2: g.X(n), y1: g.y, y2: g.y, class: "axis" }, svg);
  const shift = S("g", { class: "shiftmark" }, svg);   // behind the points and the stickers
  for (let s = 1; s <= n; s++) S("circle", { cx: g.X(s), cy: g.y, r: g.stepR, class: "step" }, svg);
  return shift;
}

export function question(svg, cards, qi, g) {
  const n = B.steps, fresh = g.fresh || new Set(), moved = g.moved || new Set(), nowOf = g.nowOf || new Map();
  const shift = base(svg, g, n);
  const lk = S("g", { class: "links" }, svg);          // behind the stickers
  const pos = new Map();
  const up = Array.from({ length: n }, () => []), down = Array.from({ length: n }, () => []);
  for (const c of cards) {
    if (ok(c.today?.[qi], n)) up[c.today[qi] - 1].push(c);
    if (ok(c.prediction?.[qi], n)) down[c.prediction[qi] - 1].push(c);
  }
  const at = new Map();
  // small stickers (where it is going) above the line, big ones (today) below it
  const go = (lists, dir, r, kind, baseCls) => lists.forEach((l, s) => {
    const spots = g.place ? g.place(l, s + 1, dir, r, kind)
      : pile(l, { x: g.X(s + 1), y: g.y }, r, dir, g.half, kind, g.reach, g.lo, g.hi).map(p => ({ ...p, r }));
    spots.forEach(({ c, x, y, r: rr }) => {
      const colour = g.colours === false ? null : tint(c, kind, qi);
      dot(svg, x, y, rr, colour, baseCls, fresh.has(c.id));
      if (kind === "prediction") pos.set(c.id, { x, y });
      if (moved.has(c.id)) { ring(svg, x, y, rr); at.set(c.id + kind, { x, y, r: rr, colour, base: baseCls }); }
    });
  });
  go(up, 1, g.r, "today", "today");
  go(down, -1, g.rP, "prediction", "pred");
  links(lk, g.links, pos);
  for (const c of cards) for (const kind of ["today", "prediction"]) {
    const was = at.get(c.id + kind), v = nowOf.get(c.id)?.[kind]?.[qi];
    if (was && ok(v, n) && v !== c[kind][qi]) nowMark(svg, was, g.X(v));
  }

  // the room's shift: average today to average prediction, read on the same cards
  const both = cards.filter(c => ok(c.today?.[qi], n) && ok(c.prediction?.[qi], n));
  if (both.length && g.arrow) {
    const k = g.arrow, x1 = g.X(both.reduce((a, c) => a + c.today[qi], 0) / both.length);
    const x2 = g.X(both.reduce((a, c) => a + c.prediction[qi], 0) / both.length), d = Math.sign(x2 - x1);
    if (Math.abs(x2 - x1) > 30 * k) {
      S("path", { d: `M${x1} ${g.y} H${x2 - d * 20 * k}`, class: "arrow", ...(g.arrowW ? { style: `stroke-width:${g.arrowW}` } : {}) }, shift);
      S("path", { d: `M${x2 - d * 34 * k} ${g.y - 22 * k} L${x2 + d * 8 * k} ${g.y} L${x2 - d * 34 * k} ${g.y + 22 * k} Z`, class: "arrowhead" }, shift);
    } else S("circle", { cx: (x1 + x2) / 2, cy: g.y, r: 14 * k, class: "pred" }, shift);
  }
  const right = both.filter(c => c.prediction[qi] > c.today[qi]).length, left = both.filter(c => c.prediction[qi] < c.today[qi]).length;
  return { right, same: both.length - right - left, left, both: both.length };
}

// the feeling: the same line and points, one sticker per card (any size, Maks 10 Dec) piled all round its point
export function feeling(svg, cards, g) {
  const n = FEEL.stops, fresh = g.fresh || new Set(), moved = g.moved || new Set(), nowOf = g.nowOf || new Map();
  base(svg, g, n);
  const lk = S("g", { class: "links" }, svg);
  const pos = new Map();
  const by = Array.from({ length: n }, () => []);
  cards.forEach(c => { const f = feelOf(c); if (f) by[f - 1].push(c); });
  by.forEach((l, s) => {
    const spots = g.place ? g.place(l, s + 1, 0, g.rF, "feel")
      : pile(l, { x: g.X(s + 1), y: g.y }, g.rF, 0, g.half, "feel", g.reach, g.lo, g.hi).map(p => ({ ...p, r: g.rF }));
    spots.forEach(({ c, x, y, r }) => {
      const colour = g.colours === false ? null : tint(c, "feel");
      if (g.mark) g.mark(svg, { cx: x, cy: y, rad: r }, c, colour, fresh.has(c.id));
      else dot(svg, x, y, r, colour, "pred", fresh.has(c.id));
      pos.set(c.id, { x, y });
      if (moved.has(c.id)) {
        ring(svg, x, y, r);
        const v = nowOf.get(c.id)?.feel;
        if (ok(v, n) && v !== feelOf(c)) nowMark(svg, { x, y, r, colour, base: "pred" }, g.X(v));
      }
    });
  });
  links(lk, g.links, pos);
  return by;
}
function links(lk, list, pos) {
  for (const [a, b] of list || []) {
    const p = pos.get(a), q = pos.get(b);
    if (p && q) S("line", { x1: p.x, y1: p.y, x2: q.x, y2: q.y, class: "linkline" }, lk);
  }
}
