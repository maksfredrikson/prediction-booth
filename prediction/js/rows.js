// The website's rows of cards: one full-width line per question, the poles' words under its two
// ends, as on the projected wall (wall.html, ?look=poster). The drawing itself is the wall's own
// (js/piles.js); this file lays it out for a web page, in CSS pixels, and redraws when the width
// changes. Used by the wall page and the project page (many cards), the card view, the end of the
// survey and the talk page (one card).
import { BOOTH as B } from "./content.js";
import { S, STICKER, FEEL, feelOf, halftone, pileR, most, question, feeling } from "./piles.js";
export { STICKER };

const H = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const ok = (v, n) => Number.isInteger(v) && v >= 1 && v <= n;

// One row, drawn at the svg's own size in CSS pixels so dots stay round at any width. The drawing
// itself is the wall's (js/piles.js); this only sets the sizes for a page.
function drawRow(svg, cards, qi, o) {
  const W = Math.max(200, Math.round(svg.clientWidth || svg.parentNode.clientWidth || 600));
  // a feeling row nobody answered stays low: the line, its points and a short note
  const Hh = qi === "feel" && !cards.some(feelOf) ? Math.min(48, o.height) : o.height;
  const y = Hh / 2, n = qi === "feel" ? FEEL.stops : B.steps;
  svg.setAttribute("height", Hh);
  svg.setAttribute("viewBox", `0 0 ${W} ${Hh}`);
  const pad = Math.max(16, Math.min(40, W * 0.04)), col = (W - 2 * pad) / (n - 1);
  const g = { X: s => pad + (s - 1) * col, y, stepR: o.one ? 4 : 5, half: col * 0.45, reach: y - 2, lo: 0, hi: W,
    moved: o.moved, nowOf: o.nowOf, fresh: o.fresh };
  if (qi === "feel") {
    const by = Array(n).fill(0);
    cards.forEach(c => { const f = feelOf(c); if (f) by[f - 1]++; });
    g.rF = o.one ? o.small : Math.min(o.small, pileR(Math.max(1, ...by), col * 0.9, Hh - 4, o.small));
    feeling(svg, cards, g);
    if (!by.some(Boolean) && o.feelNote) {
      const t = document.createElementNS("http://www.w3.org/2000/svg", "text");
      t.setAttribute("x", W / 2); t.setAttribute("y", y - 10); t.setAttribute("class", "none");
      t.textContent = o.feelNote;
      svg.append(t);
    }
    return;
  }
  g.r = o.one ? o.big : Math.min(o.big, pileR(o.most, col * 0.9, y - 2, o.big));
  g.rP = g.r * 8 / 13;
  // one card: its two dots say it, as on the paper; many: the room's shift, at the site's size
  g.arrow = o.one ? false : 0.5;
  g.arrowW = 6;
  question(svg, cards, qi, g);
}

// cards: [{id, today[4], prediction[4], feel, colours?}]
// o.one: a single card (fixed dot sizes, lower rows); o.labels: question and poles (default true);
// o.feel: draw the feeling row (default true); o.feelNote: text when no card has a feeling;
// o.moved, o.nowOf, o.fresh: after the talk, rings and new places (see piles.js)
export function rows(cards, o = {}) {
  halftone();
  const opt = { labels: true, feel: true, ...o };
  opt.height = opt.height || (opt.one ? 64 : 150);
  opt.big = opt.big || (opt.one ? 13 : 22);
  opt.small = opt.small || (opt.one ? 9 : 14);
  const box = H("div", "rows" + (opt.one ? " rows--one" : "") + (opt.labels ? "" : " rows--bare"));
  const list = cards.map((c, i) => ({ ...c, id: c.id || "card-" + i }));
  opt.most = most(list);
  const make = (qi, n, q, l, r) => {
    const row = H("section", "row");
    if (opt.labels) {
      const h = H("h3", "row__q");
      if (n) h.append(H("b", "", n));
      h.append(q);
      row.append(h);
    }
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "row__chart"); svg.setAttribute("aria-hidden", "true"); svg.setAttribute("height", opt.height);
    row.append(svg);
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
  if (o.online) item(svg => S("circle", { cx: 20, cy: 20, r: 9, class: "pred" }, svg), "in ink · answered online");
  if (o.moved) item(svg => { S("circle", { cx: 20, cy: 20, r: 8, class: "pred" }, svg); S("circle", { cx: 20, cy: 20, r: 14, class: "moved" }, svg); }, "ringed · moved after a conversation");
  if (o.shift !== false) item(svg => { S("path", { d: "M4 20 H28", class: "arrow", style: "stroke-width:6" }, svg); S("path", { d: "M24 12 L36 20 L24 28 Z", class: "arrowhead" }, svg); }, "the room's shift");
  return k;
}
