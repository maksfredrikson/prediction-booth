// How a prediction might be interpreted (compose.js), as a block: the trade-off of the biggest move
// first, then "Learn more" unfolds what the card says today and where it is going (Maks, 11 Dec: 'The
// trade-off of that move: make this the first thing in description, add "Learn more" to unfold rest').
// Used on the card page (connect.js), the wall's card view (wallsite.js), a trend (scenarios.js) and the
// survey's card (survey.js).
import { compose } from "./compose.js";
import { el } from "./dots.js";

export function reading(card, kicker, extra) {
  const t = compose(card);
  const box = el("div", "stack stack--s text reading");
  const more = el("div", "stack stack--s");
  more.append(el("p", "", t.today), el("p", "", t.prediction));
  more.hidden = true;
  const btn = el("button", "linkbtn", "Learn more");
  btn.type = "button";
  btn.setAttribute("aria-expanded", "false");
  btn.addEventListener("click", () => {
    more.hidden = !more.hidden;
    btn.textContent = more.hidden ? "Learn more" : "Show less";
    btn.setAttribute("aria-expanded", more.hidden ? "false" : "true");
  });
  const bar = el("div", "actions");
  bar.append(btn);
  box.append(el("div", "kicker", kicker), ...(extra ? [extra] : []), el("p", "", (t.priceLead ? t.priceLead + " " : "") + t.price), bar, more);
  return box;
}
