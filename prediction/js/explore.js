// The booth page's Explore part, in the projected wall's style (js/rows.js): every card as dots on
// one line per question, chosen by place (● ○, as on the wall), then the cards themselves as the
// source: the Rotterdam class pilot's paper cards (2 Dec 2026), photographed and read by the card
// reader; and, once the talk server is connected (talk/config.js), the cards scanned at the booth
// and the answers given online.
import { BOOTH as B } from "./content.js";
import { compose, titleOf } from "./compose.js";
import { el } from "./dots.js";
import { rows, key } from "./rows.js";
import { API } from "../talk/config.js";

const $ = id => document.getElementById(id);
const pad3 = n => String(n).padStart(3, "0");
const count = n => n + (n === 1 ? " card" : " cards");

// a place: which cards, and how to name them
const PLACES = [
  { k: "all", name: "All", cards: [] },
  { k: "rotterdam", name: "Rotterdam", cards: [], what: "Rotterdam, class pilot, 2 Dec 2026" },
  { k: "booth", name: "ThingsCon", cards: [], what: "ThingsCon, Amsterdam, 11 Dec 2026, scanned at the booth" },
  { k: "online", name: "Online", cards: [], what: "answered on this site" }
];
let place = null;
let withheld = 0;   // online answers whose visitor kept them out of the publication: counted, not shown

async function loadCards() {
  try {
    const r = await fetch("cards/rotterdam.json");
    const d = await r.json();
    PLACES[1].cards = d.cards;
  } catch (e) { /* offline before the first visit: the page says there are no cards */ }
  if (API) {
    try {
      const r = await fetch(API + "/talk/cards", { credentials: "omit", referrerPolicy: "no-referrer" });
      const d = await r.json();
      const ok = c => Array.isArray(c.today) && Array.isArray(c.prediction);
      PLACES[2].cards = (d.cards || []).filter(c => c.source === "booth" && ok(c));
      PLACES[3].cards = (d.cards || []).filter(c => c.source === "online" && ok(c));
      withheld = Number.isInteger(d.withheld) ? d.withheld : 0;
    } catch (e) { /* the server is down: Rotterdam still shows */ }
  }
  PLACES[0].cards = PLACES.slice(1).flatMap(p => p.cards);
}

function show() {
  const live = PLACES.slice(1).filter(p => p.cards.length);
  if (!place || !PLACES.find(p => p.k === place)?.cards.length) place = live.length > 1 ? "all" : live[0]?.k || "all";
  const P = PLACES.find(p => p.k === place);

  // the place line: hidden while there is only one place to show
  const nav = $("places");
  nav.textContent = "";
  nav.hidden = live.length < 2;
  if (live.length > 1) [PLACES[0], ...live].forEach(p => {
    const b = el("button", "", p.name);
    b.type = "button";
    b.setAttribute("aria-pressed", p.k === place ? "true" : "false");
    b.addEventListener("click", () => { place = p.k; show(); });
    nav.append(b);
  });
  $("detail").textContent = P.k === "all"
    ? count(P.cards.length) + " · " + live.map(p => p.name + " " + p.cards.length).join(" · ")
    : count(P.cards.length) + " · " + P.what;
  if (withheld && (P.k === "all" || P.k === "online"))
    $("detail").textContent += " · " + withheld + " more online " + (withheld === 1 ? "answer" : "answers") + " counted but not shown, as their visitors chose";

  const feelNote = P.cards.some(c => c.feel) ? "" : "not asked on these cards: they asked the years";
  $("field").replaceChildren(P.cards.length ? rows(P.cards, { feelNote }) : el("p", "muted", "No cards yet."));
  if (!$("key").firstChild) $("key").append(key());
  grid(P);
}

// ---- the cards themselves: the photos, or a small drawing for a card answered on screen ----
function grid(P) {
  const box = $("grid");
  box.textContent = "";
  const photos = P.cards.filter(c => c.photo).length;
  $("cards-note").textContent = photos
    ? "The Rotterdam cards are the class pilot of 2 Dec 2026: eight paper cards with stickers, photographed on a table and read by the card reader. Open a card to see what was read." +
      (P.cards.length > photos ? " Cards without a photo are drawn from their dots." : "")
    : "Each card drawn from its dots. Open one to read it.";
  P.cards.forEach(c => {
    const b = el("button", "cardtile");
    b.type = "button";
    if (c.photo) {
      const img = el("img");
      img.src = c.photo; img.alt = ""; img.loading = "lazy"; img.width = 480; img.height = 677;
      b.append(img);
    } else b.append(rows([c], { one: true, labels: false, height: 36, big: 8, small: 5, feel: !!c.feel }));
    b.append(el("span", "cardtile__label", label(c)));
    b.setAttribute("aria-label", "Open card: " + label(c));
    b.addEventListener("click", () => open(c));
    box.append(b);
  });
}
const label = c => (c.source === "rotterdam" ? "Rotterdam " + c.no : c.source === "online" ? "Online " + pad3(c.no || 0) : "No " + pad3(c.no || 0));

// ---- one card: the photo, the dots as read, and the text the booth makes of them --------
const dialog = $("card");
function open(c) {
  dialog.textContent = "";
  const close = el("button", "btn btn--plain btn--s", "Close");
  close.type = "button";
  close.addEventListener("click", () => dialog.close());

  const head = el("div", "dialog-head");
  const t = el("div", "stack stack--s");
  const h = el("h2", "big big--s", titleOf(c));
  h.id = "card-title";
  t.append(el("div", "kicker", label(c) + (c.source === "rotterdam" ? " · 2 Dec 2026" : "")), h);
  head.append(t, close);

  const body = el("div", "cardview" + (c.photo ? "" : " cardview--nophoto"));
  if (c.photo) {
    const img = el("img", "cardview__photo");
    img.src = c.photo; img.alt = "The paper card " + label(c) + ", photographed: coloured stickers on the printed dots.";
    body.append(img);
  }
  const read = el("div", "stack");
  const notes = el("div", "stack stack--s");
  if (c.source === "rotterdam") {
    notes.append(el("p", "muted", "As read by the card reader" + (c.unsure?.length ? ". It was unsure about " + c.unsure.map(q => "question " + q.slice(1)).join(", ") + ": compare with the photo." : ".")));
    if (c.years) notes.append(el("p", "muted", "This card asked the years instead of the feeling: " + c.years + " years."));
  }
  read.append(notes, rows([c], { one: true, feel: !!c.feel }));
  const text = compose(c);
  const words = el("div", "stack stack--s text");
  words.append(el("div", "kicker", "What the booth makes of it"), el("p", "", text.today), el("p", "", text.prediction),
    el("p", "", (text.priceLead ? text.priceLead + " " : "") + text.price));
  read.append(words);
  body.append(read);
  dialog.append(head, body);
  dialog.showModal();
  dialog.scrollTop = 0;
}
dialog.addEventListener("click", e => { if (e.target === dialog) dialog.close(); });

loadCards().then(show);
