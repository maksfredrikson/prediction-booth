// Scenarios (10 Dec, Maks: "show common trends and look more like the cards with predictions, and have
// the same description and build as the others"; the method "A + C"):
//  A. the cards are grouped by which way each statement moves from today to the prediction (toward
//     disagree, stays, toward agree). The biggest groups, of two cards or more, are the trends.
//  C. every other card joins the trend it is nearest to (the sum of its step differences from the trend's
//     typical card, today and prediction), so every card belongs somewhere.
// A trend is drawn as its typical card: on each statement the middle value (median) of its cards, today
// and prediction. It is named, read and opened as a card on the wall is (compose.js, hist.js).
// Below the trends, the zine's two scenarios, written, not given. scenarios.html#2 opens the second trend.
import { BOOTH as B, level } from "./content.js";
import { compose, titleOf, list } from "./compose.js";
import { el } from "./dots.js";
import { cardRows } from "./hist.js";
import { loadCards, PLACES, label, count } from "./cards.js";
import { meanOf, compareBlock, apart as roomsApart } from "./rooms.js";

const MOST = 5;           // at most this many trends
const FEWEST = 6;         // below this many cards there are no trends yet

const grid = document.getElementById("scenarios");
const zine = document.getElementById("zine");
const status = document.getElementById("trend-detail");
const dialog = document.getElementById("scenario");

const full = c => [c.today, c.prediction].every(a => Array.isArray(a) && a.length === B.axes.length && a.every(v => v >= 1 && v <= B.steps));
const way = c => c.prediction.map((v, a) => Math.sign(v - c.today[a]));
const median = vs => { const s = [...vs].sort((x, y) => x - y); return s[(s.length - 1) >> 1]; };
const typical = cards => {
  const feels = cards.map(c => c.feel).filter(v => v >= 1);
  return {
    today: B.axes.map((_, a) => median(cards.map(c => c.today[a]))),
    prediction: B.axes.map((_, a) => median(cards.map(c => c.prediction[a]))),
    feel: feels.length * 2 >= cards.length ? median(feels) : null
  };
};
const apart = (c, t) => B.axes.reduce((d, _, a) => d + Math.abs(c.today[a] - t.today[a]) + Math.abs(c.prediction[a] - t.prediction[a]), 0);

export function trends(cards) {
  const groups = new Map();
  for (const c of cards) {
    const k = way(c).join(",");
    if (!groups.has(k)) groups.set(k, { way: way(c), seed: [] });
    groups.get(k).seed.push(c);
  }
  const seeds = [...groups.values()].filter(g => g.seed.length >= 2).sort((a, b) => b.seed.length - a.seed.length).slice(0, MOST);
  if (!seeds.length) return [];
  seeds.forEach(g => { g.cards = [...g.seed]; g.card = typical(g.seed); });
  const taken = new Set(seeds.flatMap(g => g.seed));
  for (const c of cards) {
    if (taken.has(c)) continue;
    let best = seeds[0];
    for (const g of seeds) if (apart(c, g.card) < apart(c, best.card)) best = g;   // a tie stays with the bigger trend
    best.cards.push(c);
  }
  seeds.forEach(g => { g.card = typical(g.cards); });
  seeds.sort((a, b) => b.cards.length - a.cards.length);
  // each trend named as a card is (the first clause of the trade-off of its biggest move); when an earlier
  // trend already has that name, the trade-off of its next biggest move
  const used = new Set();
  for (const g of seeds) {
    const c = g.card;
    const lines = c.prediction.map((v, a) => ({ a, d: v - c.today[a] })).filter(m => m.d)
      .sort((x, y) => Math.abs(y.d) - Math.abs(x.d))
      .map(m => (m.d < 0 ? B.axes[m.a].toLeft : B.axes[m.a].toRight).split(/[:,.]/)[0].trim());
    g.name = [titleOf(c), ...lines].find(n => !used.has(n)) || titleOf(c);
    used.add(g.name);
  }
  return seeds;
}

// what the trend shares, in words: which statements move which way
function shared(g) {
  const st = a => "“" + B.axes[a].q.replace(/\.$/, "") + "”";
  const up = g.way.map((d, a) => (d > 0 ? a : -1)).filter(a => a >= 0);
  const down = g.way.map((d, a) => (d < 0 ? a : -1)).filter(a => a >= 0);
  if (!up.length && !down.length) return "Its cards predict that nothing moves: each statement stays where they see it today.";
  const parts = [];
  if (up.length) parts.push("move toward agree on " + list(up.map(st)));
  if (down.length) parts.push("toward disagree on " + list(down.map(st)));
  const rest = up.length + down.length < B.axes.length ? "; the rest stays" : "";
  return "The cards that started it " + parts.join(", and ") + rest + ".";
}

let found = [];
function open(n) {
  const g = found[n];
  if (!g) return;
  dialog.textContent = "";
  const close = el("button", "btn btn--plain btn--s", "Close");
  close.type = "button";
  close.addEventListener("click", () => dialog.close());
  const head = el("div", "dialog-head");
  const t = el("div", "stack stack--s");
  const h = el("h2", "big big--s", g.name);
  h.id = "scenario-title";
  t.append(el("div", "kicker", "Trend " + (n + 1) + " · shared by " + count(g.cards.length)), h);
  head.append(t, close);

  const body = el("div", "cardview cardview--nophoto");
  const read = el("div", "stack");
  const notes = el("div", "stack stack--s");
  notes.append(el("p", "muted", shared(g)),
    el("p", "muted", "Drawn as its typical card: on each statement the middle answer of its " + count(g.cards.length) + ", today and prediction."));
  read.append(notes, cardRows(g.card));
  const text = compose(g.card);
  const words = el("div", "stack stack--s text");
  words.append(el("div", "kicker", "How this prediction might be interpreted"), el("p", "", text.today), el("p", "", text.prediction),
    el("p", "", (text.priceLead ? text.priceLead + " " : "") + text.price));
  const who = el("div", "stack stack--s");
  const links = el("p", "trend__cards");
  g.cards.forEach((c, i) => {
    const a = el("a", "", label(c));
    a.href = "wall.html?card=" + encodeURIComponent(c.id) + "#cards";
    links.append(a);
    if (i < g.cards.length - 1) links.append(" · ");
  });
  who.append(el("div", "kicker", "The cards in it"), links);
  read.append(words, who);
  body.append(read);
  dialog.append(head, body);
  dialog.showModal();
  dialog.scrollTop = 0;
  history.replaceState(null, "", "#" + (n + 1));
}
dialog.addEventListener("click", e => { if (e.target === dialog) dialog.close(); });
dialog.addEventListener("close", () => history.replaceState(null, "", location.pathname + location.search));

function tile(card, kicker, title, onOpen, aria) {
  const b = el("button", "cardtile cardtile--titled");
  b.type = "button";
  const head = el("span", "cardtile__head");
  head.append(el("span", "kicker", kicker), el("span", "cardtile__title", title));
  b.append(cardRows(card, { small: true }), head);
  b.setAttribute("aria-label", aria);
  if (onOpen) b.addEventListener("click", onOpen); else b.disabled = true;
  return b;
}

// the zine's two scenarios: a prediction only, written before anyone answered
function zineCards() {
  B.presets.filter(p => p.src === "zine").forEach(pr => {
    const card = { id: "zine-" + pr.name, today: B.axes.map(() => null), prediction: pr.pred, feel: null };
    const b = el("div", "cardtile cardtile--titled");
    const head = el("span", "cardtile__head");
    head.append(el("span", "kicker", "From the zine"), el("span", "cardtile__title", pr.name));
    b.append(cardRows(card, { small: true, feel: false }), head);
    if (pr.text) b.append(el("span", "muted small", pr.text));
    zine.append(b);
  });
}

loadCards().then(() => {
  const cards = PLACES[0].cards.filter(full);
  found = cards.length >= FEWEST ? trends(cards) : [];
  if (!found.length) {
    status.textContent = "The trends appear once more cards are in: " + count(cards.length) + " so far.";
  } else {
    status.textContent = count(found.length).replace("card", "trend") + " among " + count(cards.length) + ". Every card belongs to the trend it is nearest to.";
    found.forEach((g, n) => grid.append(tile(g.card, "Shared by " + count(g.cards.length), g.name, () => open(n), "Open trend " + (n + 1) + ": " + g.name + ", shared by " + count(g.cards.length))));
    const fromHash = parseInt(location.hash.slice(1), 10) - 1;
    if (found[fromHash]) open(fromHash);
  }
  rooms();
}).catch(() => { status.textContent = "The cards could not be loaded just now."; });
zineCards();

// the rooms compared (11 Dec, Maks: "add block of comparison between the rooms there"): each place with
// three cards or more, as its average card. Wording: Claude's draft.
function rooms() {
  const rs = PLACES.slice(1).map(P => ({ P, m: meanOf(P.cards) })).filter(r => r.m.n >= 3);
  if (rs.length < 2) return;
  const note = [rs.map(r => r.P.name + " " + count(r.m.n)).join(", ") + ". Each room drawn as its average: the halftone disc where its cards see it today, the solid dot where they think it is going."];
  // the two rooms furthest apart on one statement
  let far = null;
  for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
    const { most } = roomsApart(rs[i].m, rs[j].m);
    if (most && (!far || Math.abs(most.d) > Math.abs(far.most.d))) far = { most, a: rs[i].P.name, b: rs[j].P.name };
  }
  if (far && Math.abs(far.most.d) >= 0.5) note.push("They differ most on “" + far.most.q + "”: " + far.a + " puts where it is going at " + far.most.x + ", " + far.b + " at " + far.most.y + ".");
  document.getElementById("rooms-note").textContent = note.join(" ");
  document.getElementById("rooms-cmp").append(compareBlock(rs.map(r => ({ name: r.P.name + " · " + r.m.n, ...r.m }))));
  document.getElementById("rooms").hidden = false;
}
