// The wall on the website (wall.html opened on talking.systems): the same cards as on the projected
// wall, drawn for a page (js/hist.js, since 7 Dec: one block per card stacked on each of the five
// steps, the prediction above the line and today below it, in one ink), in the site's frame, chosen
// by place (● ○, as the wall's ⋯ menu), then the cards themselves as the source: each card a small
// drawing of its dots, as on the paper card (no photos and no sticker colours since 7 Dec: the
// colours are each card's key on connect/). Open a card to read it and to leave a comment for
// whoever filled it in; Maks approves each comment (review.html) before it reaches them. Replaces
// the old Explore part of the booth's page (7 Dec).
import { compose, titleOf } from "./compose.js";
import { el } from "./dots.js";
import { distribution, cardRows, keyline, ownCards } from "./hist.js";
import { PLACES, talk, loadCards, detail, label, placeFor } from "./cards.js";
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
try { const id = JSON.parse(localStorage.getItem("talking-systems-card") || "null")?.card?.id; if (id) yours.add(id); } catch (e) {}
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
    ? distribution(P.cards, { mine: yours, fresh: mine, links: talk.links })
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
  const rot = P.cards.some(c => c.source === "rotterdam");
  // one line per booth place shown: "The Amsterdam cards were scanned at the booth at ThingsCon, 11 Dec 2026."
  const booths = PLACES.slice(1).filter(p => !p.pilot && p.k !== "online" && p.cards.length && P.cards.some(c => p.cards.includes(c)));
  $("cards-note").textContent = (rot ? "8 cards from a class pilot in Rotterdam, 2 Dec, answered on the earlier question wording and shown here on the statements for demonstration. " : "")
    + booths.map(p => "The " + p.name + " cards were scanned at the booth at " + [(p.where || "").split(",")[0], p.date].filter(Boolean).join(", ") + ". ").join("")
    + "Open a card to read it, or to leave a comment for whoever filled it in.";
  P.cards.forEach(c => {
    const b = el("button", "cardtile");
    b.type = "button";
    const own = yours.has(c.id) ? " · yours" : "";
    b.append(cardRows(c, { small: true, ...after(c) }));
    b.append(el("span", "cardtile__label", label(c) + own + said(c)));
    b.setAttribute("aria-label", "Open card: " + label(c) + own + said(c));
    b.addEventListener("click", () => open(c));
    box.append(b);
  });
}
// after a conversation: rings on the card's dots, and where they are now (connect/, /talk/summary)
const after = c => (talk.moved.has(c.id) ? { moved: true, now: talk.nowOf.get(c.id) } : {});

// ---- one card: the dots as read, the text the booth makes of them, and a comment --------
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
  // the date line: the pilot's date, or the booth's event and date ("ThingsCon, 11 Dec 2026")
  const at = placeFor(c);
  const when = !at || at.k === "online" ? "" : " · " + (at.pilot ? [at.date] : [(at.where || "").split(",")[0], at.date]).filter(Boolean).join(", ");
  t.append(el("div", "kicker", label(c) + (yours.has(c.id) ? " · yours" : "") + when), h);
  head.append(t, close);

  const body = el("div", "cardview cardview--nophoto");
  const read = el("div", "stack");
  const notes = el("div", "stack stack--s");
  if (c.source === "rotterdam" || c.source === "booth") {
    notes.append(el("p", "muted", "As read by the card reader" + (c.unsure?.length ? ". It was unsure about " + c.unsure.map(q => "question " + q.slice(1)).join(", ") + "." : ".")));
    if (c.source === "rotterdam") notes.append(el("p", "muted", "This card answered the earlier question wording on 2 Dec. It is shown on the statements for demonstration: a dot keeps its place, because each statement names what the right end meant then."));
    if (c.years) notes.append(el("p", "muted", "This card asked the years instead of the last row: " + c.years + " years."));
  }
  if (c.because) notes.append(el("p", "", "“" + c.because + "”"));
  if (talk.moved.has(c.id)) notes.append(el("p", "muted", "After a conversation, its visitor moved some dots: the rings show where they were, the dotted lines where they are now."));
  const met = talk.links.filter(l => l.includes(c.id)).map(l => PLACES[0].cards.find(x => x.id === (l[0] === c.id ? l[1] : l[0]))).filter(Boolean);
  if (met.length) notes.append(el("p", "muted", "Talked with " + met.map(label).join(", ") + ": their holders connected the two cards."));
  read.append(notes, cardRows(c, after(c)));
  const text = compose(c);
  const words = el("div", "stack stack--s text");
  words.append(el("div", "kicker", "What the booth makes of it"), el("p", "", text.today), el("p", "", text.prediction),
    el("p", "", (text.priceLead ? text.priceLead + " " : "") + text.price));
  read.append(words, commentBox(c));
  body.append(read);
  dialog.append(head, body);
  dialog.showModal();
  dialog.scrollTop = 0;
}
dialog.addEventListener("click", e => { if (e.target === dialog) dialog.close(); });

loadCards([...mine][0]).then(() => {
  show();
  // ?card=<id>: one card opened from elsewhere (the project page's row of cards), over the cards themselves
  const want = P0.get("card"), c = want && PLACES[0].cards.find(x => x.id === want);
  if (c) { $("cards").scrollIntoView(); open(c); }
});

// ---- a comment for whoever filled in the card: held until Maks approves it (review.html), then
// only the card's holder reads it (connect/); the card here shows how many there are
function commentBox(c) {
  const box = el("div", "stack stack--s");
  box.append(el("div", "kicker", "Comments"),
    el("p", "muted", (c.comments ? said(c).slice(3).replace(/^./, m => m.toUpperCase()) + " so far. " : "")
      + "Only the person who filled in this card reads them, once Maks has read them first."));
  if (!API) return box;
  const form = el("form", "stack stack--s form");
  const id = "comment-" + c.id;
  const lab = el("label", "", "Leave a comment for them");
  lab.htmlFor = id;
  const ta = el("textarea");
  ta.id = id; ta.maxLength = 280; ta.rows = 3;
  const send = el("button", "btn btn--s", "Send");
  send.type = "submit";
  const msg = el("p", "note");
  msg.setAttribute("aria-live", "polite");
  const row = el("div", "actions");
  row.append(send);
  form.append(lab, ta, row, msg);
  form.addEventListener("submit", async e => {
    e.preventDefault();
    const text = ta.value.trim();
    if (!text) { msg.textContent = "Write something first."; return; }
    send.disabled = true; msg.textContent = "Sending...";
    try {
      const r = await fetch(API + "/talk/comment", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ card: c.id, text }),
        credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store"
      });
      if (r.status === 429) throw new Error("Many comments are coming in right now. Try again in a minute.");
      if (!r.ok) throw new Error("That did not work (the server answered " + r.status + "). Try again later.");
      ta.value = "";
      msg.textContent = "Sent. Maks reads it first; then it reaches whoever filled in this card.";
    } catch (err) { msg.textContent = err.message; }
    send.disabled = false;
  });
  box.append(form);
  return box;
}
