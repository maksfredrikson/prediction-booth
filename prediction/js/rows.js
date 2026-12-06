// Cards drawn as on the projected wall (wall.html, ?look=poster): one full-width line per question,
// five points on it, the poles' words under its two ends. Each card adds a big dot below the line
// (today, the big sticker) and a small dot above it (where it is going, the small sticker), in the
// colour of its sticker when the card was scanned, in ink when it was answered on screen. The
// thick arrow on the line runs from the average today to the average prediction (the room's shift).
// The feeling is a fifth row with one small dot per card. The piling follows js/wall.js: each dot
// takes the free place nearest its point along a jittered spiral seeded by the card's id, so a
// card keeps its place as others arrive. Used by Explore (many cards), the card view, the end of
// the survey and the talk page (one card).
import { BOOTH as B } from "./content.js";

const NS = "http://www.w3.org/2000/svg";
const S = (tag, attrs = {}, parent) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.append(e);
  return e;
};
const H = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

// sticker colours as the reader names them (the same values as the wall)
export const STICKER = { red: "#e8483b", yellow: "#f4c22f", green: "#3cae5c", blue: "#3b80db", pink: "#f07db3", white: "#f3efe6" };
const tint = (c, kind, qi) => {
  const v = qi === undefined ? c.colours?.[kind] : c.colours?.[kind]?.[qi];
  return STICKER[String(v || "").replace("inside ", "")] || null;
};
const ok = (v, n) => Number.isInteger(v) && v >= 1 && v <= n;
const feelOf = c => (ok(c.feel, B.feel.stops) ? c.feel : null);

// the halftone fill for "today" in ink, defined once per page
let ht = false;
function halftone() {
  if (ht) return;
  ht = true;
  const svg = S("svg", { width: 0, height: 0, style: "position:absolute", "aria-hidden": "true" }, document.body);
  const pat = S("pattern", { id: "ht", width: 6, height: 6, patternUnits: "userSpaceOnUse" }, S("defs", {}, svg));
  S("circle", { cx: 1.5, cy: 1.5, r: 1.35, class: "ink" }, pat);
  S("circle", { cx: 4.5, cy: 4.5, r: 1.35, class: "ink" }, pat);
}

function rng(seed) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  return () => { h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; };
}
// dir: 1 grows down, -1 up, 0 all round; half: how far sideways; reach: how far from the line
function pile(list, at, r, dir, half, salt, reach, width) {
  const placed = [];
  for (const c of list) {
    const rand = rng(String(c.id) + salt);
    const turn = rand() * Math.PI * 2;
    let best = null;
    for (let k = 0; k < 900; k++) {
      const a = turn + k * 2.39996, d = r * 0.6 * Math.sqrt(k) * (0.85 + 0.3 * rand());
      const x = at.x + Math.cos(a) * d, y = at.y + dir * r * 0.3 + Math.sin(a) * d;
      if (Math.abs(x - at.x) > half - r * 0.5 || x < r || x > width - r) continue;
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
const pileR = (n, w, h, cap) => Math.min(cap, Math.sqrt(w * h * 0.6 / (Math.max(1, n) * Math.PI)));

const dot = (svg, x, y, r, colour, base) =>
  S("circle", colour ? { cx: x, cy: y, r, class: "sticker", style: "fill:" + colour } : { cx: x, cy: y, r, class: base }, svg);

// One row: the line, the five points, the piles and the shift arrow, drawn at the svg's own size
// in CSS pixels so dots stay round at any width.
function drawRow(svg, cards, qi, o) {
  const W = Math.max(200, Math.round(svg.clientWidth || svg.parentNode.clientWidth || 600));
  // a feeling row nobody answered stays low: the line, its points and a short note
  const Hh = qi === "feel" && !cards.some(feelOf) ? Math.min(48, o.height) : o.height;
  const AX = Hh / 2, n = qi === "feel" ? B.feel.stops : B.steps;
  svg.setAttribute("height", Hh);
  svg.setAttribute("viewBox", `0 0 ${W} ${Hh}`);
  svg.replaceChildren();
  const pad = Math.max(16, Math.min(40, W * 0.04)), col = (W - 2 * pad) / (n - 1);
  const X = s => pad + (s - 1) * col;
  S("line", { x1: X(1), x2: X(n), y1: AX, y2: AX, class: "axis" }, svg);
  const shiftG = S("g", {}, svg);
  for (let s = 1; s <= n; s++) S("circle", { cx: X(s), cy: AX, r: o.one ? 4 : 5, class: "step" }, svg);

  if (qi === "feel") {
    const by = Array.from({ length: n }, () => []);
    cards.forEach(c => { const f = feelOf(c); if (f) by[f - 1].push(c); });
    const most = Math.max(1, ...by.map(l => l.length));
    const r = o.one ? o.small : Math.min(o.small, pileR(most, col * 0.9, Hh - 4, o.small));
    by.forEach((l, s) => pile(l, { x: X(s + 1), y: AX }, r, 0, col * 0.45, "feel", AX - 2, W)
      .forEach(({ c, x, y }) => dot(svg, x, y, r, tint(c, "feel"), "pred")));
    if (!by.some(l => l.length) && o.feelNote) S("text", { x: W / 2, y: AX - 10, class: "none" }, svg).textContent = o.feelNote;
    return;
  }

  const up = Array.from({ length: n }, () => []), down = Array.from({ length: n }, () => []);
  for (const c of cards) {
    if (ok(c.today?.[qi], n)) up[c.today[qi] - 1].push(c);
    if (ok(c.prediction?.[qi], n)) down[c.prediction[qi] - 1].push(c);
  }
  const most = Math.max(1, ...up.map(l => l.length), ...down.map(l => l.length));
  const rT = o.one ? o.big : Math.min(o.big, pileR(most, col * 0.9, AX - 2, o.big)), rP = rT * 8 / 13;

  // the shift, behind the dots: average today to average prediction, on the same cards
  const both = cards.filter(c => ok(c.today?.[qi], n) && ok(c.prediction?.[qi], n));
  if (both.length && !o.one) {   // one card: its two dots say it, as on the paper
    const x1 = X(both.reduce((a, c) => a + c.today[qi], 0) / both.length);
    const x2 = X(both.reduce((a, c) => a + c.prediction[qi], 0) / both.length);
    const d = Math.sign(x2 - x1), w = o.one ? 4 : 6, head = o.one ? 9 : 12;
    if (Math.abs(x2 - x1) > head * 2) {
      S("path", { d: `M${x1} ${AX} H${x2 - d * head}`, class: "arrow", style: `stroke-width:${w}` }, shiftG);
      S("path", { d: `M${x2 - d * head * 1.6} ${AX - head} L${x2 + d * 2} ${AX} L${x2 - d * head * 1.6} ${AX + head} Z`, class: "arrowhead" }, shiftG);
    }
  }
  const go = (lists, dir, r, kind, base) => lists.forEach((l, s) =>
    pile(l, { x: X(s + 1), y: AX }, r, dir, col * 0.45, kind, AX - 2, W)
      .forEach(({ c, x, y }) => dot(svg, x, y, r, tint(c, kind, qi), base)));
  go(up, 1, rT, "today", "today");
  go(down, -1, rP, "prediction", "pred");
}

// cards: [{id, today[4], prediction[4], feel, colours?}]
// o.one: a single card (fixed dot sizes, lower rows); o.labels: question and poles (default true);
// o.feel: draw the feeling row (default true); o.feelNote: text when no card has a feeling
export function rows(cards, o = {}) {
  halftone();
  const opt = { labels: true, feel: true, ...o };
  opt.height = opt.height || (opt.one ? 64 : 150);
  opt.big = opt.big || (opt.one ? 13 : 22);
  opt.small = opt.small || (opt.one ? 9 : 14);
  const box = H("div", "rows" + (opt.one ? " rows--one" : "") + (opt.labels ? "" : " rows--bare"));
  const list = cards.map((c, i) => ({ ...c, id: c.id || "card-" + i }));
  const make = (qi, n, q, l, r) => {
    const row = H("section", "row");
    if (opt.labels) {
      const h = H("h3", "row__q");
      if (n) h.append(H("b", "", n));
      h.append(q);
      row.append(h);
    }
    const svg = S("svg", { class: "row__chart", "aria-hidden": "true", height: opt.height }, row);
    if (opt.labels) {
      const p = H("div", "row__poles");
      p.append(H("span", "", l), H("span", "", r));
      row.append(p);
    }
    box.append(row);
    return () => drawRow(svg, list, qi, opt);
  };
  const draws = B.axes.map((a, i) => make(i, String(i + 1), a.q, a.l, a.r));
  if (opt.feel) draws.push(make("feel", "", B.feel.q, B.feel.l, B.feel.r));
  const redraw = () => draws.forEach(d => d());
  // draw once the box is in the page, and again when its width changes
  let w = 0;
  new ResizeObserver(() => { if (box.clientWidth && box.clientWidth !== w) { w = box.clientWidth; redraw(); } }).observe(box);
  box.setAttribute("role", "img");
  box.setAttribute("aria-label", describe(list));
  return box;
}

// a plain sentence for screen readers: per question, how many moved right, stayed, moved left
function describe(cards) {
  if (cards.length === 1) {
    const c = cards[0];
    return B.axes.map((a, i) => `Question ${i + 1}: today step ${c.today?.[i] ?? "none"}, going to step ${c.prediction?.[i] ?? "none"} of 5.`).join(" ")
      + (feelOf(c) ? ` Feeling: step ${c.feel} of 5, from ${B.feel.l} to ${B.feel.r}.` : "");
  }
  return cards.length + " cards. " + B.axes.map((a, i) => {
    const both = cards.filter(c => ok(c.today?.[i], 5) && ok(c.prediction?.[i], 5));
    const r = both.filter(c => c.prediction[i] > c.today[i]).length, l = both.filter(c => c.prediction[i] < c.today[i]).length;
    return `Question ${i + 1}: ${r} move toward ${a.r}, ${both.length - r - l} stay, ${l} move toward ${a.l}.`;
  }).join(" ");
}

// the key, as on the wall: the two dots, the sticker colours, the shift
export function key(o = {}) {
  halftone();
  const k = H("div", "dotkey");
  const item = (draw, text) => {
    const row = H("span", "dotkey__item");
    const svg = S("svg", { viewBox: "0 0 40 40", "aria-hidden": "true" }, row);
    draw(svg);
    row.append(text);
    k.append(row);
  };
  item(svg => S("circle", { cx: 20, cy: 20, r: 15, class: "today" }, svg), "today · big sticker, below the line");
  item(svg => S("circle", { cx: 20, cy: 20, r: 9, class: "pred" }, svg), "where it is going · small sticker, above the line");
  if (o.colours !== false) {
    const row = H("span", "dotkey__item");
    const sw = H("span", "dotkey__colours");
    ["red", "yellow", "green", "blue"].forEach(c => { const i = H("i"); i.style.background = STICKER[c]; sw.append(i); });
    row.append(sw, "each scanned dot in its sticker's colour");
    k.append(row);
  }
  if (o.shift !== false) item(svg => { S("path", { d: "M4 20 H28", class: "arrow", style: "stroke-width:6" }, svg); S("path", { d: "M24 12 L36 20 L24 28 Z", class: "arrowhead" }, svg); }, "the room's shift");
  return k;
}
