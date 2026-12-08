// The places the booth has been (8 Dec), from cards/places.json: the site wall (cards.js), the
// projector (wall.js) and connect/ read it. To add a place, add it there (README, "Add a location").
// If the file does not answer, the booth's own place still works: FALLBACK is ThingsCon.
const FILE = new URL("../cards/places.json", import.meta.url);
const FALLBACK = { default: "thingscon", places: [
  { key: "thingscon", name: "Amsterdam", where: "ThingsCon, Amsterdam", date: "11 Dec 2026", file: "thingscon.json", feed: true }
] };

let loaded = null;
export function loadPlaces() {
  loaded ??= fetch(FILE, { cache: "no-cache" }).then(r => (r.ok ? r.json() : FALLBACK)).catch(() => FALLBACK)
    .then(d => {
      const places = (Array.isArray(d.places) ? d.places : FALLBACK.places).filter(p => p && /^[a-z0-9-]{1,32}$/.test(p.key || ""));
      return { default: places.some(p => p.key === d.default) ? d.default : places.find(p => p.feed)?.key || "thingscon", places };
    });
  return loaded;
}

// which place a booth card belongs to: its own key, or the default for cards scanned before places
export const placeKey = (c, places) => c.place || places.default;
// a booth card's name: the place's short name and its number ("Amsterdam 007")
export const placeName = (key, places) => places.places.find(p => p.key === key)?.name || "Amsterdam";
