// Scenarios: the ready-made predictions from content.js, laid out as cards (7 Dec): each a drawing
// of its dots, as on the paper card (js/hist.js), with its name. A card opens to its text and to its
// dots on the four questions. Two come from the zine; three are the edges and the middle of the
// scale. Nobody gave these answers: they have a prediction (the small dot) and no "today".
import { BOOTH as B, level } from "./content.js";
import { list } from "./compose.js";
import { el } from "./dots.js";
import { cardRows } from "./hist.js";

const grid = document.getElementById("scenarios");
const dialog = document.getElementById("scenario");
// the zine's scenarios first, then the edges and the middle
const order = B.presets.map((_, k) => k).sort((a, b) => (B.presets[b].src === "zine") - (B.presets[a].src === "zine"));
const cardOf = k => ({ id: "scenario-" + k, today: B.axes.map(() => null), prediction: B.presets[k].pred, feel: null });
const kind = pr => (pr.src === "zine" ? "From the zine" : "A point on the scale");

function open(k) {
  const pr = B.presets[k];
  dialog.textContent = "";
  const close = el("button", "btn btn--plain btn--s", "Close");
  close.type = "button";
  close.addEventListener("click", () => dialog.close());
  const head = el("div", "dialog-head");
  const t = el("div", "stack stack--s");
  const h = el("h2", "big big--s", pr.name);
  h.id = "scenario-title";
  t.append(el("div", "kicker", kind(pr)), h);
  head.append(t, close);

  const body = el("div", "cardview");
  const read = el("div", "stack");
  const words = el("div", "stack stack--s text");
  if (pr.text) words.append(el("p", "muted", pr.text));
  words.append(el("p", "lead", "On the statements it would " + list(pr.pred.map((v, a) => level(v, B.axes[a].q))) + "."));
  read.append(words, cardRows(cardOf(k), { feel: false }));
  body.append(read);
  dialog.append(head, body);
  dialog.showModal();
  dialog.scrollTop = 0;
  history.replaceState(null, "", "#" + (k + 1));
}
dialog.addEventListener("click", e => { if (e.target === dialog) dialog.close(); });
dialog.addEventListener("close", () => history.replaceState(null, "", location.pathname + location.search));

order.forEach(k => {
  const pr = B.presets[k];
  const b = el("button", "cardtile cardtile--titled");
  b.type = "button";
  const head = el("span", "cardtile__head");
  head.append(el("span", "kicker", kind(pr)), el("span", "cardtile__title", pr.name));
  b.append(cardRows(cardOf(k), { small: true, feel: false }), head);
  b.setAttribute("aria-label", "Open scenario: " + pr.name);
  b.addEventListener("click", () => open(k));
  grid.append(b);
});

// scenarios.html#3 opens the third ready-made answer of the content file
const fromHash = parseInt(location.hash.slice(1), 10) - 1;
if (B.presets[fromHash]) open(fromHash);
