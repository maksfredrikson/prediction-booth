// Shared by every page: the light/dark switch and the offline cache.
// The site is dark by default; the small dot in the navigation switches to light and back.
import { BOOTH } from "./content.js";
import { API } from "../talk/config.js";

// The country and the question line live in the content file only; static pages get them here.
document.querySelectorAll("[data-place]").forEach(n => { n.textContent = BOOTH.place; });
document.querySelectorAll("[data-line]").forEach(n => { n.textContent = BOOTH.line; });

const root = document.documentElement;

// Connect as a plus sticker; once this phone holds a card, a check mark (Maks, 11 Dec: "replace + with
// check mark once logged in"). It still opens connect/, which opens the card.
// Connected with one card or more, the sticker shows how many instead (Maks, 11 Dec: "when card connected
// to more than 0 cards, show number in connect circle"). The count is kept on the phone
// (talking-systems-links, also written by connect/) and asked again at most once a minute.
const LINKS = "talking-systems-links";
const paint = n => document.querySelectorAll("a.add").forEach(a => {
  a.classList.add("add--done");
  a.classList.toggle("add--n", n > 0);
  a.dataset.n = n > 0 ? String(n) : "";
  const t = n > 0 ? "Your card · connected with " + n + (n === 1 ? " card" : " cards") : "Your card";
  a.setAttribute("aria-label", t); a.title = t;
});
try {
  const token = JSON.parse(localStorage.getItem("talking-systems-card") || "null")?.token;
  if (token && document.querySelector("a.add")) {
    const kept = JSON.parse(localStorage.getItem(LINKS) || "null");
    paint(kept?.n || 0);
    if (API && !(kept && Date.now() - kept.at < 60000)) {
      fetch(API + "/talk/mine", { cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", headers: { "X-Card-Token": token } })
        .then(r => (r.ok ? r.json() : null))
        .then(d => { if (!d) return; const n = (d.links || []).length; localStorage.setItem(LINKS, JSON.stringify({ n, at: Date.now() })); paint(n); })
        .catch(() => {});
    }
  }
} catch (e) {}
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

// The dot of the page you are on, and the dot of the place chosen on the wall, each take a sticker colour,
// never white: red, yellow, green, blue. Each moves on to its next colour when it is clicked through, on
// its own (10 Dec, Maks: "Make two dots change colors independently"). The phone remembers where each is in
// its round, so the next page carries on from there. The place dot starts two colours further on.
const PICKS = ["#e8483b", "#f4c22f", "#3cae5c", "#3b80db"];
const dots = [
  { sel: ".side nav a", v: "--pick-nav", key: "talking-systems-pick", at: 0 },
  { sel: ".places button", v: "--pick-place", key: "talking-systems-pick-place", at: 2 }
];
for (const d of dots) {
  try { const v = localStorage.getItem(d.key); if (v !== null) d.at = (parseInt(v, 10) || 0) % PICKS.length; } catch (e) {}
  root.style.setProperty(d.v, PICKS[d.at]);
}
document.addEventListener("click", e => {
  for (const d of dots) {
    if (!e.target.closest(d.sel)) continue;
    d.at = (d.at + 1) % PICKS.length;
    try { localStorage.setItem(d.key, String(d.at)); } catch (e) {}
    root.style.setProperty(d.v, PICKS[d.at]);
  }
}, true);   // capture: the wall redraws its place buttons on click, so look before it does

// one offline cache for the whole site, at its root (sw.js), whichever page registers it
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register(new URL("../../sw.js", import.meta.url), { scope: new URL("../../", import.meta.url).pathname }).catch(() => {});
}
