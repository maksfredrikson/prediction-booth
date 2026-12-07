// The wall on the website (wall.html opened on talking.systems): the projected wall's drawing
// (js/piles.js through js/rows.js) in the site's frame, chosen by place (● ○, as the wall's ⋯ menu),
// then the cards themselves as the source: the photos of the paper cards, and for a card answered on
// screen a small drawing of its dots. Replaces the old Explore part of the booth's page (7 Dec).
import { compose, titleOf } from "./compose.js";
import { el } from "./dots.js";
import { rows, key } from "./rows.js";
import { PLACES, talk, loadCards, detail } from "./cards.js";

const $ = id => document.getElementById(id);
const pad3 = n => String(n).padStart(3, "0");
const P0 = new URLSearchParams(location.search);
// ?mine=<id>: the card just added on this device (from the end of the survey) pulses
const mine = new Set(P0.get("mine") ? [P0.get("mine")] : []);
// (?show and the wall's other options open the projector instead: see wall.html)
let place = mine.size ? "online" : null;

function show() {
  const live = PLACES.slice(1).filter(p => p.cards.length);
  if (!place || !PLACES.find(p => p.k === place)?.cards.length) place = live.length > 1 ? "all" : live[0]?.k || "all";
  const P = PLACES.find(p => p.k === place);

  // the places line: hidden while there is only one place to show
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
  $("detail").textContent = detail(P);
  if (talk.withheld && (P.k === "all" || P.k === "online"))
    $("detail").textContent += " · " + talk.withheld + " more online " + (talk.withheld === 1 ? "answer" : "answers") + " counted but not shown, as their visitors chose";
  if (talk.conversations) $("detail").textContent += " · " + talk.conversations + (talk.conversations === 1 ? " conversation" : " conversations") + " reported";

  const feelNote = P.cards.some(c => c.feel) ? "" : "not asked on these cards: they asked the years";
  $("field").replaceChildren(P.cards.length
    ? rows(P.cards, { feelNote, moved: talk.moved, nowOf: talk.nowOf, fresh: mine })
    : el("p", "muted", "No cards yet."));
  $("key").replaceChildren(key({ online: P.cards.some(c => c.source === "online"), moved: P.cards.some(c => talk.moved.has(c.id)) }));
  grid(P);
  words(P);
}

// ---- what people wrote: only the lines Maks approved (review.html) ------------------------
function words(P) {
  const list = [
    ...P.cards.filter(c => c.because).map(c => ({ text: c.because, who: label(c) })),
    ...(P.k === "all" || P.k === "booth" ? talk.words.map(w => ({ text: w.text, who: "After a conversation" })) : [])
  ];
  $("words").hidden = !list.length;
  $("wordlist").replaceChildren(...list.map(w => { const li = el("li"); li.append(el("q", "", w.text), el("span", "muted", " · " + w.who)); return li; }));
}

// ---- the cards themselves: the photos, or a small drawing for a card answered on screen ----
function grid(P) {
  const box = $("grid");
  box.textContent = "";
  const photos = P.cards.filter(c => c.photo).length;
  const rot = P.cards.some(c => c.source === "rotterdam"), booth = P.cards.some(c => c.source === "booth");
  $("cards-note").textContent = (rot
    ? "The Rotterdam cards are the class pilot of 2 Dec 2026: eight paper cards with stickers, photographed on a table and read by the card reader. "
    : "") + (booth ? "The Amsterdam cards were scanned at the booth at ThingsCon, 11 Dec 2026. " : "")
    + (photos ? "Open a card to see what was read." : "Open a card to read it.")
    + (P.cards.length > photos && photos ? " Cards without a photo are drawn from their dots." : "");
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
const label = c => (c.source === "rotterdam" ? "Rotterdam " + c.no
  : c.source === "online" ? "Online " + pad3(c.no || 0)
  : "Amsterdam " + pad3(c.no || 0));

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
  const when = c.source === "rotterdam" ? " · 2 Dec 2026" : c.source === "booth" ? " · ThingsCon, 11 Dec 2026" : "";
  t.append(el("div", "kicker", label(c) + when), h);
  head.append(t, close);

  const body = el("div", "cardview" + (c.photo ? "" : " cardview--nophoto"));
  if (c.photo) {
    const img = el("img", "cardview__photo");
    img.src = c.photo; img.alt = "The paper card " + label(c) + ", photographed: coloured stickers on the printed dots.";
    body.append(img);
  }
  const read = el("div", "stack");
  const notes = el("div", "stack stack--s");
  if (c.source === "rotterdam" || c.source === "booth") {
    notes.append(el("p", "muted", "As read by the card reader" + (c.unsure?.length ? ". It was unsure about " + c.unsure.map(q => "question " + q.slice(1)).join(", ") + ": compare with the photo." : ".")));
    if (c.years) notes.append(el("p", "muted", "This card asked the years instead of the feeling: " + c.years + " years."));
  }
  if (c.because) notes.append(el("p", "", "“" + c.because + "”"));
  if (talk.moved.has(c.id)) notes.append(el("p", "muted", "After a conversation, its visitor moved some dots: the rings show where they were, the dotted lines where they are now."));
  read.append(notes, rows([c], { one: true, feel: !!c.feel, moved: talk.moved, nowOf: talk.nowOf }));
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

loadCards([...mine][0]).then(show);
