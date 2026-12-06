// Dots: big halftone dot = today (the big sticker), small solid dot on top = prediction
// (the small sticker). Used by the scale and by the labelled pattern.
import { BOOTH as B } from "./content.js";

export const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

export const rowNames = [...B.axes.map(a => a.q), B.feel.q];

export function dot(isToday, isPred) {
  const d = el("span", "dot" + (isToday ? " is-today" : "") + (isPred ? " is-pred" : ""));
  d.append(el("i", "b"), el("i", "t"), el("i", "p"));
  return d;
}

// the step numbers of a question: "1" to "5"
// The feeling has words on its two ends only: "worried" on stop 1, "hopeful" on the last.
export const feelEnd = i => (i === 1 ? B.feel.l : i === B.feel.stops ? B.feel.r : "");
export const STEP_LABELS = Array.from({ length: B.steps }, (_, i) => String(i + 1));

export function legend() {
  const l = el("div", "legend");
  const a = el("span"); a.append(el("i", "key key--today"), document.createTextNode("today"));
  const b = el("span"); b.append(el("i", "key key--pred"), document.createTextNode("prediction"));
  l.append(a, b);
  return l;
}
