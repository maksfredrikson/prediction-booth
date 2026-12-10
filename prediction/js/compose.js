// The scenario text. Nothing is generated and there is no network call: the text is assembled from content.js.
// Logic taken from the first prototype (narrative.html). Since 8 Dec (the statements card) today and the
// prediction say each statement back with its level ("Today you somewhat agree that ..."); the step
// sentences of 26 Nov no longer print, because they do not all read right next to a statement. The price
// lines (toLeft / toRight) stay: right still means the same thing.
// Marks are step numbers 1 to 5, as printed on the paper card.
import { BOOTH as B, level } from "./content.js";

// Steps are joined with semicolons, so a semicolon inside a step becomes a comma here.
export const list = raw => {
  const parts = raw.map(p => p.replace(/;/g, ","));
  return parts.length === 1 ? parts[0] : parts.slice(0, -1).join("; ") + "; and " + parts[parts.length - 1];
};

// s = { today: [1-5 x4], prediction: [1-5 x4], feel: 1-5, how they feel about it, 1 = worried, 5 = hopeful }
export function compose(s) {
  const step = (a, v) => level(v, B.axes[a].q);
  const today = "Today you " + list(s.today.map((v, a) => step(a, v))) + ".";

  const moved = s.prediction.map((v, a) => ({ a, d: v - s.today[a] })).filter(m => m.d !== 0);
  if (moved.length === 0) {
    return {
      today,
      prediction: "You predict that it stays exactly as it is.",
      priceLead: "",
      price: "If nothing moves, something is holding it in place. What is?"
    };
  }
  const where = list(moved.map(m => step(m.a, s.prediction[m.a])));
  const rest = moved.length < B.axes.length ? " The rest stays as you see it now." : "";
  const prediction = B.predict.replace("{where}", where) + rest;

  const far = Math.max(...moved.map(m => Math.abs(m.d)));
  const prices = moved.filter(m => Math.abs(m.d) === far).slice(0, 2)
    .map(m => (m.d < 0 ? B.axes[m.a].toLeft : B.axes[m.a].toRight));
  return { today, prediction, priceLead: "The trade-off of that move:", price: prices.join(" ") };
}

// A card's name is generated, not typed: the first clause of the trade-off of its biggest move ("price" until 10 Dec).
export function titleOf(s) {
  const c = compose(s);
  return c.priceLead ? c.price.split(/[:,.]/)[0].trim() : "Nothing moves";
}

// How far each question moved, as signed steps: [+3, +2, 0, +2]
export const moves = s => s.prediction.map((v, a) => v - s.today[a]);

export const asText = c => [c.today, c.prediction, (c.priceLead ? c.priceLead + " " : "") + c.price].join("\n");

export const complete = s =>
  s.today.every(v => v >= 1 && v <= B.steps) && s.prediction.every(v => v >= 1 && v <= B.steps) && s.feel >= 1 && s.feel <= B.feel.stops;
