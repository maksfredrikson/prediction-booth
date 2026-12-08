// Every card the website knows, by place. Used by the wall page (wallsite.js) and the project page (index.html).
// The places come from cards/places.json (8 Dec; js/places.js): each place's exported cards file, and
// for a place whose cards arrive live ("feed"), the booth cards the talk server has for it.
//   Rotterdam: the class pilot's paper cards (2 Dec 2026), as the card reader read them: cards/rotterdam.json.
//              No photos and no sticker colours on the site since 7 Dec: the colours are each card's key.
//   Amsterdam: the cards scanned at the ThingsCon booth (11 Dec 2026): cards/thingscon.json, written
//              after the event from the booth's scans by tools/export-booth.py (README, "From the
//              booth to the site"). The same format as the card reader's live feed (scans.json).
//   Online:    the answers given on this site: GET /talk/cards, the site's own Netlify function
//              (netlify/functions/talk.mjs; talk/config.js says when it is there). The same feed
//              carries the booth's cards, pushed by the card reader as they are scanned, each with its
//              place key, so they show here at once; the exported file is the fallback.
// Paths are relative to this file, so the project page one folder up can use it too.
import { API } from "../talk/config.js";
import { loadPlaces, placeKey, placeName } from "./places.js";

const HOME = new URL("../", import.meta.url);   // prediction/
// [All, one per place in cards/places.json, Online]; filled by loadCards()
export const PLACES = [{ k: "all", name: "All", cards: [] }];
const ONLINE = { k: "online", name: "Online", cards: [], what: "Online, answered on this site" };
let known = { default: "thingscon", places: [] };
export const talk = { withheld: 0, moved: new Set(), nowOf: new Map(), conversations: 0, words: [], live: false, links: [] };

const json = async (url, opt) => { const r = await fetch(url, opt); if (!r.ok) throw new Error(r.status); return r.json(); };
const okCard = c => c && Array.isArray(c.today) && Array.isArray(c.prediction) && !c.deleted;
const placeOf = p => ({ k: p.key, name: p.name, where: p.where, date: p.date, feed: !!p.feed, pilot: !!p.pilot, cards: [],
  what: [p.where, p.date, p.feed ? "scanned at the booth" : ""].filter(Boolean).join(", ") });

// bust: a card just added on this device (?mine=) asks past the 10 s the CDN keeps the feed
export async function loadCards(bust) {
  known = await loadPlaces();
  const here = known.places.map(placeOf);
  PLACES.splice(1, PLACES.length, ...here, ONLINE);
  const files = await Promise.allSettled(known.places.map(p => (p.file ? json(new URL("cards/" + p.file, HOME)) : Promise.resolve({ cards: [] }))));
  here.forEach((P, i) => {
    const got = files[i].status === "fulfilled" ? (files[i].value.cards || []).filter(okCard) : [];
    // the pilot's file carries its own source ("rotterdam"); every other place's cards are booth cards
    P.cards = P.pilot ? got : got.map(c => ({ ...c, source: "booth", place: c.place || P.k }));
  });
  ONLINE.cards = [];
  if (API) {
    const opt = { credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" };
    try {
      const d = await json(API + "/talk/cards" + (bust ? "?t=" + encodeURIComponent(bust) : ""), opt);
      talk.live = true;
      const live = (d.cards || []).filter(okCard);
      // the server's booth cards are the same scans as the exported files (same ids): the server wins
      const ids = new Set(live.map(c => c.id));
      for (const P of here) P.cards = P.cards.filter(c => !ids.has(c.id));
      for (const c of live.filter(c => c.source === "booth")) {
        const k = placeKey(c, known);
        let P = here.find(p => p.k === k);
        // a place the file does not list yet: shown under its key until it is added
        if (!P) { P = placeOf({ key: k, name: k, where: k, feed: true }); here.push(P); PLACES.splice(PLACES.length - 1, 0, P); }
        P.cards.push({ ...c, place: k });
      }
      ONLINE.cards = live.filter(c => c.source === "online");
      talk.withheld = Number.isInteger(d.withheld) ? d.withheld : 0;
      // cards linked on connect/ (8 Dec): [[id, id]]
      talk.links = (d.links || []).filter(l => l && l.a && l.b).map(l => [l.a, l.b]);
      // approved comments on the pilot cards (the others carry their count themselves)
      for (const P of here.filter(p => p.pilot)) for (const c of P.cards) c.comments = Number(d.comments?.[c.id]) || 0;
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

// the place a card belongs to (its entry in PLACES), and its date line ("ThingsCon, 11 Dec 2026")
export const placeFor = c => (c.source === "online" ? ONLINE : PLACES.slice(1).find(p => p.cards.includes(c)) || null);

// a card's name on the site: its place and its number
const pad3 = n => String(n).padStart(3, "0");
// test cards (ids test-1, test-2, ...; pushed by hand to try the whole flow, deleted before the booth)
export const label = c => (/^test-/.test(c.id || "") ? "Test card " + (c.no ?? "")
  : c.source === "rotterdam" ? "Rotterdam " + c.no
  : c.source === "online" ? "Online " + pad3(c.no || 0)
  : placeName(placeKey(c, known), known) + " " + pad3(c.no || 0));

// the wall's detail line: place · date · how many cards
export const count = n => n + (n === 1 ? " card" : " cards");
export function detail(P) {
  const live = PLACES.slice(1).filter(p => p.cards.length);
  if (P.k !== "all") return P.what + " · " + count(P.cards.length);
  const names = live.map(p => (p.k === "online" ? "online" : p.name));
  const list = names.length > 1 ? names.slice(0, -1).join(", ") + " and " + names.at(-1) : names[0] || "";
  return "The Netherlands" + (list ? " · " + list : "") + " · " + count(P.cards.length);
}
