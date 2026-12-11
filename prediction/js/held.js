// The card this phone holds (connect/ keeps {token, card, now} in localStorage) and its sticker colours.
// The colours are each card's key, so the site never shows them, except to the phone holding the card:
// /talk/mine sends them with the card's key only (Maks, 11 Dec: "I should see my card in color once
// logged in"). Used by the card page (connect.js), the wall (wallsite.js) and the home page.
import { API } from "../talk/config.js";

const plain = v => String(v || "").replace("inside ", "").trim();
export const tidy = k => (k ? { today: (k.today || []).map(plain), prediction: (k.prediction || []).map(plain), feel: k.feel ? plain(k.feel) : null } : null);

export function heldCard() {
  try { const v = JSON.parse(localStorage.getItem("talking-systems-card") || "null"); return v && typeof v.token === "string" ? v : null; } catch (e) { return null; }
}

// -> {id, colours} or null
export function heldColours() {
  const h = heldCard();
  if (!API || !h?.card?.id) return Promise.resolve(null);
  return fetch(API + "/talk/mine", { cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", headers: { "X-Card-Token": h.token } })
    .then(r => (r.ok ? r.json() : null))
    .then(d => (d?.colours ? { id: h.card.id, colours: tidy(d.colours) } : null))
    .catch(() => null);
}
