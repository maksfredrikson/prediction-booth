// Every card the website knows, by place. Used by the wall page (wallsite.js) and the project page (index.html).
//   Rotterdam: the class pilot's paper cards (2 Dec 2026), as the card reader read them: cards/rotterdam.json.
//              No photos and no sticker colours on the site since 7 Dec: the colours are each card's key.
//   Amsterdam: the cards scanned at the ThingsCon booth (11 Dec 2026): cards/thingscon.json, written
//              after the event from the booth's scans by tools/export-booth.py (README, "From the
//              booth to the site"). The same format as the card reader's live feed (scans.json).
//   Online:    the answers given on this site: GET /talk/cards, the site's own Netlify function
//              (netlify/functions/talk.mjs; talk/config.js says when it is there). The same feed
//              carries the booth's cards, pushed by the card reader as they are scanned, so they show
//              here at once; the exported file is the fallback when the feed does not answer.
// Paths are relative to this file, so the project page one folder up can use it too.
import { API } from "../talk/config.js";

const HOME = new URL("../", import.meta.url);   // prediction/
export const PLACES = [
  { k: "all", name: "All", cards: [] },
  { k: "rotterdam", name: "Rotterdam", cards: [], what: "Rotterdam, class pilot, 2 Dec 2026" },
  { k: "booth", name: "Amsterdam", cards: [], what: "ThingsCon, Amsterdam, 11 Dec 2026, scanned at the booth" },
  { k: "online", name: "Online", cards: [], what: "Online, answered on this site" }
];
export const talk = { withheld: 0, moved: new Set(), nowOf: new Map(), conversations: 0, words: [], live: false, links: [] };

const json = async (url, opt) => { const r = await fetch(url, opt); if (!r.ok) throw new Error(r.status); return r.json(); };
const okCard = c => c && Array.isArray(c.today) && Array.isArray(c.prediction) && !c.deleted;

// bust: a card just added on this device (?mine=) asks past the 10 s the CDN keeps the feed
export async function loadCards(bust) {
  const [rot, booth] = await Promise.allSettled([
    json(new URL("cards/rotterdam.json", HOME)),
    json(new URL("cards/thingscon.json", HOME))
  ]);
  PLACES[1].cards = rot.status === "fulfilled" ? rot.value.cards.filter(okCard) : [];
  PLACES[2].cards = booth.status === "fulfilled" ? (booth.value.cards || []).filter(okCard).map(c => ({ ...c, source: "booth" })) : [];
  if (API) {
    const opt = { credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" };
    try {
      const d = await json(API + "/talk/cards" + (bust ? "?t=" + encodeURIComponent(bust) : ""), opt);
      talk.live = true;
      const live = (d.cards || []).filter(okCard);
      // the server's booth cards are the same scans as the exported file (same ids): the server wins
      const ids = new Set(live.map(c => c.id));
      PLACES[2].cards = [...PLACES[2].cards.filter(c => !ids.has(c.id)), ...live.filter(c => c.source === "booth")];
      PLACES[3].cards = live.filter(c => c.source === "online");
      talk.withheld = Number.isInteger(d.withheld) ? d.withheld : 0;
      // cards linked on connect/ (8 Dec): [[id, id]]
      talk.links = (d.links || []).filter(l => l && l.a && l.b).map(l => [l.a, l.b]);
      // approved comments on the pilot cards (the others carry their count themselves)
      for (const c of PLACES[1].cards) c.comments = Number(d.comments?.[c.id]) || 0;
    } catch (e) { /* the server is down: the files still show */ }
    try {
      // conversations reported afterwards: which cards moved, and where their dots are now
      const t = await json(API + "/talk/summary", opt);
      talk.conversations = Number(t.conversations) || 0;
      talk.words = Array.isArray(t.words) ? t.words.filter(w => w && typeof w.text === "string") : [];
      talk.moved = new Set(t.moved_cards || []);
      for (const [id, v] of Object.entries(t.cards || {})) {
        if (v?.moved) talk.moved.add(id);
        if (v?.now) talk.nowOf.set(id, v.now);
      }
    } catch (e) { /* no counter, no rings */ }
  }
  PLACES[0].cards = PLACES.slice(1).flatMap(p => p.cards);
  return PLACES;
}

// a card's name on the site: its place and its number
const pad3 = n => String(n).padStart(3, "0");
// test cards (ids test-1, test-2, ...; pushed by hand to try the whole flow, deleted before the booth)
export const label = c => (/^test-/.test(c.id || "") ? "Test card " + (c.no ?? "")
  : c.source === "rotterdam" ? "Rotterdam " + c.no
  : c.source === "online" ? "Online " + pad3(c.no || 0)
  : "Amsterdam " + pad3(c.no || 0));

// the wall's detail line: place · date · how many cards
export const count = n => n + (n === 1 ? " card" : " cards");
export function detail(P) {
  const live = PLACES.slice(1).filter(p => p.cards.length);
  if (P.k !== "all") return P.what + " · " + count(P.cards.length);
  const names = live.map(p => (p.k === "online" ? "online" : p.name));
  const list = names.length > 1 ? names.slice(0, -1).join(", ") + " and " + names.at(-1) : names[0] || "";
  return "The Netherlands" + (list ? " · " + list : "") + " · " + count(P.cards.length);
}
