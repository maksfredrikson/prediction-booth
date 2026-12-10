// Shared by every page: the light/dark switch and the offline cache.
// The site is dark by default; the small dot in the navigation switches to light and back.
import { BOOTH } from "./content.js";

// The country and the question line live in the content file only; static pages get them here.
document.querySelectorAll("[data-place]").forEach(n => { n.textContent = BOOTH.place; });
document.querySelectorAll("[data-line]").forEach(n => { n.textContent = BOOTH.line; });

const root = document.documentElement;
const btn = document.querySelector(".theme");
const light = () => root.dataset.theme === "light";
const label = () => { if (btn) btn.setAttribute("aria-label", light() ? "Switch to dark" : "Switch to light"); };
if (btn) {
  btn.addEventListener("click", () => {
    if (light()) delete root.dataset.theme; else root.dataset.theme = "light";
    try { localStorage.setItem("prediction-booth-theme", light() ? "light" : "dark"); } catch (e) {}
    label();
  });
  label();
}

// The dot of the page you are on (and of the place chosen on the wall) takes a sticker colour, never
// white: red, yellow, green, blue, the next one each time you click through the navigation or the places
// (10 Dec, Maks). The phone remembers where in the round it is, so the next page carries on from there.
const PICKS = ["#e8483b", "#f4c22f", "#3cae5c", "#3b80db"], PICK = "talking-systems-pick";
let pick = 0;
try { pick = (parseInt(localStorage.getItem(PICK), 10) || 0) % PICKS.length; } catch (e) {}
const paint = () => root.style.setProperty("--pick", PICKS[pick]);
paint();
document.addEventListener("click", e => {
  if (!e.target.closest(".side nav a, .places button")) return;
  pick = (pick + 1) % PICKS.length;
  try { localStorage.setItem(PICK, String(pick)); } catch (e) {}
  paint();
}, true);   // capture: the wall redraws its place buttons on click, so look before it does

// one offline cache for the whole site, at its root (sw.js), whichever page registers it
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register(new URL("../../sw.js", import.meta.url), { scope: new URL("../../", import.meta.url).pathname }).catch(() => {});
}
