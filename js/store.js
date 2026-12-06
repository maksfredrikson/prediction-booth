// Answers stay in this browser (localStorage). Export and import as a JSON file.
// A card holds marks and words, never a name or contact detail.
import { BOOTH } from "./content.js";

// v5: the questions of 26 Nov (the second one is new). Cards from earlier versions live under
// older keys and are left alone, never mixed in. Each card carries its scale, the label of its
// feeling step and the list of questions it answered, so a file from an older version is refused
// on import. Cards from before 6 Dec answered the years instead of the feeling: they keep their
// years label and have no feeling.
const KEY = "prediction-booth-cards-v5";
const QUESTIONS = BOOTH.axes.map(a => a.id).join(",");
const oneOf = (v, set) => (set.options.some(o => o[0] === v) ? v : null);

const int17 = v => Number.isInteger(v) && v >= 1 && v <= BOOTH.steps;
const str = (v, max) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

// Returns a clean card, or null if the marks are not valid.
export function clean(c) {
  if (!c || !Array.isArray(c.today) || !Array.isArray(c.prediction)) return null;
  if (c.scale !== BOOTH.steps || c.questions !== QUESTIONS) return null;
  if (c.today.length !== 4 || c.prediction.length !== 4) return null;
  if (!c.today.every(int17) || !c.prediction.every(int17)) return null;
  const feel = c.feelLabel == null ? null : BOOTH.feel.steps.indexOf(c.feelLabel) + 1;   // the label decides, not the position
  if (feel === 0) return null;
  return {
    id: str(c.id, 60) || newId(),
    no: Number.isInteger(c.no) && c.no > 0 ? c.no : null,
    at: str(c.at, 40) || new Date().toISOString(),
    today: c.today.slice(),
    prediction: c.prediction.slice(),
    scale: BOOTH.steps,
    questions: QUESTIONS,
    frame: str(c.frame, 120),   // the framing line the answer was given under
    feel,
    feelLabel: feel ? c.feelLabel : null,
    ...(typeof c.yearsLabel === "string" ? { yearsLabel: str(c.yearsLabel, 10) } : {}),
    because: str(c.because, 120),
    wish: oneOf(c.wish, BOOTH.wish),
    lived: oneOf(c.lived, BOOTH.lived),
    tech: oneOf(c.tech, BOOTH.tech),
    consent: c.consent === true
  };
}

const newId = () => Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);

function raw() {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(all) ? all : [];
  } catch (e) { return []; }
}

export const load = () => raw().map(clean).filter(Boolean);

// Cards that no longer fit the current version, such as a feeling step that was renamed. They
// are not shown, but they stay stored and go out with an export.
export const older = () => raw().filter(c => !clean(c));

function save(cards) {
  try { localStorage.setItem(KEY, JSON.stringify(older().concat(cards))); return true; } catch (e) { return false; }
}

export function add(card) {
  const all = load();
  const entry = clean({ ...card, scale: BOOTH.steps, questions: QUESTIONS, feelLabel: BOOTH.feel.steps[card.feel - 1], id: newId(), at: new Date().toISOString() });
  if (!entry) return null;
  if (!entry.no) entry.no = all.reduce((m, c) => Math.max(m, c.no || 0), 0) + 1;
  all.push(entry);
  return save(all) ? entry : null;
}

// Email addresses, for sending the results. A list of its own: nothing links an address
// to a card.
const MAIL = "prediction-booth-emails-v1";
export const validEmail = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || "").trim());
export function loadEmails() {
  try {
    const all = JSON.parse(localStorage.getItem(MAIL) || "[]");
    return Array.isArray(all) ? all.filter(e => e && validEmail(e.email)).map(e => ({ email: String(e.email).trim().toLowerCase(), at: str(e.at, 40) })) : [];
  } catch (e) { return []; }
}
export function addEmail(email) {
  if (!validEmail(email)) return false;
  const all = loadEmails();
  const addr = String(email).trim().toLowerCase();
  // only the day is kept, so an address cannot be matched to a card by its time
  if (!all.some(e => e.email === addr)) all.push({ email: addr, at: new Date().toISOString().slice(0, 10) });
  try { localStorage.setItem(MAIL, JSON.stringify(all)); return true; } catch (e) { return false; }
}

export function exportFile() {
  const cards = load();
  const data = { booth: "Prediction Booth", version: 2, scale: BOOTH.steps, exported: new Date().toISOString(), cards, older: older(), emails: loadEmails() };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "prediction-booth-cards-" + new Date().toISOString().slice(0, 10) + ".json";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  return cards.length;
}

// Adds the cards from a file to the ones already here. A card already present is skipped.
export async function importFile(file) {
  const data = JSON.parse(await file.text());
  const list = Array.isArray(data) ? data : Array.isArray(data.cards) ? data.cards : null;
  if (!list) throw new Error("This file holds no cards.");
  const all = load();
  const have = new Set(all.map(c => c.id));
  let added = 0, skipped = 0;
  list.forEach(raw => {
    const c = clean(raw);
    if (!c || have.has(c.id)) { skipped++; return; }
    have.add(c.id); all.push(c); added++;
  });
  all.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  if (!save(all)) throw new Error("The browser refused to save.");
  if (Array.isArray(data.emails)) data.emails.forEach(e => e && addEmail(e.email));
  return { added, skipped };
}

export function clear() {
  try { localStorage.removeItem(KEY); localStorage.removeItem(MAIL); } catch (e) {}
}

export const pref = {
  get(k, fallback) { try { const v = localStorage.getItem("prediction-booth-" + k); return v === null ? fallback : v; } catch (e) { return fallback; } },
  set(k, v) { try { localStorage.setItem("prediction-booth-" + k, v); } catch (e) {} }
};
