// Your connections (connect/connections.html, 10 Dec). Maks: "people should be able to connect by first
// scanning their own card and then scanning another card", "I think we need to somehow visualize the
// connections which have happened and have the board with the connections and comments live", "a
// separate page because I want each person to have their own view based on people connected", and "on
// the page where you see the people you're connected to, you see not the grayscale version of the card,
// but the color version of their card".
// So: the phone that holds a card (its token from connect/, localStorage) asks GET /talk/circle every
// 15 s and draws
//   - the circle: this card in the middle, the cards it is connected with around it, and the cards those
//     are connected with one step further out (positions only, no colours);
//   - every connected card in its sticker colours, with the comments its holder wrote (approved by Maks),
//     newest connection first, and this card last.
import { el } from "./dots.js";
import { cardRows } from "./hist.js";
import { API } from "../talk/config.js";
import { loadPlaces, placeKey, placeName } from "./places.js";

const KEY = "talking-systems-card";      // as connect.js: {token, card, now}
const EVERY = 15000;
const screen = document.getElementById("screen");
const NS = "http://www.w3.org/2000/svg";
const S = (tag, attrs, parent) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); parent?.appendChild(n); return n; };

let spots = { default: "thingscon", places: [] };
const label = c => (/^test-/.test(c.id || "") ? "Test card " + (c.no ?? "") : placeName(placeKey(c, spots), spots) + " " + String(c.no ?? "").padStart(3, "0"));
const token = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || "null"); return v && typeof v.token === "string" ? v.token : null; } catch (e) { return null; } };
const day = iso => { const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); };
const link = (text, cls, href) => { const a = el("a", cls, text); a.href = href; return a; };
const actions = (...n) => { const d = el("div", "actions"); d.append(...n.filter(Boolean)); return d; };

function mount(...nodes) {
  screen.textContent = "";
  const d = el("div", "screen stack stack--l");
  d.append(link("talking.systems", "brand", "../"), ...nodes.filter(Boolean));
  screen.append(d);
}
const head = (kicker, title) => { const d = el("div", "stack stack--s"); d.append(el("div", "kicker", kicker), el("h1", "big", title)); return d; };

// ---- the circle -------------------------------------------------------------------------------------
function graph(d) {
  const W = 400, C = W / 2, R1 = 112, R2 = 176;
  const svg = S("svg", { viewBox: `0 0 ${W} ${W}`, class: "circle", role: "img",
    "aria-label": "Your card in the middle, the " + d.cards.length + " cards connected with it around it" + (d.further.length ? ", and " + d.further.length + " more one step further" : "") });
  const at = new Map([[d.me.id, [C, C, 0]]]);
  const n = d.cards.length;
  d.cards.forEach((c, i) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / Math.max(n, 1); at.set(c.id, [C + R1 * Math.cos(a), C + R1 * Math.sin(a), a]); });
  // a card one step further sits beyond the connections it is linked with (their mean direction)
  const placed = [];
  d.further.forEach(f => {
    const near = d.links.filter(l => l.includes(f.id)).map(l => at.get(l[0] === f.id ? l[1] : l[0])).filter(Boolean);
    let a = Math.atan2(near.reduce((s, p) => s + Math.sin(p[2]), 0), near.reduce((s, p) => s + Math.cos(p[2]), 0));
    while (placed.some(b => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < 0.16)) a += 0.18;
    placed.push(a);
    at.set(f.id, [C + R2 * Math.cos(a), C + R2 * Math.sin(a), a]);
  });
  for (const [x, y] of d.links) {
    const p = at.get(x), q = at.get(y);
    if (p && q) S("line", { x1: p[0], y1: p[1], x2: q[0], y2: q[1], class: x === d.me.id || y === d.me.id ? "circle__mine" : "circle__far" }, svg);
  }
  d.further.forEach(f => { const p = at.get(f.id); S("circle", { cx: p[0], cy: p[1], r: 4, class: "circle__far-dot" }, svg); });
  d.cards.forEach(c => {
    const p = at.get(c.id);
    const a = S("a", { href: "#c-" + c.id }, svg);
    S("title", {}, a).textContent = label(c);
    S("circle", { cx: p[0], cy: p[1], r: 19, class: "circle__them" }, a);
    S("text", { x: p[0], y: p[1] + 4, "text-anchor": "middle", class: "circle__label" }, a).textContent = String(c.no ?? "").padStart(3, "0");
  });
  S("circle", { cx: C, cy: C, r: 22, class: "circle__me" }, svg);
  S("text", { x: C, y: C + 4, "text-anchor": "middle", class: "circle__label circle__label--me" }, svg).textContent = "You";
  // the drawing fitted to what is in it, so one connection does not leave half of it empty
  const xs = [...at.values()].map(p => p[0]), ys = [...at.values()].map(p => p[1]), m = 30;
  const x0 = Math.min(...xs) - m, y0 = Math.min(...ys) - m, w = Math.max(...xs) - x0 + m, h = Math.max(...ys) - y0 + m;
  svg.setAttribute("viewBox", `${x0} ${y0} ${w} ${h}`);
  svg.style.maxWidth = Math.round(Math.min(420, w * 1.05)) + "px";
  return svg;
}

// ---- one card in its colours, and what its holder wrote ----------------------------------------------
function tile(c, who) {
  const box = el("section", "conn stack stack--s");
  box.id = "c-" + c.id;
  const t = el("div", "cardtile");
  t.append(cardRows(c, { small: true, feel: !!c.feel, colours: c.colours }));
  box.append(t, el("div", "kicker", who), el("h2", "mid", label(c)));
  if (c.comments?.length) {
    const ul = el("ul", "words");
    c.comments.forEach(m => { const li = el("li"); li.append(el("q", "", m.text)); ul.append(li); });
    box.append(ul);
  } else box.append(el("p", "muted", "No comments on this card yet."));
  return box;
}

function draw(d) {
  const n = d.cards.length;
  if (!n) return mount(head("Your connections", "No connections yet"),
    el("p", "lead", "Talking with someone who has a card? On your card's page, scan their card, or let them scan your code. Then you both see each other's card here, in its sticker colours."),
    tile(d.me, "Your card"),
    actions(link("Back to my card", "btn", "./?open")));
  const grid = el("div", "conns");
  grid.append(...d.cards.slice().reverse().map(c => tile(c, "Connected " + day(c.met))), tile(d.me, "Your card"));
  mount(head("Your connections", n === 1 ? "You are connected with 1 card" : "You are connected with " + n + " cards"),
    el("p", "lead", "Each card you connected with, in its sticker colours, with the comments its holder wrote. The colours show only to the two people connected."),
    graph(d),
    el("p", "muted", "Your card in the middle, the cards you connected with around it" + (d.further.length ? ", and the cards they connected with further out." : ".") + " The big dot is today, the small one where it is going."),
    grid,
    status,
    actions(link("Back to my card", "btn btn--plain", "./?open"), link("See the wall", "linkbtn", "../prediction/wall.html")));
}

const status = el("p", "note");
status.setAttribute("aria-live", "polite");
let last = "";
async function tick(first) {
  const t = token();
  if (!t) return mount(head("Your connections", "Open your card first"),
    el("p", "lead", "This page shows the cards yours is connected with. Scan your own card on this phone first."),
    actions(link("Open my card", "btn", "./?open")));
  if (!API) return mount(head("Your connections", "Not connected here"), el("p", "lead", "Open talking.systems/connect/connections.html."));
  try {
    const r = await fetch(API + "/talk/circle", { cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", headers: { "X-Card-Token": t } });
    if (r.status === 401 || r.status === 404) return mount(head("Your connections", "This phone no longer holds a card"), actions(link("Open my card", "btn", "./?open")));
    if (!r.ok) throw new Error(r.status);
    const d = await r.json();
    const { updated, ...rest } = d;
    const now = JSON.stringify(rest);
    if (now !== last) { last = now; const y = scrollY; draw(d); if (!first) scrollTo(0, y); }
    status.textContent = "Live: new connections and comments appear here by themselves. Checked " + day(updated).split(", ").pop() + ".";
  } catch (e) {
    if (first) mount(head("Your connections", "That did not load"), el("p", "lead", "Check the connection and try again."), actions(link("Try again", "btn", "connections.html")));
    else status.textContent = "Could not check for new connections just now. Trying again.";
  }
}

loadPlaces().then(p => { spots = p; }).catch(() => {}).finally(async () => {
  await tick(true);
  // connect/ links to one card here (#c-<id>); the cards are drawn after loading, so go to it now
  const at = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (at) at.scrollIntoView({ block: "start" });
  setInterval(() => { if (!document.hidden && token()) tick(false); }, EVERY);
});
