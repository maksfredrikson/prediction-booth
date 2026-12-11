// The wall on the website (wall.html opened on talking.systems): the same cards as on the projected
// wall, drawn for a page (js/hist.js, since 7 Dec: one block per card stacked on each of the five
// steps, the prediction above the line and today below it, in one ink), in the site's frame, chosen
// by place (● ○, as the wall's ⋯ menu), then the cards themselves as the source: each card a small
// drawing of its dots, as on the paper card (no photos and no sticker colours since 7 Dec: the
// colours are each card's key on connect/). Open a card to read it and the comments its holder wrote
// (connect/), public once Maks has approved them (review.html; since 10 Dec). Replaces
// the old Explore part of the booth's page (7 Dec).
import { reading } from "./reading.js";
import { el } from "./dots.js";
import { distribution, cardRows, keyline, ownCards } from "./hist.js";
import { PLACES, talk, loadCards, detail, label, placeFor } from "./cards.js";
import { roomFor } from "./rooms.js";
import { API } from "../talk/config.js";

const $ = id => document.getElementById(id);
const P0 = new URLSearchParams(location.search);
// ?mine=<id>: the card just added on this device (from the end of the survey). Its two dots sit on
// every line, and pulse for a few seconds.
const mine = new Set(P0.get("mine") ? [P0.get("mine")] : []);
// The visitor's own cards on this phone: that one, and the paper card opened here on connect/
// (js/connect.js keeps {token, card, now} on the phone; only the card's id is read). Drawn in ink
// like every card: the page knows no sticker colours.
const yours = new Set(mine);
let held = null;
try { held = JSON.parse(localStorage.getItem("talking-systems-card") || "null"); if (held?.card?.id) yours.add(held.card.id); } catch (e) {}
// The phone holding a card sees it in its sticker colours (Maks, 11 Dec: "when I am logged in, my circle
// shown in color on the wall"): the server sends them only with the card's key, and only this phone sees them.
const colours = new Map();
const plain = v => String(v || "").replace("inside ", "").trim();
// (?show and the wall's other options open the projector instead: see wall.html)
// ?place=<key> (8 Dec): only that place's cards, a key of cards/places.json ("rotterdam", "thingscon",
// "online"); no choice of places then. Shown even while it has no cards yet.
const ONE = /^[a-z0-9-]{1,32}$/.test(P0.get("place") || "") ? P0.get("place") : null;
let place = ONE || (mine.size ? "online" : null);

function show() {
  const live = PLACES.slice(1).filter(p => p.cards.length);
  const fixed = ONE && PLACES.some(p => p.k === ONE);
  if (fixed) place = ONE;
  else if (!place || !PLACES.find(p => p.k === place)?.cards.length) place = live.length > 1 ? "all" : live[0]?.k || "all";
  const P = PLACES.find(p => p.k === place);

  // the places line: hidden while there is only one place to show, or one was asked for
  const nav = $("places");
  nav.textContent = "";
  nav.hidden = fixed || live.length < 2;
  if (!fixed && live.length > 1) [PLACES[0], ...live].forEach(p => {
    const b = el("button", "", p.name);
    b.type = "button";
    b.setAttribute("aria-pressed", p.k === place ? "true" : "false");
    b.addEventListener("click", () => { place = p.k; show(); });
    nav.append(b);
  });
  $("detail").textContent = detail(P);
  if (talk.withheld && (P.k === "all" || P.k === "online"))
    $("detail").textContent += " · " + talk.withheld + " more online " + (talk.withheld === 1 ? "answer" : "answers") + " counted but not shown, as their visitors chose";
  // conversations: reported afterwards, and cards linked on connect/ (a line between them below)
  if (talk.conversations) $("detail").textContent += " · " + talk.conversations + (talk.conversations === 1 ? " conversation" : " conversations");

  // the feeling row shows once a card has a feeling (the pilot cards asked the years instead)
  $("key").replaceChildren(keyline({ mine: ownCards(P.cards, yours).length > 0 }));
  $("field").replaceChildren(P.cards.length
    ? distribution(P.cards, { mine: yours, fresh: mine, links: talk.links, colours })
    : el("p", "muted", "No cards yet."));
  grid(P);
  words(P);
}

// ---- what people wrote: only the lines Maks approved (review.html) ------------------------
function words(P) {
  const list = [
    ...P.cards.filter(c => c.because).map(c => ({ text: c.because, who: label(c) })),
    ...(P.k === "all" || P.feed ? talk.words.map(w => ({ text: w.text, who: "After a conversation" })) : [])
  ];
  $("words").hidden = !list.length;
  $("wordlist").replaceChildren(...list.map(w => { const li = el("li"); li.append(el("q", "", w.text), el("span", "muted", " · " + w.who)); return li; }));
}

// ---- the cards themselves, each drawn from its dots ---------------------------------------
const said = c => (c.comments ? " · " + c.comments + (c.comments === 1 ? " comment" : " comments") : "");
function grid(P) {
  const box = $("grid");
  box.textContent = "";
  // no text under the charts or above the cards (Maks, 11 Dec: "remove text under charts on the wall, and
  // text under 'the cards themselves'"); a card's own view still says where it is from
  // the phone's own card first, in its sticker colours (Maks, 11 Dec: "when I am logged in, my card shown
  // in color as first on the wall source")
  const first = P.cards.filter(c => yours.has(c.id)), rest = P.cards.filter(c => !yours.has(c.id));
  [...first, ...rest].forEach(c => {
    const b = el("button", "cardtile" + (yours.has(c.id) ? " cardtile--yours" : ""));
    b.type = "button";
    const own = yours.has(c.id) ? " · yours" : "";
    b.append(cardRows(c, { small: true, ...after(c), ...(colours.has(c.id) ? { colours: colours.get(c.id) } : {}) }));
    b.append(el("span", "cardtile__label", label(c) + own + said(c)));
    b.setAttribute("aria-label", "Open card: " + label(c) + own + said(c));
    b.addEventListener("click", () => open(c));
    box.append(b);
  });
}
// after a conversation: rings on the card's dots, and where they are now (connect/, /talk/summary)
const after = c => (talk.moved.has(c.id) ? { moved: true, now: talk.nowOf.get(c.id) } : {});

const stackOf = (...kids) => { const s = el("div", "stack stack--s"); s.append(...kids); return s; };

// ---- one card: the dots as read, the text the booth makes of them, and a comment --------
const dialog = $("card");
function open(c) {
  dialog.textContent = "";
  const close = el("button", "btn btn--plain btn--s", "Close");
  close.type = "button";
  close.addEventListener("click", () => dialog.close());

  const head = el("div", "dialog-head");
  const t = el("div", "stack stack--s");
  // the title is the card's number, the interpretation under it (Maks, 11 Dec: "I liked more when
  // title was just number and interpretation below")
  const h = el("h2", "big big--s", label(c));
  h.id = "card-title";
  // the date line: the pilot's date, or the booth's event and date ("ThingsCon, 11 Dec 2026")
  const at = placeFor(c);
  const when = !at || at.k === "online" ? "" : " · " + (at.pilot ? [at.date] : [(at.where || "").split(",")[0], at.date]).filter(Boolean).join(", ");
  const line = [yours.has(c.id) ? "Yours" : "", when.replace(/^ · /, "")].filter(Boolean).join(" · ");
  t.append(...(line ? [el("div", "kicker", line)] : []), h, reading(c, "How this prediction might be interpreted"));
  head.append(t, close);

  const body = el("div", "cardview cardview--nophoto");
  const read = el("div", "stack");
  const notes = el("div", "stack stack--s");
  if (c.source === "rotterdam" || c.source === "booth") {
    if (c.source === "rotterdam") notes.append(el("p", "muted", "This card answered the earlier question wording on 2 Dec. It is shown on the statements for demonstration: a dot keeps its place, because each statement names what the right end meant then."));
    if (c.years) notes.append(el("p", "muted", "This card asked the years instead of the last row: " + c.years + " years."));
  }
  if (c.because) notes.append(el("p", "", "“" + c.because + "”"));
  if (talk.moved.has(c.id)) notes.append(el("p", "muted", "After a conversation, its visitor moved some dots: the rings show where they were, the dotted lines where they are now."));
  const met = talk.links.filter(l => l.includes(c.id)).map(l => PLACES[0].cards.find(x => x.id === (l[0] === c.id ? l[1] : l[0]))).filter(Boolean);
  if (met.length) notes.append(el("p", "muted", "Talked with " + met.map(label).join(", ") + ": their holders connected the two cards."));
  read.append(notes, cardRows(c, { ...after(c), ...(colours.has(c.id) ? { colours: colours.get(c.id) } : {}) }));
  // how the card compares to its room, under the card (Maks, 11 Dec: "move comparison to room below")
  const r = roomFor(c, PLACES);
  if (r) read.append(stackOf(el("div", "kicker", r.where ? "Next to the other cards from " + r.where : "Next to the other cards"),
    el("p", "", r.said.join(" ")), el("p", "muted small", r.scale)));
  read.append(commentBox(c));
  body.append(read);
  dialog.append(head, body);
  dialog.showModal();
  dialog.scrollTop = 0;
}
dialog.addEventListener("click", e => { if (e.target === dialog) dialog.close(); });

const ownColours = !API || !held?.token ? Promise.resolve() : fetch(API + "/talk/mine", { cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", headers: { "X-Card-Token": held.token } })
  .then(r => (r.ok ? r.json() : null))
  .then(d => { if (d?.colours && held.card?.id) colours.set(held.card.id, { today: d.colours.today.map(plain), prediction: d.colours.prediction.map(plain), feel: d.colours.feel ? plain(d.colours.feel) : null }); })
  .catch(() => {});

Promise.all([loadCards([...mine][0]), ownColours]).then(() => {
  show();
  // ?card=<id>: one card opened from elsewhere (the project page's row of cards), over the cards themselves
  const want = P0.get("card"), c = want && PLACES[0].cards.find(x => x.id === want);
  if (c) { $("cards").scrollIntoView(); open(c); }
});

// ---- the comments the card's holder wrote on it (connect/), once Maks approved them (review.html):
// public on the card since 10 Dec (Maks: "let me approve the messages, but those should show in public
// in card page"). Only a card's holder can write one, so the wall has no form any more.
function commentBox(c) {
  const box = el("div", "stack stack--s");
  box.append(el("div", "kicker", "Comments"));
  if (c.said?.length) {
    const ul = el("ul", "words");
    c.said.forEach(m => { const li = el("li"); li.append(el("q", "", m.text)); ul.append(li); });
    box.append(ul);
  } else box.append(el("p", "muted", "None yet. Only the card's holder can comment on it, on the card's own page."));
  return box;
}
