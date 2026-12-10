// The projected wall: every scanned card as dots, read live from the card reader on the same
// MacBook (http://127.0.0.1:4420/scans.json, see s3/prototypes/card-reader). Offline, no libraries.
// Per question: a mirrored unit chart on the five steps. Big halftone dots stacked up = today,
// small solid dots stacked down = where it is going, one dot per card. The arrow on the axis runs
// from the room's average today to its average prediction (an arrow chart, after Datylon's
// "A deep dive into... dot plots"). If the reader has never answered, the wall shows the class
// pilot cards (cards/rotterdam.json, the same file the website shows), labelled as a sample.
// The drawing is shared with the website (js/piles.js); this file lays it out for one projected
// screen and keeps it live. On talking.systems the same page opens as the website's wall
// (wallsite.js); wall.html decides which.
import { BOOTH as B } from "./content.js";
import { S, tint as tintOf, FEEL, feelOf, halftone, pile, pileR, question, feeling, rng } from "./piles.js";
import { API } from "../talk/config.js";
import { loadPlaces } from "./places.js";

const P = new URLSearchParams(location.search);
const SRC = P.get("src") || "http://127.0.0.1:4420/scans.json";
const PILOT = "cards/rotterdam.json";
const DEMO = P.has("demo");
// ?layout=rows: the four questions as full-width rows, read like the card (pole, five steps, pole)
// ?look=poster: the minimal version. Rows like the card, no counts, no key beyond two dots,
// thin lines, bigger piles; the only sentence is the wish headline.
const POSTER = P.get("look") === "poster";
const ROWS = P.get("layout") === "rows" || POSTER;
if (ROWS) document.body.classList.add("rows");
if (POSTER) document.body.classList.add("poster");
// poster, 6 Dec (Maks): no questions or pole words, only the lines and the dots. ?labels=1 brings them back
if (POSTER && P.get("labels") !== "1") document.body.classList.add("bare");
// ?mark=wish (preview, not decided): each feeling dot drawn by its yes/partly/no answer:
// filled = yes, half = partly, ring = no, faint = not asked
const MARK = P.get("mark") === "wish";
const EVERY = Math.max(1, Number(P.get("every")) || 2) * 1000;
// The live feed of the website (netlify/functions/talk.mjs, since 7 Dec): every card scanned at the
// booth and every answer given online, one dataset for the booth and the site. The wall reads
// <talk>/talk/summary and <talk>/talk/cards every 10 s: the conversation counter, the moved cards,
// the online answers, and the booth's cards when the card reader on this MacBook is not running.
// Default https://talking.systems (or the page's own address on Netlify); ?talk=<base url> for
// another, ?talk=0 for none (the wall then reads only the card reader). ?demo reads none unless ?talk is given.
const TALK0 = P.get("talk");
const TALK = TALK0 === "0" || (DEMO && !TALK0) ? "" : (TALK0 || (API ? location.origin : "https://talking.systems")).replace(/\/$/, "");
let moved = new Set();   // card ids whose visitor moved dots after a conversation
let nowOf = new Map();   // card id -> { today[4], prediction[4], feel }: the dots as the card is now, after the talk
let links = [];          // [[card id, card id]]: cards linked on connect/ (8 Dec), from <talk>/talk/cards
// ?place=<key> (8 Dec): one place of cards/places.json, only its cards, its heading and date from the
// file, no choice of places. ?place=<heading> (the older form, e.g. "ThingsCon, Amsterdam") only renames
// the heading. Without either: the default place of the file (ThingsCon), as before.
const PLACE0 = P.get("place") || "";
const PKEY = /^[a-z0-9-]{1,32}$/.test(PLACE0) ? PLACE0 : null;
let PLACE = (!PKEY && PLACE0) || "ThingsCon, Amsterdam";
let DATE = P.get("date") || "11 Dec 2026";
if (P.get("theme") === "light") document.documentElement.dataset.theme = "light";

const $ = id => document.getElementById(id);
// Each dot in its card's feeling colour, worried to hopeful (piles.js FEELCOL), never in its sticker's
// own colour: those are private since 7 Dec, the key to the card. ?colours=0 draws every dot in ink.
const COLOURED = P.get("colours") !== "0";
const tint = (c, kind, qi) => (COLOURED ? tintOf(c, kind, qi) : null);
const dotClass = (base, colour, isNew) => (colour ? "sticker" : base) + (isNew ? " is-new" : "");
const dotStyle = colour => colour ? { style: `fill:${colour}` } : {};
const time = d => d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

halftone(7);

$("line").textContent = B.line;
// The card's fifth row since 6 Dec (s3/prototypes/thingscon-card/axes5.js `feel`), replacing the years.
// The site's content.js does not carry it yet, so the wall keeps a copy until it does.
// Only the two ends have words; stops 2-4 are unlabelled.
const FEELN = FEEL.stops || 5;
$("feel-h").textContent = FEEL.q;
if (!COLOURED) $("keyColours").hidden = true;

// ---- layout of one stack of dots ---------------------------------------------------------
// n dots in a box W wide and H high: how many side by side (k) and how far apart (p), so the
// dots are as big as possible. Few cards make one tall column; many cards wrap into blocks.
function fit(n, W, H, cap) {
  let best = { k: 1, p: Math.min(cap, W, H) };
  if (n < 1) return best;
  best.p = 0;
  for (let k = 1; k <= Math.max(1, Math.floor(W / 4)); k++) {
    const p = Math.min(cap, W / k, H / Math.ceil(n / k));
    if (p > best.p + 0.01) best = { k, p };
  }
  return best;
}
// position of the i-th dot of a stack: rows from the base outward, k per row, centred on cx
const spot = (i, k, p, cx) => ({ x: cx + ((i % k) - (k - 1) / 2) * p, r: Math.floor(i / k) });

// ---- piles: dots stuck around the step like stickers (default; ?dots=stack for neat stacks) ----
// Each dot goes to the free place nearest the step's point, searched along a jittered spiral, so a
// pile grows from the printed dot outward and stickers may overlap a little, as on a real poster.
// The jitter comes from the card's id, so a card keeps its place as new cards arrive.
const PILES = P.get("dots") !== "stack";

// ---- one question ----------------------------------------------------------------------
// the chart takes the shape of its place on the wall: in columns the width is fixed at 500 units
// and the height follows; in rows the height is fixed at 200 units and the width follows
const GAP = 24;
let QW = 500, QH = 640, AXIS = 320, HALF = AXIS - GAP - 2, COL = QW / B.steps;
function measure() {
  // the flattest chart sets the shape, so every row's line spans the same width and lines up
  const boxes = [...Q.map(q => q.svg), FEELROW].filter(Boolean).map(svg => svg.getBoundingClientRect()).filter(b => b.width > 10 && b.height > 10);
  const r = ROWS ? boxes.sort((a, b) => b.width / b.height - a.width / a.height)[0] : boxes[0];
  if (r && r.width > 10 && r.height > 10) {
    if (ROWS) { QH = 200; QW = Math.round(QH * r.width / r.height); }
    else { QW = 500; QH = Math.round(QW * r.height / r.width); }
  }
  AXIS = QH / 2; HALF = AXIS - GAP - 2;
  // poster: the five points run edge to edge, so the poles' words sit right under the line's ends
  PADX = POSTER ? QH * 0.14 : 0;
  COL = POSTER ? (QW - 2 * PADX) / (B.steps - 1) : QW / B.steps;
  [...Q.map(q => q.svg), FEELROW].filter(Boolean).forEach(svg => svg.setAttribute("viewBox", `0 0 ${QW} ${QH}`));
}
let PADX = 0;
const CX = s => POSTER ? PADX + (s - 1) * COL : COL * (s - 0.5);

// the geometry of a row for the shared drawing (piles.js)
const geom = (r, extra = {}) => ({
  X: CX, y: AXIS, stepR: POSTER ? QH * 0.05 : 7, half: POSTER ? COL * 0.45 : COL * 0.6, reach: POSTER ? AXIS - 2 : Infinity,
  lo: POSTER ? 0 : -Infinity, hi: POSTER ? QW : Infinity, colours: COLOURED, moved, nowOf, links, ...extra
});

function questionChart(svg, cards, qi, fitQ, fresh) {
  const { k, p } = fitQ;
  // ?dots=stack: neat stacks from the line outward instead of piles
  const place = PILES ? null : (list, s, dir, r, kind) => list.map((c, i) => {
    const sp = spot(i, k, p, CX(s)), big = kind === "today";
    return { c, x: sp.x, y: AXIS + dir * (GAP + (sp.r + 0.5) * p), r: big ? p * 0.46 : p * 0.46 * 8 / 13 };
  });
  const m = question(svg, cards, qi, geom(fitQ.r, { r: fitQ.r, rP: fitQ.r * 8 / 13, arrow: 1, fresh, place }));
  if (!m.both) S("text", { x: QW / 2, y: AXIS - 30, class: "none" }, svg).textContent = "no cards yet";
  return m;
}

function buildQuestions() {
  const box = $("qs");
  box.replaceChildren();
  return B.axes.map((a, i) => {
    const q = document.createElement("section");
    q.className = "q";
    q.innerHTML = `<div class="q__head"><h2 class="q__text"><b>${i + 1}</b></h2><div class="shift"></div></div>`;
    q.querySelector(".q__text").append(a.q);
    const svg = S("svg", { class: "q__chart", viewBox: `0 0 ${QW} ${QH}`, preserveAspectRatio: "xMidYMid meet", "aria-hidden": "true" }, q);
    const poles = document.createElement("div");
    poles.className = "poles";
    poles.innerHTML = "<span></span><span></span>";
    poles.children[0].textContent = POSTER ? a.l : "← " + a.l;
    poles.children[1].textContent = POSTER ? a.r : a.r + " →";
    q.append(poles);
    box.append(q);
    return { svg, shift: q.querySelector(".shift") };
  });
}
const Q = buildQuestions();
// in rows the feeling is a fifth row, under the four questions, as on the card
const FEELROW = ROWS ? (() => {
  const q = document.createElement("section");
  q.className = "q q--feel";
  q.innerHTML = `<div class="q__head"><h2 class="q__text"></h2></div>`;
  q.querySelector(".q__text").textContent = FEEL.q;
  const svg = S("svg", { class: "q__chart", viewBox: `0 0 ${QW} ${QH}`, preserveAspectRatio: "xMidYMid meet", "aria-hidden": "true" }, q);
  const poles = document.createElement("div");
  poles.className = "poles";
  poles.innerHTML = "<span></span><span></span>";
  poles.children[0].textContent = POSTER ? FEEL.l : "← " + FEEL.l;
  poles.children[1].textContent = POSTER ? FEEL.r : FEEL.r + " →";
  q.append(poles);
  $("qs").append(q);
  $("feelBox").hidden = true;
  return svg;
})() : null;

// ---- feeling and wish: one row of stacks each ----------------------------------------------
// one stack per option, growing up from a line; o = { W, H, cap, kind, mark, note }
function stacks(svg, labels, counts, fresh, o = {}) {
  const W = o.W || 1000, H = o.H || 150, cap = o.cap || 26;
  svg.replaceChildren();
  const n = labels.length, col = W / n, base = labels.some(Boolean) ? H - 38 : H - 16;
  const max = Math.max(1, ...counts.map(l => l.length));
  const { k, p } = fit(max, col - 16, base - 6, cap);
  labels.forEach((lab, s) => {
    const cx = col * (s + 0.5);
    if (lab) S("text", { x: cx, y: H - 4, class: "num" }, svg).textContent = lab;
    S("line", { x1: cx - col / 2 + 8, x2: cx + col / 2 - 8, y1: base + 6, y2: base + 6, class: "axis" }, svg);
    if (PILES) {
      const rr = pileR(max, col - 8, base - 4, cap * 0.46);
      pile(counts[s], { x: cx, y: base + 6 }, rr, -1, col / 2, o.kind || "w").forEach(({ c, x, y }) => {
        const colour = o.kind ? tint(c, o.kind) : null;
        if (o.mark) markDot(svg, { cx: x, cy: y, rad: rr }, c.wish, colour, fresh.has(c.id));
        else S("circle", { cx: x, cy: y, r: rr, class: dotClass("pred", colour, fresh.has(c.id)), ...dotStyle(colour) }, svg);
      });
      S("circle", { cx, cy: base + 6, r: 6, class: "step" }, svg);
      return;
    }
    counts[s].forEach((c, i) => {
      const { x, r } = spot(i, k, p, cx);
      const colour = o.kind ? tint(c, o.kind) : null;
      const at = { cx: x, cy: base - (r + 0.5) * p, rad: p * 0.42 };
      if (o.mark) markDot(svg, at, c.wish, colour, fresh.has(c.id));
      else S("circle", { cx: at.cx, cy: at.cy, r: at.rad, class: dotClass("pred", colour, fresh.has(c.id)), ...dotStyle(colour) }, svg);
    });
  });
  if (o.note) S("text", { x: W / 2, y: base - H * 0.18, class: "none", style: `font-size:${Math.round(Math.min(H * 0.2, 26))}px` }, svg).textContent = o.note;
}
// the feeling as a fifth row (rows and poster): the same line and five points as the questions,
// one sticker per card (any size, Maks 10 Dec) piled all round its point; no text in the chart
function feelRow(svg, feel, rSmall, fresh) {
  const most = Math.max(1, ...feel.map(l => l.length));
  const rF = Math.min(rSmall, POSTER ? pileR(most, COL * 0.9, QH - 4, 30) : pileR(most, COL - 8, QH - 8, 30));
  feeling(svg, feel.flat(), geom(rF, { rF, fresh, mark: MARK ? (svg, at, c, colour, isNew) => markDot(svg, at, c.wish, colour, isNew) : null }));
}
// a dot drawn by its wish: filled = yes, half = partly, ring = no, faint = not asked
function markDot(svg, { cx, cy, rad }, wish, colour, isNew) {
  const fill = colour || "var(--ink)";
  const g = S("g", { class: isNew ? "is-new" : "" }, svg);
  if (wish === "yes") S("circle", { cx, cy, r: rad, style: `fill:${fill}` }, g);
  else if (wish === "partly") {
    S("circle", { cx, cy, r: rad * 0.86, style: `fill:none;stroke:${fill};stroke-width:${rad * 0.28}` }, g);
    S("path", { d: `M${cx} ${cy - rad} A${rad} ${rad} 0 0 0 ${cx} ${cy + rad} Z`, style: `fill:${fill}` }, g);
  } else if (wish === "no") S("circle", { cx, cy, r: rad * 0.86, style: `fill:none;stroke:${fill};stroke-width:${rad * 0.28}` }, g);
  else S("circle", { cx, cy, r: rad * 0.5, style: `fill:${fill};opacity:.35` }, g);
}

// ---- render ----------------------------------------------------------------------------
let lastKey = "";
let lastData = null;
const freshUntil = new Map();   // card id -> time until which its dots pulse

function render(data, mode) {
  lastData = { data, mode };
  const cards = (data.cards || []).filter(c => !c.deleted).sort((a, b) => (a.no ?? 0) - (b.no ?? 0));
  const key = mode + [...moved].join() + JSON.stringify([...nowOf]) + JSON.stringify(links) + JSON.stringify(cards);
  if (key === lastKey) return;
  lastKey = key;

  const t = Date.now();
  const fresh = new Set(cards.filter(c => (freshUntil.get(c.id) || 0) > t).map(c => c.id));

  const demo = mode === "pilot";
  $("where").textContent = data.where ?? (demo ? (data.place || "Rotterdam, class pilot") : PLACE);
  $("when").textContent = data.when ?? (demo ? (data.date || "") : DATE);
  $("demo").hidden = !demo || POSTER;
  const made = cards.some(c => c.demoFeel);
  $("feel-h").textContent = FEEL.q + (made ? " · demo values, not answered" : "");
  if (demo) $("demo").textContent = "Sample: Rotterdam class pilot, 2 Dec 2026, answered on the earlier question wording. Not ThingsCon." + (made ? " Last row: demo values." : "");
  $("count").textContent = cards.length;
  $("countLabel").textContent = cards.length === 1 ? "card" : "cards";
  // the poster's one line of detail under the question: place, date, how many cards
  $("detail").textContent = [$("where").textContent, $("when").textContent, `${cards.length} ${cards.length === 1 ? "card" : "cards"}`].filter(Boolean).join(" · ");

  measure();
  // one dot size for all four questions, so the stacks compare across the wall
  let max = 1;
  B.axes.forEach((_, qi) => {
    const tally = (f) => {
      const n = Array(B.steps).fill(0);
      cards.forEach(c => { const v = c[f]?.[qi]; if (v >= 1 && v <= B.steps) n[v - 1]++; });
      return Math.max(...n);
    };
    max = Math.max(max, tally("today"), tally("prediction"));
  });
  const fitQ = fit(max, COL - 14, HALF, 48);
  fitQ.r = POSTER ? pileR(max, COL * 0.9, AXIS - 2, 34) : pileR(max, COL - 8, HALF + GAP / 2, 30);

  Q.forEach((q, qi) => {
    const m = questionChart(q.svg, cards, qi, fitQ, fresh);
    q.shift.innerHTML = "";
    [["→", m.right, "see it moving right"], ["=", m.same, "see no change"], ["←", m.left, "see it moving left"]].forEach(([sym, n, t]) => {
      const s = document.createElement("span");
      s.textContent = `${sym} ${n}`;
      s.title = `${n} ${t}`;
      if (!n) s.className = "zero";
      q.shift.append(s);
    });
  });

  // the feeling: one sticker per card (any size) on five stops, worried to hopeful
  const feel = Array.from({ length: FEELN }, () => []);
  cards.forEach(c => { const v = feelOf(c); if (v) feel[v - 1].push(c); });
  // cards from the old (2 Dec) card have a years row instead: layout "years", or no layout key at all
  const oldCard = c => (c.layout || "years") === "years";
  const note = feel.some(l => l.length) ? "" : !cards.length ? "no cards yet"
    : demo ? "not asked on the pilot card" : cards.every(oldCard) ? "not asked on the old card" : "no feeling read yet";
  if (FEELROW) feelRow(FEELROW, feel, fitQ.r * 8 / 13, fresh);
  else stacks($("feel"), [FEEL.l, ...Array(FEELN - 2).fill(""), FEEL.r], feel, fresh, { kind: "feel", mark: MARK, note });

  const opts = B.wish.options;
  const wish = opts.map(() => []);
  cards.forEach(c => { const i = opts.findIndex(o => o[0] === c.wish); if (i >= 0) wish[i].push(c); });
  const anyWish = wish.some(l => l.length);
  $("wishBox").hidden = !anyWish;
  // the headline: the biggest answer, as a sentence that reads from across the room
  if (anyWish) {
    const answered = wish.reduce((n, l) => n + l.length, 0);
    const top = wish.map((l, i) => [l.length, i]).sort((a, b) => b[0] - a[0])[0];
    const say = { yes: "want it to go there", partly: "partly want it to go there", no: "don't want it to go there" };
    $("wishLine").textContent = `${top[0]} of ${answered} ${say[opts[top[1]][0]] || opts[top[1]][1]}`;
  }
  if (anyWish) stacks($("wish"), opts.map(o => o[1]), wish, fresh, { W: 500 });
}

// ---- data: places -------------------------------------------------------------------------
// The places come from cards/places.json (8 Dec). The pilot place (Rotterdam) = its cards file; a
// booth place = its cards live: the card reader on this laptop (its own place: ?place=<key>, or the
// file's default) and the booth cards the website has for that place. NL = every card so far;
// Last = only the newest card; Online = the answers given on the site. The ⋯ menu switches between
// them (click, or keys 1, 2, ...); ?show=nl|<key>|here|last|online.
let liveOnce = false, liveData = null, lostSince = null, pilotData = null, knownLive = null;
let online = [];   // answers given on the website, from <talk>/talk/cards
let feedBooth = [];   // the booth's cards as the website has them (the booth pushes each saved card)
let spots = { default: "thingscon", places: [] };   // cards/places.json
let hereKey = "thingscon";                          // the booth's own place: the card reader here
let pilotKey = "rotterdam", PILOTFILE = PILOT;
let PLACES = [];                                    // the ⋯ menu: [key, name]
let ONLY = null;                                    // ?place=<key>: that place alone
let show = ({ nl: "all" })[P.get("show")] || P.get("show") || "all";
const nameOf = k => spots.places.find(p => p.key === k)?.name || k;
async function setup() {
  spots = await loadPlaces();
  const known = PKEY && spots.places.find(p => p.key === PKEY);
  const pilot = spots.places.find(p => p.pilot);
  if (pilot) { pilotKey = pilot.key; if (pilot.file) PILOTFILE = "cards/" + pilot.file; }
  hereKey = known && !known.pilot ? known.key : spots.default;
  const here = spots.places.find(p => p.key === hereKey);
  if (here && !(PLACE0 && !PKEY)) PLACE = here.where || PLACE;
  if (here && !P.get("date") && !(PLACE0 && !PKEY)) DATE = here.date || DATE;
  if (show === "here") show = hereKey;
  if (known) { ONLY = known.key; show = known.key; }
  else if (PKEY) $("status").textContent = `No place "${PKEY}" in cards/places.json · showing every card`;
  // the ⋯ menu (Maks, 6 Dec): NL = every card so far, is the default
  PLACES = [["all", "NL"], ...spots.places.map(p => [p.key, p.name]), ["last", "Last"], ["online", "Online"]];
  placesLine();
}

async function get(url, ms) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { cache: "no-store", signal: ctl.signal });
    if (!r.ok) throw new Error(r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}

const stamp = c => Date.parse(c.updated || c.at || "") || 0;
function view() {
  const sel = show || "all";
  // ?demo (8 Dec): the pilot cards asked the years, not the last row. For the demonstration only, each
  // gets a made-up value there (the same one every time, from its id), and the screen says so. The
  // published file (cards/rotterdam.json) never carries these.
  const pilot = (pilotData?.cards || []).map(c => ({ ...c, place: pilotKey,
    ...(DEMO && c.feel == null ? { feel: 1 + Math.floor(rng(String(c.id) + "demo-feel")() * 5), demoFeel: true } : {}) }));
  // the card reader here first (it is the newest), then what the website has that the reader does not
  const local = (liveData?.cards || []);
  const known = new Set(local.map(c => c.id));
  // each booth card's place: its own key, else the reader here is this place and the website's are the default
  const every = [...local.map(c => ({ ...c, place: c.place || hereKey })),
    ...feedBooth.filter(c => !known.has(c.id)).map(c => ({ ...c, place: c.place || spots.default }))].filter(c => !c.deleted);
  const live = ONLY ? every.filter(c => c.place === ONLY) : every;
  document.querySelectorAll("#places button").forEach(b => b.setAttribute("aria-pressed", b.dataset.k === sel));
  if (sel === pilotKey) return [{ ...pilotData, cards: pilot }, "pilot"];
  const one = spots.places.find(p => p.key === sel);
  if (one) return [{ cards: live.filter(c => c.place === sel), ...(sel === hereKey ? {} : { where: one.where, when: one.date }) }, "live"];
  const web = online.map(c => ({ ...c, place: "online", no: 20000 + (c.no || 0) }));
  if (sel === "online") return [{ cards: web, where: "Online", when: "answered on talking.systems" }, "online"];
  // NL: the pilot, every booth place in the order of the file, and online
  const names = [...new Set([pilotKey, ...spots.places.map(p => p.key).filter(k => live.some(c => c.place === k) || k === hereKey)])].map(nameOf);
  if (web.length) names.push("online");
  const and = names.length > 1 ? names.slice(0, -1).join(", ") + " and " + names.at(-1) : names[0] || "";
  if (sel === "all") return [{ cards: [...pilot, ...live.map(c => ({ ...c, no: 10000 + (c.no || 0) })), ...web], where: "The Netherlands", when: and }, "all"];
  const newest = (live.length ? live : pilot).slice().sort((a, b) => stamp(b) - stamp(a) || (b.no || 0) - (a.no || 0))[0];
  return [{ cards: newest ? [newest] : [], where: "The last card", when: newest ? nameOf(newest.place) + (stamp(newest) ? " · " + time(new Date(stamp(newest))) : "") : "" }, "last"];
}
const show_ = () => { const [d, m] = view(); render(d, m); };

function placesLine() {
  const nav = $("places");
  // ?place=<key>: one place, nothing to choose
  if (ONLY) { $("more").hidden = true; return; }
  PLACES.forEach(([k, label], i) => {
    const b = document.createElement("button");
    b.type = "button"; b.dataset.k = k; b.textContent = label; b.title = `key ${i + 1}`;
    b.addEventListener("click", () => { show = k; lastKey = ""; show_(); });
    if (k === "online") b.hidden = true;   // shown once an online answer arrives
    nav.append(b);
  });
  addEventListener("keydown", e => { const p = PLACES[Number(e.key) - 1]; if (p) { show = p[0]; lastKey = ""; show_(); } });
  // the ⋯ menu: opens under the button, closes on a choice, Escape or a click elsewhere
  const btn = $("moreBtn");
  if (!btn) return;
  const open = on => { btn.setAttribute("aria-expanded", on); $("more").classList.toggle("is-open", on); };
  btn.addEventListener("click", e => { e.stopPropagation(); open(btn.getAttribute("aria-expanded") !== "true"); });
  nav.addEventListener("click", e => { if (e.target.closest("button")) open(false); });
  addEventListener("click", e => { if (!$("more").contains(e.target)) open(false); });
  addEventListener("keydown", e => { if (e.key === "Escape") open(false); });
}

async function tick() {
  if (!pilotData) { try { pilotData = await get(PILOTFILE, 3000); } catch (e) { pilotData = { cards: [] }; } }
  if (DEMO) { $("status").textContent = "Sample cards from the class pilot (?demo)."; show_(); return; }
  try {
    liveData = await get(SRC, 1500);
    liveOnce = true; lostSince = null;
    // a card new or changed since the last check pulses for ten seconds (not on the first check)
    const now = new Map((liveData.cards || []).map(c => [c.id, c.updated || ""]));
    if (knownLive) for (const [id, u] of now) if (knownLive.get(id) !== u) freshUntil.set(id, Date.now() + 10000);
    knownLive = now;
    $("status").textContent = `Live from the card reader · checked ${time(new Date())}`;
  } catch (e) {
    if (liveOnce) {
      lostSince ??= new Date();
      $("status").textContent = `Card reader not answering since ${time(lostSince)} · showing the last ${liveData?.cards?.length ?? 0} cards`;
    } else if (feedBooth.length) {
      $("status").textContent = `Card reader not running here · ${feedBooth.length} booth cards from ${new URL(TALK).host}`;
    } else {
      $("status").textContent = `Card reader not running (${new URL(SRC).host}) · showing the class pilot cards`;
    }
  }
  show_();
}

addEventListener("resize", () => { lastKey = ""; if (lastData) render(lastData.data, lastData.mode); });

// ---- talk follow-up: counter + moved cards ---------------------------------------------------
// If the server does not answer, the counter is hidden and nothing else changes (the last moved
// marks stay).
async function talk() {
  if (!TALK) return;
  try {
    const t = await get(TALK + "/talk/summary", 4000);
    const n = Number(t.conversations) || 0, several = Number(t.several) || 0;
    $("talkN").textContent = n;
    // conversations: the ones reported afterwards and the cards linked on connect/ (8 Dec)
    $("talkWord").textContent = n === 1 ? "conversation so far" : "conversations so far";
    $("talkSeveral").textContent = several ? `of which several: ${several}` : "";
    $("talk").hidden = false;
    // the answers given on the website join the wall as their own place
    try {
      const d = await get(TALK + "/talk/cards", 4000);
      const ok = c => Array.isArray(c.today) && Array.isArray(c.prediction);
      const web = (d.cards || []).filter(c => c.source === "online" && ok(c));
      const booth = (d.cards || []).filter(c => c.source === "booth" && ok(c));
      const ln = (d.links || []).filter(l => l && l.a && l.b).map(l => [l.a, l.b]);
      if (JSON.stringify(web) !== JSON.stringify(online) || JSON.stringify(booth) !== JSON.stringify(feedBooth) || JSON.stringify(ln) !== JSON.stringify(links)) {
        online = web; feedBooth = booth; links = ln; lastKey = ""; if (lastData) show_();
      }
      const ob = document.querySelector('#places button[data-k="online"]');
      if (ob) ob.hidden = !online.length;
    } catch (e) { /* keep the last online answers */ }
    const ids = new Set(t.moved_cards || []);
    const now = new Map();
    for (const [id, v] of Object.entries(t.cards || {})) {
      if (v && v.moved) ids.add(id);
      if (v && v.now) now.set(id, v.now);
    }
    if ([...ids].join() !== [...moved].join() || JSON.stringify([...now]) !== JSON.stringify([...nowOf])) {
      moved = ids; nowOf = now; lastKey = ""; if (lastData) render(lastData.data, lastData.mode);
    }
  } catch (e) {
    $("talk").hidden = true;
  }
}

setup().then(() => {
  tick();
  if (!DEMO) setInterval(tick, EVERY);
});
talk();
if (TALK) setInterval(talk, 10000);
