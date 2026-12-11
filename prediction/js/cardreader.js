// Prediction Booth card reader for the phone's browser (7 Dec 2026).
// A port of ../reader.py (find the card, flatten, balance, align on the printed dots, find the
// stickers, big/small, snap to the card.js grid, colours) to plain JavaScript: no OpenCV, no
// downloads, no network. The photo stays on the phone; only the read below leaves this module.
//
//   import { readCard } from "./cardreader.js";
//   const r = await readCard(videoOrImageOrCanvasOrBlob, { guide: [[x,y]×4] });
//   // r = { ok, layout, today[4], prediction[4], feel, colours{today[4], prediction[4], feel}, check[], ... }
//
// See README.md in this folder for the format. Colour names and thresholds are the booth
// scanner's (reader.py), so a card reads to the same colours on the phone and at the booth.

// ---------- card geometry (card.js) ----------
const CARD_W = 105, CARD_H = 148, CW = 91 / 61, U = 3.224;
export const DOT_X = [4, 17, 30, 43, 56].map(c => 7 + (c + 0.5) * CW);
// Two printings of the rows (same columns). Each card is matched to the one its printed dots fit;
// ROW_Y then holds that card's rows while it is read (as reader.py).
const ROWS = {
  "6dec": [8, 16, 24, 32, 40].map(r => 7 + (r - 0.5) * U),       // card.js, the pilot, the 6-8 Dec PDFs: 25.8 apart
  "8dec": [0, 1, 2, 3, 4].map(i => 30.74 + i * 18.7365),         // Maks's Figma template (8 Dec): 18.7 apart
};
export const ROW_Y = [...ROWS["6dec"]];
const YEAR_LABELS = [5, 10, 15, 20, 25, 30];
const YEAR_X = [5, 14, 24, 34, 44, 54].map((c, i) => 7 + (c + String(YEAR_LABELS[i]).length / 2) * CW);
// no pink: the booth has no pink stickers (Maks, 11 Dec); purple-pink hues go to the nearest of blue or red
export const COLOURS = ["red", "yellow", "green", "blue", "white"];
const S = 8, W = CARD_W * S, H = CARD_H * S;                   // flattened card: 8 px/mm, 840 x 1184
const GRIDS = {};                                               // printed dots: Q1-Q4 (+ the feeling row)
for (const [k, rows] of Object.entries(ROWS)) {
  const g4 = [], g5 = [];
  for (let r = 0; r < 5; r++) for (const x of DOT_X) { if (r < 4) g4.push([x, rows[r]]); g5.push([x, rows[r]]); }
  GRIDS[k] = { g4, g5 };
}
let GRID4 = GRIDS["6dec"].g4, GRID5 = GRIDS["6dec"].g5;
function useRows(k) { ROW_Y.splice(0, 5, ...ROWS[k]); GRID4 = GRIDS[k].g4; GRID5 = GRIDS[k].g5; }

let STICKER_MM = [18, 12], SIZE_CUT_MM = 15, LAYOUT = "feel";
export function configure({ stickerMM, layout } = {}) {
  if (stickerMM) { STICKER_MM = stickerMM.map(Number); SIZE_CUT_MM = (STICKER_MM[0] + STICKER_MM[1]) / 2; }
  if (layout) LAYOUT = layout;
}

// ---------- small helpers ----------
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const hyp = Math.hypot;
function nearest(v, grid) { let i = 0; for (let k = 1; k < grid.length; k++) if (Math.abs(v - grid[k]) < Math.abs(v - grid[i])) i = k; return [i, v - grid[i]]; }
function median(a) { if (!a.length) return 0; const s = Float64Array.from(a).sort(); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
function histPercentile(hist, n, p) { const target = p / 100 * (n - 1); let c = 0; for (let i = 0; i < hist.length; i++) { c += hist[i]; if (c > target) return i; } return hist.length - 1; }
function solve(A, b) {                                         // Gaussian elimination, small dense systems
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}

// An image here is {w, h, r, g, b} with Uint8 planes.
function fromRGBA(data, w, h, maxSide = 2000, crop = null) {
  let x0 = 0, y0 = 0, cw = w, ch = h;
  if (crop) { x0 = Math.max(0, Math.floor(crop[0])); y0 = Math.max(0, Math.floor(crop[1])); cw = Math.min(w, Math.ceil(crop[2])) - x0; ch = Math.min(h, Math.ceil(crop[3])) - y0; }
  const f = Math.max(1, Math.ceil(Math.max(cw, ch) / maxSide));    // whole-pixel box averaging
  const ow = Math.floor(cw / f), oh = Math.floor(ch / f), n = ow * oh;
  const r = new Uint8Array(n), g = new Uint8Array(n), b = new Uint8Array(n);
  for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) {
    let sr = 0, sg = 0, sb = 0;
    for (let dy = 0; dy < f; dy++) { let i = ((y0 + y * f + dy) * w + x0 + x * f) * 4; for (let dx = 0; dx < f; dx++, i += 4) { sr += data[i]; sg += data[i + 1]; sb += data[i + 2]; } }
    const k = y * ow + x, ff = f * f; r[k] = sr / ff; g[k] = sg / ff; b[k] = sb / ff;
  }
  return { w: ow, h: oh, r, g, b, scale: f, x0, y0 };
}
function hsvOf(im) {                                            // OpenCV 8-bit HSV: H 0-179, S, V 0-255
  const n = im.w * im.h, H_ = new Uint8Array(n), S_ = new Uint8Array(n), V_ = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const r = im.r[i], g = im.g[i], b = im.b[i], mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    V_[i] = mx; S_[i] = mx ? Math.round(255 * d / mx) : 0;
    let h = 0;
    if (d) { h = mx === r ? 60 * (g - b) / d : mx === g ? 120 + 60 * (b - r) / d : 240 + 60 * (r - g) / d; if (h < 0) h += 360; }
    H_[i] = Math.round(h / 2) % 180;
  }
  return { h: H_, s: S_, v: V_ };
}
function grayOf(im) { const n = im.w * im.h, o = new Uint8Array(n); for (let i = 0; i < n; i++) o[i] = Math.round(0.299 * im.r[i] + 0.587 * im.g[i] + 0.114 * im.b[i]); return o; }
function medianU8(a, mask) { const h = new Uint32Array(256); let n = 0; for (let i = 0; i < a.length; i++) if (!mask || mask[i]) { h[a[i]]++; n++; } return n ? histPercentile(h, n, 50) : 0; }

// binary morphology with a k x k square (separable running counts)
function morph(m, w, h, k, dilate) {
  // window [x-r, x+r] clipped to the image; erosion = every pixel in it set (OpenCV's border rule)
  const r = k >> 1, tmp = new Uint8Array(w * h), out = new Uint8Array(w * h);
  const pass = (get, set, len, lines, step, lstep) => {
    for (let l = 0; l < lines; l++) {
      let c = 0; const o = l * lstep;
      for (let i = 0; i < Math.min(r, len); i++) c += get[o + i * step];
      for (let x = 0; x < len; x++) {
        if (x + r < len) c += get[o + (x + r) * step];
        if (x - r - 1 >= 0) c -= get[o + (x - r - 1) * step];
        const span = Math.min(len - 1, x + r) - Math.max(0, x - r) + 1;
        set[o + x * step] = dilate ? (c > 0 ? 1 : 0) : (c >= span ? 1 : 0);
      }
    }
  };
  pass(m, tmp, w, h, 1, w);
  pass(tmp, out, h, w, w, 1);
  return out;
}
const open_ = (m, w, h, k) => morph(morph(m, w, h, k, false), w, h, k, true);
const close_ = (m, w, h, k) => morph(morph(m, w, h, k, true), w, h, k, false);

// connected components (8- or 4-connected) with union-find; stats per label
function components(m, w, h, conn8 = true, want = 1) {
  const n = w * h, lab = new Int32Array(n).fill(-1), par = [];
  const find = a => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
  const uni = (a, b) => { a = find(a); b = find(b); if (a !== b) par[Math.max(a, b)] = Math.min(a, b); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (m[i] !== want) continue;
    const nb = [];
    if (x > 0 && m[i - 1] === want) nb.push(lab[i - 1]);
    if (y > 0) {
      if (m[i - w] === want) nb.push(lab[i - w]);
      if (conn8) { if (x > 0 && m[i - w - 1] === want) nb.push(lab[i - w - 1]); if (x < w - 1 && m[i - w + 1] === want) nb.push(lab[i - w + 1]); }
    }
    if (!nb.length) { lab[i] = par.length; par.push(par.length); }
    else { lab[i] = nb[0]; for (const l of nb) uni(nb[0], l); }
  }
  const remap = new Int32Array(par.length).fill(-1); let k = 0;
  for (let l = 0; l < par.length; l++) { const r = find(l); if (remap[r] < 0) remap[r] = k++; remap[l] = remap[r]; }
  const st = Array.from({ length: k }, () => ({ area: 0, x0: w, y0: h, x1: -1, y1: -1, sx: 0, sy: 0, border: false }));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (lab[i] < 0) continue;
    const L = lab[i] = remap[lab[i]], s = st[L];
    s.area++; s.sx += x; s.sy += y;
    if (x < s.x0) s.x0 = x; if (x > s.x1) s.x1 = x; if (y < s.y0) s.y0 = y; if (y > s.y1) s.y1 = y;
    if (x === 0 || y === 0 || x === w - 1 || y === h - 1) s.border = true;
  }
  return { lab, st };
}

// ---------- 1. find the card ----------
function orderCorners(pts) {
  const c = [pts.reduce((a, p) => a + p[0], 0) / 4, pts.reduce((a, p) => a + p[1], 0) / 4];
  let q = [...pts].sort((a, b) => Math.atan2(a[1] - c[1], a[0] - c[0]) - Math.atan2(b[1] - c[1], b[0] - c[0]));
  let k = 0; for (let i = 1; i < 4; i++) if (q[i][0] + q[i][1] < q[k][0] + q[k][1]) k = i;
  q = [...q.slice(k), ...q.slice(0, k)];
  if (hyp(q[1][0] - q[0][0], q[1][1] - q[0][1]) > hyp(q[3][0] - q[0][0], q[3][1] - q[0][1])) q = [...q.slice(1), q[0]];
  return q;
}
function hull(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
// width and height of a quad, each the mean of its two opposite sides (a tilted phone makes one narrower)
function quadWH(q) { const d = (a, b) => hyp(q[b][0] - q[a][0], q[b][1] - q[a][1]); return [(d(0, 1) + d(3, 2)) / 2, (d(0, 3) + d(1, 2)) / 2]; }
function quadArea(q) { let a = 0; for (let i = 0; i < 4; i++) { const p = q[i], n = q[(i + 1) % 4]; a += p[0] * n[1] - n[0] * p[1]; } return Math.abs(a) / 2; }
function inQuad(q, x, y) {
  let sign = 0;
  for (let i = 0; i < 4; i++) { const a = q[i], b = q[(i + 1) % 4]; const c = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]); if (c !== 0) { if (sign && Math.sign(c) !== sign) return false; sign = Math.sign(c); } }
  return true;
}
// four corners of a card-shaped blob: extremes along the diagonals of its main axes, then each
// side refitted as a straight line through its edge pixels (a finger over a corner does not move it)
function quadOf(edge) {
  const hp = hull(edge);
  let mx = 0, my = 0; for (const p of edge) { mx += p[0]; my += p[1]; } mx /= edge.length; my /= edge.length;
  let sxx = 0, syy = 0, sxy = 0; for (const p of edge) { const dx = p[0] - mx, dy = p[1] - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
  const th = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const u = [Math.cos(th), Math.sin(th)], v = [-u[1], u[0]];
  const dirs = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => [a * u[0] + b * v[0], a * u[1] + b * v[1]]);
  let q = dirs.map(d => hp.reduce((best, p) => (p[0] * d[0] + p[1] * d[1] > best[0] * d[0] + best[1] * d[1] ? p : best), hp[0]));
  q = orderCorners(q);
  const lines = [];
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4], L = hyp(b[0] - a[0], b[1] - a[1]); if (L < 5) return q;
    const t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], nrm = [-t[1], t[0]];
    const pts = edge.filter(p => { const s = (p[0] - a[0]) * t[0] + (p[1] - a[1]) * t[1], d = (p[0] - a[0]) * nrm[0] + (p[1] - a[1]) * nrm[1]; return s > 0.12 * L && s < 0.88 * L && Math.abs(d) < 0.03 * L; });
    if (pts.length < 10) { lines.push(null); continue; }
    let cx = 0, cy = 0; for (const p of pts) { cx += p[0]; cy += p[1]; } cx /= pts.length; cy /= pts.length;
    let xx = 0, yy = 0, xy = 0; for (const p of pts) { const dx = p[0] - cx, dy = p[1] - cy; xx += dx * dx; yy += dy * dy; xy += dx * dy; }
    const a2 = 0.5 * Math.atan2(2 * xy, xx - yy);
    lines.push({ p: [cx, cy], d: [Math.cos(a2), Math.sin(a2)] });
  }
  return q.map((c, i) => {
    const l1 = lines[(i + 3) % 4], l2 = lines[i];
    if (!l1 || !l2) return c;
    const det = l1.d[0] * -l2.d[1] - l1.d[1] * -l2.d[0]; if (Math.abs(det) < 0.2) return c;
    const rx = l2.p[0] - l1.p[0], ry = l2.p[1] - l1.p[1];
    const s = (rx * -l2.d[1] - ry * -l2.d[0]) / det;
    const p = [l1.p[0] + s * l1.d[0], l1.p[1] + s * l1.d[1]];
    return hyp(p[0] - c[0], p[1] - c[1]) < 0.15 * hyp(q[2][0] - q[0][0], q[2][1] - q[0][1]) ? p : c;
  });
}
// the sides of the photo a shape runs along (more than 15% of that side; a clip or a finger does not count)
function sidesTouched(lab, w, h, L) {
  let t = 0, b = 0, l = 0, r = 0;
  for (let x = 0; x < w; x++) { t += lab[x] === L; b += lab[(h - 1) * w + x] === L; }
  for (let y = 0; y < h; y++) { l += lab[y * w] === L; r += lab[y * w + w - 1] === L; }
  return (t > 0.15 * w) + (b > 0.15 * w) + (l > 0.15 * h) + (r > 0.15 * h);
}
function findCard(im, tone, pass) {
  const { w, h } = im, n = w * h, hsv = hsvOf(im), k0 = Math.min(w, h);
  // blur the brightness (two box passes, sigma ~ 3 px at 2000 px)
  const sig = Math.max(1, Math.round(3 * Math.max(w, h) / 2000));
  let v = Float32Array.from(hsv.v);
  for (let pass_ = 0; pass_ < 2; pass_++) {
    const t = new Float32Array(n);
    for (let y = 0; y < h; y++) { let s = 0, c = 0; for (let x = -sig; x < w + sig; x++) { if (x + sig < w) { s += v[y * w + x + sig]; c++; } if (x - sig - 1 >= 0) { s -= v[y * w + x - sig - 1]; c--; } if (x >= 0 && x < w) t[y * w + x] = s / c; } }
    for (let x = 0; x < w; x++) { let s = 0, c = 0; for (let y = -sig; y < h + sig; y++) { if (y + sig < h) { s += t[(y + sig) * w + x]; c++; } if (y - sig - 1 >= 0) { s -= t[(y - sig - 1) * w + x]; c--; } if (y >= 0 && y < h) v[y * w + x] = s / c; } }
  }
  const hist = new Float64Array(256); for (let i = 0; i < n; i++) hist[Math.round(v[i])]++;
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
  let wb = 0, sb = 0, best = -1, t = 0;
  for (let i = 0; i < 256; i++) { wb += hist[i]; if (!wb) continue; const wf = n - wb; if (!wf) break; sb += i * hist[i]; const mb = sb / wb, mf = (sum - sb) / wf, bc = wb * wf * (mb - mf) ** 2; if (bc > best) { best = bc; t = i; } }
  let m = new Uint8Array(n);
  if (tone === "light") { const tt = Math.max(t, 120); for (let i = 0; i < n; i++) m[i] = v[i] > tt && (pass !== "unsaturated" || hsv.s[i] < 60) ? 1 : 0; }
  else {
    for (let i = 0; i < n; i++) m[i] = (v[i] <= t || (pass !== "paper only" && hsv.s[i] > 90)) ? 1 : 0;
    m = open_(m, w, h, Math.max(3, Math.round(5 * k0 / 1500)) | 1);
  }
  const k = Math.max(3, Math.floor(k0 / 100)) | 1;
  m = close_(m, w, h, k); m = open_(m, w, h, 3 * k);
  const { lab, st } = components(m, w, h, true);
  const cards = [];
  st.forEach((s, L) => {
    // a card may run off one side of the photo (held close, 11 Dec: the bottom edge on the frame, a
    // clip on the top edge); along two or more sides it is the table or the background
    if (s.area < 0.02 * n || sidesTouched(lab, w, h, L) > 1) return;
    const edge = [];
    for (let y = s.y0; y <= s.y1; y++) for (let x = s.x0; x <= s.x1; x++) {
      const i = y * w + x; if (lab[i] !== L) continue;
      if (lab[i - 1] !== L || lab[i + 1] !== L || lab[i - w] !== L || lab[i + w] !== L) edge.push([x, y]);
    }
    const q = quadOf(edge);
    const [wq, hq] = quadWH(q);
    if (!(hq / Math.max(wq, 1) > 1.15 && hq / Math.max(wq, 1) < 1.7)) return;
    let ins = 0, on = 0;
    for (let y = s.y0; y <= s.y1; y += 2) for (let x = s.x0; x <= s.x1; x += 2) if (inQuad(q, x, y)) { ins++; if (m[y * w + x]) on++; }
    if (on / Math.max(ins, 1) < 0.7) return;
    cards.push(q);
  });
  return cards.sort((a, b) => quadArea(b) - quadArea(a))[0] || null;
}
// With the on-screen outline: look for the card's edge along each side of the outline (a step in
// brightness between the card and whatever it lies on), fit a straight line per side, intersect.
// Works where one global threshold does not: a black card on a dark table, light falling off.
function findCardNearGuide(im, g) {
  const { w, h } = im, hsv = hsvOf(im), V = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {             // 5x5 box blur of brightness
    let s_ = 0, c = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < w && yy < h) { s_ += hsv.v[yy * w + xx]; c++; } }
    V[y * w + x] = s_ / c;
  }
  const at = (x, y) => { x = Math.round(x); y = Math.round(y); return x < 0 || y < 0 || x >= w || y >= h ? NaN : V[y * w + x]; };
  const ctr = [g.reduce((a, p) => a + p[0], 0) / 4, g.reduce((a, p) => a + p[1], 0) / 4];
  const gw = hyp(g[1][0] - g[0][0], g[1][1] - g[0][1]);
  // card tone: the middle of the outline vs a ring just outside it
  const inner = [], outer = [];
  for (let k = 0; k < 400; k++) {
    const a = k / 400 * 2 * Math.PI;
    for (const [f, arr] of [[0.35, inner], [1.35, outer]]) {
      const i = Math.floor(k / 100), p = g[i], q = g[(i + 1) % 4], t = (k % 100) / 100;
      const bx = p[0] + (q[0] - p[0]) * t, by = p[1] + (q[1] - p[1]) * t;
      const v = at(ctr[0] + (bx - ctr[0]) * f, ctr[1] + (by - ctr[1]) * f); if (!isNaN(v)) arr.push(v);
    }
  }
  const sign = median(inner) < median(outer) ? 1 : -1;          // +1: going outwards gets brighter (dark card)
  const reach = 0.22 * gw, lines = [];
  for (let i = 0; i < 4; i++) {
    const p = g[i], q = g[(i + 1) % 4], L = hyp(q[0] - p[0], q[1] - p[1]);
    const t = [(q[0] - p[0]) / L, (q[1] - p[1]) / L];
    let nrm = [t[1], -t[0]];
    const mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    if ((mid[0] - ctr[0]) * nrm[0] + (mid[1] - ctr[1]) * nrm[1] < 0) nrm = [-nrm[0], -nrm[1]];   // outward
    const pts = [];
    for (let k = 0; k < 40; k++) {
      const f = 0.1 + 0.8 * k / 39, bx = p[0] + (q[0] - p[0]) * f, by = p[1] + (q[1] - p[1]) * f;
      let best = 0, bs = null;
      for (let s_ = -reach; s_ <= reach; s_ += 1) {
        const a = at(bx + (s_ - 3) * nrm[0], by + (s_ - 3) * nrm[1]), b = at(bx + (s_ + 3) * nrm[0], by + (s_ + 3) * nrm[1]);
        if (isNaN(a) || isNaN(b)) continue;
        const d = sign * (b - a);
        if (d > best) { best = d; bs = s_; }
      }
      if (bs !== null && best > 12) pts.push([bx + bs * nrm[0], by + bs * nrm[1]]);
    }
    if (pts.length < 12) return null;
    // RANSAC line through the edge points
    let bestIn = null;
    for (let a = 0; a < pts.length; a++) for (let b = a + 1; b < pts.length; b++) {
      const dx = pts[b][0] - pts[a][0], dy = pts[b][1] - pts[a][1], l = hyp(dx, dy); if (l < 0.3 * L) continue;
      const inl = pts.filter(r => Math.abs((r[0] - pts[a][0]) * dy - (r[1] - pts[a][1]) * dx) / l < 0.012 * L + 1.5);
      if (!bestIn || inl.length > bestIn.length) bestIn = inl;
    }
    if (!bestIn || bestIn.length < 0.45 * pts.length) return null;
    let cx = 0, cy = 0; for (const r of bestIn) { cx += r[0]; cy += r[1]; } cx /= bestIn.length; cy /= bestIn.length;
    let xx = 0, yy = 0, xy = 0; for (const r of bestIn) { const dx = r[0] - cx, dy = r[1] - cy; xx += dx * dx; yy += dy * dy; xy += dx * dy; }
    const an = 0.5 * Math.atan2(2 * xy, xx - yy);
    lines.push({ p: [cx, cy], d: [Math.cos(an), Math.sin(an)] });
  }
  const q = [];
  for (let i = 0; i < 4; i++) {
    const l1 = lines[(i + 3) % 4], l2 = lines[i];
    const det = l1.d[0] * -l2.d[1] - l1.d[1] * -l2.d[0]; if (Math.abs(det) < 0.3) return null;
    const rx = l2.p[0] - l1.p[0], ry = l2.p[1] - l1.p[1], s_ = (rx * -l2.d[1] - ry * -l2.d[0]) / det;
    q.push([l1.p[0] + s_ * l1.d[0], l1.p[1] + s_ * l1.d[1]]);
  }
  const o = orderCorners(q), [wq, hq] = quadWH(o);
  if (!(hq / wq > 1.2 && hq / wq < 1.65) || quadArea(o) < 0.5 * quadArea(g)) return null;
  return o;
}
function findCardAuto(im) {
  return findCard(im, "light") || findCard(im, "light", "unsaturated") || findCard(im, "dark", "with stickers") || findCard(im, "dark", "paper only");
}

// ---------- 2. flatten ----------
function homography(src, dst) {                                // maps src -> dst
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i], [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  const h = solve(A, b); return h && [...h, 1];
}
function homographyLsq(src, dst) {                            // least squares over 4+ point pairs
  const N = Array.from({ length: 8 }, () => new Array(8).fill(0)), r = new Array(8).fill(0);
  src.forEach(([x, y], i) => {
    const [u, v] = dst[i];
    for (const [row, b] of [[[x, y, 1, 0, 0, 0, -u * x, -u * y], u], [[0, 0, 0, x, y, 1, -v * x, -v * y], v]])
      for (let a = 0; a < 8; a++) { r[a] += row[a] * b; for (let c = 0; c < 8; c++) N[a][c] += row[a] * row[c]; }
  });
  return solve(N, r);
}
function sample(im, x, y, out, k) {                             // bilinear, border replicated
  x = Math.min(Math.max(x, 0), im.w - 1.001); y = Math.min(Math.max(y, 0), im.h - 1.001);
  const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * im.w + x0, j = i + im.w;
  for (const c of ["r", "g", "b"]) { const p = im[c]; out[c][k] = (p[i] * (1 - fx) + p[i + 1] * fx) * (1 - fy) + (p[j] * (1 - fx) + p[j + 1] * fx) * fy; }
}
function newImg(w, h) { return { w, h, r: new Uint8Array(w * h), g: new Uint8Array(w * h), b: new Uint8Array(w * h) }; }
// the card flat at 8 px/mm, with a margin of m mm all round (m > 0 when the corners are only a guess)
function warp(im, corners, m = 0) {
  const Hm = homography([[0, 0], [W - 1, 0], [W - 1, H - 1], [0, H - 1]], corners), M = m * S;
  const ow = W + 2 * M, oh = H + 2 * M, o = newImg(ow, oh);
  for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) {
    const X = x - M, Y = y - M, z = Hm[6] * X + Hm[7] * Y + 1;
    sample(im, (Hm[0] * X + Hm[1] * Y + Hm[2]) / z, (Hm[3] * X + Hm[4] * Y + Hm[5]) / z, o, y * ow + x);
  }
  return o;
}
// On a dark card neither the black paper (warm brown on the Riso card) nor whatever lies around the card
// in a phone photo is white: balancing fully on it turned green stickers blue (11 Dec). Keep the
// brightness, but tilt the channels at most 1.2x apart.
function gentle(ref) {
  const g = ref.map(v => 1 / Math.max(v, 1)), m = Math.cbrt(g[0] * g[1] * g[2]), k = Math.sqrt(1.2);
  return g.map(x => 1 / Math.min(Math.max(x, m / k), m * k));
}
function scaleBy(im, ref) {
  const o = newImg(im.w, im.h);
  for (const [c, k] of [["r", 0], ["g", 1], ["b", 2]]) { const f = 235 / Math.max(ref[k], 1), s = im[c], d = o[c]; for (let i = 0; i < s.length; i++) d[i] = Math.min(255, s[i] * f); }
  return o;
}
function bayReference(im, q) {
  const c = [q.reduce((a, p) => a + p[0], 0) / 4, q.reduce((a, p) => a + p[1], 0) / 4];
  const outer = q.map(p => [(p[0] - c[0]) * 1.12 + c[0], (p[1] - c[1]) * 1.12 + c[1]]);
  const xs = outer.map(p => p[0]), ys = outer.map(p => p[1]);
  const hs = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)]; let n = 0;
  for (let y = Math.max(0, Math.floor(Math.min(...ys))); y < Math.min(im.h, Math.ceil(Math.max(...ys))); y += 2)
    for (let x = Math.max(0, Math.floor(Math.min(...xs))); x < Math.min(im.w, Math.ceil(Math.max(...xs))); x += 2) {
      if (!inQuad(outer, x, y) || inQuad(q, x, y)) continue;
      const i = y * im.w + x; hs[0][im.r[i]]++; hs[1][im.g[i]]++; hs[2][im.b[i]]++; n++;
    }
  return n > 50 ? hs.map(h => histPercentile(h, n, 50)) : null;
}
function whiteBalance(im, region = null) {
  const n = im.w * im.h, v = new Uint8Array(n), sp = new Uint8Array(n);
  for (let i = 0; i < n; i++) { const mx = Math.max(im.r[i], im.g[i], im.b[i]), mn = Math.min(im.r[i], im.g[i], im.b[i]); v[i] = mx; sp[i] = mx - mn; }
  const hv = new Uint32Array(256), hs = new Uint32Array(256); let k = 0; for (let i = 0; i < n; i++) if (!region || region[i]) { hv[v[i]]++; hs[sp[i]]++; k++; }
  const pv = histPercentile(hv, k, 40), ps = histPercentile(hs, k, 60);
  const paper = new Uint8Array(n); for (let i = 0; i < n; i++) paper[i] = (!region || region[i]) && v[i] >= pv && sp[i] <= ps ? 1 : 0;
  return scaleBy(im, [medianU8(im.r, paper), medianU8(im.g, paper), medianU8(im.b, paper)]);
}
function rotate180(im) { const o = newImg(im.w, im.h), n = im.r.length; for (const c of ["r", "g", "b"]) for (let i = 0; i < n; i++) o[c][i] = im[c][n - 1 - i]; return o; }

// ---------- 3. printed dots: anchor the grid, decide which way up ----------
// region: judge the paper on these pixels only (the middle of the card when there is a margin)
// Print = unsaturated pixels that differ from the paper around them (3 mm box mean), so a
// shadow or a glare across the card is not taken for ink. (reader.py compares with the card's
// median instead; the booth has even light.)
function inkMask(im, region = null) {
  const g = grayOf(im), hsv = hsvOf(im), n = g.length, m = new Uint8Array(n), { w, h } = im, R = 3 * S;
  const I = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += g[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row; } }
  const mean = new Float32Array(n);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - R), y1 = Math.min(h, y + R + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - R), x1 = Math.min(w, x + R + 1);
      mean[y * w + x] = (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
    }
  }
  // print is unsaturated; on a dark card the warm brown paper (and grey print on it) can read saturated
  // once balanced gently, so there anything dim counts too (stickers are far brighter)
  const sat = new Uint8Array(n);
  for (let i = 0; i < n; i++) sat[i] = hsv.s[i] < 60 || (INK_T < 30 && hsv.v[i] < 90) ? 0 : 255;
  for (let i = 0; i < n; i++) m[i] = Math.abs(g[i] - mean[i]) > INK_T && sat[i] < 60 ? 1 : 0;
  m.mean = mean; m.gray = g; m.sat = sat;
  return m;
}
// Print contrast. A real Riso card (11 Dec photo) has grey dots only 20-35 levels above the black once
// scaled, card noise ~5: on a dark card 16 will do; a white card keeps 30.
let INK_T = 30;
// The title line: left of the top band only. Rows that are print across the whole width (the rule under
// "PREDICTION CARD" on the 8 Dec card) are left out, so the rule does not count as title on both sides.
// The thin title letters on the real Riso card stand ~20 levels above the black (dots 20-35): on a dark
// card the title counts print from 14 up (10 also caught photo noise on the 6 Dec fakes).
// band: from 3 mm on a dark card (the real Riso card: title ~4-8 mm, rule ~9.5-11 mm); the white 2 Dec card keeps 6.5
function titleInk(im, ink, y0 = INK_T < 30 ? 3 : 6.5, y1 = 10.5) {
  const T = INK_T < 30 ? 14 : INK_T, on = i => (Math.abs(ink.gray[i] - ink.mean[i]) > T && ink.sat[i] < 60 ? 1 : 0);
  let l = 0, r = 0, nl = 0, nr = 0;
  for (let y = Math.floor(y0 * S); y < Math.floor(y1 * S); y++) {
    let a = 0, b = 0, c = 0, d = 0;
    for (let x = Math.floor(7 * S); x < Math.floor(35 * S); x++) { a += on(y * im.w + x); c++; }
    for (let x = Math.floor(40 * S); x < Math.floor(98 * S); x++) { b += on(y * im.w + x); d++; }
    if ((a + b) / (c + d) > 0.25 && b / d > 0.15) continue;      // a rule across the card, not letters
    l += a; r += b; nl += c; nr += d;
  }
  return [l / Math.max(nl, 1), r / Math.max(nr, 1)];
}
function middleRegion(w, h, m) {                                 // the middle of the card in a flat with margin m
  const r = new Uint8Array(w * h);
  for (let y = Math.round((m + 25) * S); y < Math.round((m + 125) * S); y++) for (let x = Math.round((m + 15) * S); x < Math.round((m + 90) * S); x++) r[y * w + x] = 1;
  return r;
}
function printInk(im, y0, y1, x0, x1, ink) {
  let on = 0, all = 0;
  for (let y = Math.floor(y0 * S); y < Math.floor(y1 * S); y++) for (let x = Math.floor(x0 * S); x < Math.floor(x1 * S); x++) { all++; on += ink[y * im.w + x]; }
  return on / Math.max(all, 1);
}
// ring: also require paper around the dot (when the flat has a margin, the table's texture
// can make dot-sized specks)
function printedDots(im, ink, ring = false) {
  const { st } = components(ink, im.w, im.h, true), out = [];
  for (const s of st) {
    const w = s.x1 - s.x0 + 1, h = s.y1 - s.y0 + 1, a = s.area;
    if (a >= 0.2 * S * S && a <= 4 * S * S && Math.max(w, h) <= 2.5 * S && Math.min(w, h) >= 0.4 * S && Math.max(w, h) <= 2 * Math.min(w, h)) {
      if (h >= 1.6 * S && h >= 1.4 * w) continue;                   // a printed digit or letter, not a dot
      if (ring) {
        let p = 0, t = 0; const R = Math.round(1.5 * S);
        for (let y = Math.max(0, s.y0 - R); y <= Math.min(im.h - 1, s.y1 + R); y += 2) for (let x = Math.max(0, s.x0 - R); x <= Math.min(im.w - 1, s.x1 + R); x += 2) {
          if (x >= s.x0 && x <= s.x1 && y >= s.y0 && y <= s.y1) continue;
          const i = y * im.w + x; t++; if (Math.abs(ink.gray[i] - ink.mean[i]) < 25 && ink.sat[i] < 60) p++;
        }
        if (p < 0.6 * t) continue;
      }
      out.push([s.sx / a / S, s.sy / a / S]);
    }
  }
  return out;
}
function fitGrid(dots, radii = [4.5, 4.5, 3.5, 2.5], A0 = null, GRID = GRID4) {
  if (dots.length < 6) return null;
  let A = A0 || [[1, 0, 0], [0, 1, 0]], X = [], Y = [], pairs = 0;
  for (const rad of radii) {
    X = []; Y = [];
    for (const [gx, gy] of GRID) {
      const px = A[0][0] * gx + A[0][1] * gy + A[0][2], py = A[1][0] * gx + A[1][1] * gy + A[1][2];
      let bj = -1, bd = 1e9; dots.forEach((d, j) => { const dd = hyp(d[0] - px, d[1] - py); if (dd < bd) { bd = dd; bj = j; } });
      if (bd < rad) { X.push([gx, gy, 1]); Y.push(dots[bj]); }
    }
    if (X.length < 6) return null;
    const N = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], bx = [0, 0, 0], by = [0, 0, 0];
    X.forEach((x, i) => { for (let a = 0; a < 3; a++) { for (let b = 0; b < 3; b++) N[a][b] += x[a] * x[b]; bx[a] += x[a] * Y[i][0]; by[a] += x[a] * Y[i][1]; } });
    const sx = solve(N, bx), sy = solve(N, by); if (!sx || !sy) return null;
    A = [sx, sy]; pairs = X.length;
  }
  let err = 0; X.forEach((x, i) => { err += hyp(A[0][0] * x[0] + A[0][1] * x[1] + A[0][2] - Y[i][0], A[1][0] * x[0] + A[1][1] * x[1] + A[1][2] - Y[i][1]); });
  return { A, pairs, err: err / X.length };
}
// When the corners are far off (no card edge found, only the on-screen outline), search a start
// for the fit: turn ±10°, size ±8%, shift ±16 mm; keep the one that puts most grid dots on a
// printed dot. A whole row (25.8 mm) or column (19.4 mm) away is outside the search.
function searchGrid(dots, GRID, range) {
  if (dots.length < 6) return null;
  const gm = [52.5, (GRID[0][1] + GRID[GRID.length - 1][1]) / 2];
  let best = null, bestN = 0;
  for (let deg = -12; deg <= 12; deg += 2) for (const sc of [0.88, 0.91, 0.94, 0.97, 1, 1.03, 1.06, 1.09, 1.12]) {
    const c = Math.cos(deg * Math.PI / 180) * sc, s_ = Math.sin(deg * Math.PI / 180) * sc;
    const base = GRID.map(([x, y]) => [c * (x - gm[0]) - s_ * (y - gm[1]) + gm[0], s_ * (x - gm[0]) + c * (y - gm[1]) + gm[1]]);
    for (let dx = -range; dx <= range; dx += 1.5) for (let dy = -range; dy <= range; dy += 1.5) {
      let n = 0;
      for (const [x, y] of base) { const px = x + dx, py = y + dy; for (const d of dots) if (Math.abs(d[0] - px) < 2.2 && Math.abs(d[1] - py) < 2.2) { n++; break; } }
      if (n > bestN) { bestN = n; best = [[c, -s_, gm[0] - c * gm[0] + s_ * gm[1] + dx], [s_, c, gm[1] - s_ * gm[0] - c * gm[1] + dy]]; }
    }
  }
  return bestN >= 8 ? best : null;
}
function affineResample(im, A, m = 0) {                          // g(p) = f(lin p + (t + m)*S)
  const o = newImg(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
    sample(im, A[0][0] * x + A[0][1] * y + (A[0][2] + m) * S, A[1][0] * x + A[1][1] * y + (A[1][2] + m) * S, o, y * W + x);
  return o;
}
// m: the margin (mm) around the card in `flat`; wide: the corners are only the outline, search further.
// The booth card's feeling row has the same five dots as the questions: using it as a fifth row of
// anchors keeps the fit from slipping one row when the title is out of view.
function alignToDots(flat, m = 0, layout = "feel", wide = false) {
  let best = null; alignToRows.fits = [];
  for (const rows of layout === "feel" ? ["8dec", "6dec"] : ["6dec"]) {
    useRows(rows);
    const [g, info] = alignToRows(flat, m, layout, wide);
    info.rows = rows;
    // the rows the dots fit best: aligned first, then more dots matched, then the smaller error
    const score = [info.aligned ? 1 : 0, info.dots || 0, -(info.dot_error_mm ?? 99)];
    if (!best || score[0] > best.score[0] || (score[0] === best.score[0] && (score[1] > best.score[1] || (score[1] === best.score[1] && score[2] > best.score[2]))))
      best = { score, rows, g, info };
  }
  useRows(best.rows);
  best.info.fits = alignToRows.fits;
  return [best.g, best.info];
}
function alignToRows(flat, m, layout, wide) {
  const cands = [], tried = [], GRID = layout === "feel" ? GRID5 : GRID4;
  const gm = [GRID.reduce((a, g) => a + g[0], 0) / GRID.length, GRID.reduce((a, g) => a + g[1], 0) / GRID.length];
  for (const turned of [false, true]) {
    const f = turned ? rotate180(flat) : flat;
    const dots = printedDots(f, inkMask(f, m ? middleRegion(f.w, f.h, m) : null), m > 0).map(([x, y]) => [x - m, y - m]);
    let fit = fitGrid(dots, undefined, null, GRID) || fitGrid(dots, [7.5, 5.5, 4.0, 3.0, 2.5], null, GRID);
    if (!fit || fit.pairs < 14) {
      const A0 = searchGrid(dots, GRID, wide ? 24 : 16), f2 = A0 && fitGrid(dots, [3, 2.5, 2.5], A0, GRID);
      if (f2 && (!fit || f2.pairs > fit.pairs)) fit = f2;
    }
    tried.push({ turned, dots: dots.length, pairs: fit && fit.pairs, err: fit && +fit.err.toFixed(2), A: fit && fit.A.map(r => r.map(v => +v.toFixed(2))) });
    if (fit) (alignToRows.fits = alignToRows.fits || []).push({ turned, pairs: fit.pairs, err: fit.err, A: fit.A, w: f.w, h: f.h, m, dots, grid: GRID });
    if (!fit) continue;
    const { A, pairs, err } = fit, a = A[0][0], b = A[0][1], c = A[1][0], d = A[1][1];
    const tr = a * a + b * b + c * c + d * d, det = a * d - b * c, disc = Math.sqrt(Math.max(tr * tr / 4 - det * det, 0));
    const s1 = Math.sqrt(tr / 2 + disc), s2 = Math.sqrt(Math.max(tr / 2 - disc, 0));
    const ox = A[0][2] + (a - 1) * gm[0] + b * gm[1], oy = A[1][2] + c * gm[0] + (d - 1) * gm[1];
    const lim = wide ? 26 : 12;
    // found by its edges the grid cannot slip a row (lim 12 mm), so fewer dots will do: on the 8 Dec card
    // the 18 mm stickers on rows 18.7 mm apart hide more of them
    if (!(pairs >= (layout === "feel" ? (wide ? 12 : 9) : 10) && err < 1.5 && Math.abs(s1 - 1) < 0.12 && Math.abs(s2 - 1) < 0.12 && Math.abs(ox) < lim && Math.abs(oy) < lim)) continue;
    const g = affineResample(f, A, m);
    // the title line "PREDICTION BOOTH" must show at the top: thin print, a few % of its band
    // (a shadow edge or glare filling the band is not a title)
    // the title fills the left of the top line only; upside down, the 8 Dec card's Likert words (under
    // row 5) fill that line left and right alike, so the right side is subtracted
    const gm2 = inkMask(g), [tl, tr2] = titleInk(g, gm2), t = tl - tr2;
    cands.push({ title: Math.round((tl >= 0.006 && tl <= 0.35 && tl >= 2.5 * tr2 ? t : 0) * 1000) / 1000, raw_title: +t.toFixed(3), lr: [+tl.toFixed(3), +tr2.toFixed(3)], turned, g, pairs, err,
                 // found by its edges: the right way up needs little shift (upside down, the 8 Dec card's grid lands
                 // 11.6 mm off). With only the outline (wide) the shift says nothing, and the title decides.
                 shiftBin: wide ? 0 : Math.floor(Math.hypot(ox, oy) / 5) });
  }
  tried.push({ titles: cands.map(c => [c.turned, c.raw_title, c.lr]) });
  cands.sort((x, y) => (y.title > 0) - (x.title > 0) || x.shiftBin - y.shiftBin || y.title - x.title || (x.turned - y.turned));
  if (!cands.length || !cands[0].title) return [m ? affineResample(flat, [[1, 0, 0], [0, 1, 0]], m) : flat, { turned: false, dots: 0, aligned: false, tried }];
  const c = cands[0];
  return [c.g, { turned: c.turned, dots: c.pairs, dot_error_mm: Math.round(c.err * 100) / 100, aligned: true, title_ink: c.title, tried, titles: cands.map(x => [x.turned, x.title]) }];
}
// guessed: the corners are only the on-screen outline, so warp with an 18 mm margin and judge
// paper colour on the middle of the card only.
function flatten(im, corners, layout, guessed = false) {
  const m = guessed ? 18 : 0;
  let flat = warp(im, corners, m);
  const region = m ? middleRegion(flat.w, flat.h, m) : null;
  const hsv = hsvOf(flat), dark = medianU8(hsv.v, region) < 110;
  INK_T = dark ? 16 : 30;
  if (dark) {
    let ref = m ? null : bayReference(im, corners);
    if (!ref || Math.max(...ref) < 120 || (Math.max(...ref) - Math.min(...ref)) / Math.max(...ref) > 0.2)
      ref = [medianU8(flat.r, region), medianU8(flat.g, region), medianU8(flat.b, region)].map(x => x * 235 / 28);
    flat = scaleBy(flat, gentle(ref));
  } else flat = whiteBalance(flat, region);
  const [g, info] = alignToDots(flat, m, layout, guessed);
  return { flat: g, dark, info };
}

// ---------- 4. stickers ----------
function colourClasses(hsv, dark) {
  const n = hsv.h.length, cls = new Int8Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    const h = hsv.h[i], s = hsv.s[i], v = hsv.v[i];
    // green|blue at 88: white-balanced pilot stickers are green 76-79, blue 93-107; the mint greens on the
    // 11 Dec Riso photos sit at 79-84 under a phone's light
    // red|yellow at 16: pilot red 2-11, yellow 25-27; the Riso photo's orange-red 8-11
    if (s > 70 && v > 60) cls[i] = (h < 16 || h >= 148) ? 0 : h < 35 ? 1 : h < 88 ? 2 : 3;
    else if (dark && s <= 70 && v > 150) cls[i] = 4;
  }
  cls.fill(-1, 0, Math.floor(13 * S) * W);                      // nothing above the header rule
  return cls;
}
function circle3(p1, p2, p3) {
  const [x1, y1] = p1, [x2, y2] = p2, [x3, y3] = p3, d = 2 * (x1 * (y2 - y3) + x2 * (y3 - y1) + x3 * (y1 - y2));
  if (Math.abs(d) < 1e-6) return null;
  const s1 = x1 * x1 + y1 * y1, s2 = x2 * x2 + y2 * y2, s3 = x3 * x3 + y3 * y3;
  const ux = (s1 * (y2 - y3) + s2 * (y3 - y1) + s3 * (y1 - y2)) / d, uy = (s1 * (x3 - x2) + s2 * (x1 - x3) + s3 * (x2 - x1)) / d;
  return [ux, uy, hyp(x1 - ux, y1 - uy)];
}
function circleLsq(pts) {
  const N = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], b = [0, 0, 0];
  for (const [x, y] of pts) { const r = [2 * x, 2 * y, 1], z = x * x + y * y; for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) N[i][j] += r[i] * r[j]; b[i] += r[i] * z; } }
  const s = solve(N, b); if (!s) return null;
  return [s[0], s[1], Math.sqrt(Math.max(s[2] + s[0] * s[0] + s[1] * s[1], 1))];
}
function circlesOnEdge(pts, inside, rMin, rMax, rand, tol = 0.7 * S, iters = 500) {
  const found = [];
  while (pts.length >= 25) {
    let best = null, bestCov = 0, bestIn = null;
    for (let it = 0; it < iters; it++) {
      const i = Math.floor(rand() * pts.length); let j = Math.floor(rand() * (pts.length - 1)); if (j >= i) j++;
      let k = Math.floor(rand() * (pts.length - 2)); if (k >= Math.min(i, j)) k++; if (k >= Math.max(i, j)) k++;
      const c = circle3(pts[i], pts[j], pts[k]);
      if (!c || c[2] < rMin || c[2] > rMax) continue;
      const inl = []; for (let q = 0; q < pts.length; q++) if (Math.abs(hyp(pts[q][0] - c[0], pts[q][1] - c[1]) - c[2]) < tol) inl.push(q);
      if (inl.length < 15) continue;
      const bins = new Set(); for (const q of inl) bins.add(Math.floor((Math.atan2(pts[q][1] - c[1], pts[q][0] - c[0]) + Math.PI) / (2 * Math.PI) * 36));
      const cov = bins.size / 36;
      if (cov > bestCov) { best = c; bestCov = cov; bestIn = inl; }
    }
    if (!best || bestCov < 0.3) break;
    const ip = bestIn.map(q => pts[q]);
    let c = circleLsq(ip); if (!c || c[2] < rMin || c[2] > rMax) c = best;
    const [cx, cy, r] = c;
    let ok = 0;
    for (const [x, y] of ip) { const vx = cx - x, vy = cy - y, l = hyp(vx, vy) + 1e-9; const qx = Math.min(Math.max(Math.round(x + vx / l * 0.8 * S), 0), W - 1), qy = Math.min(Math.max(Math.round(y + vy / l * 0.8 * S), 0), H - 1); ok += inside[qy * W + qx]; }
    if (ok / ip.length >= 0.6) found.push([cx, cy, r, bestCov]);
    pts = pts.filter(([x, y]) => hyp(x - cx, y - cy) >= r + tol);
  }
  return found;
}
function findCircles(flat, dark) {
  const hsv = hsvOf(flat), cls = colourClasses(hsv, dark), [big, small] = STICKER_MM;
  const rMin = 0.4 * small * S, rMax = 0.62 * big * S, rand = rng(1), circles = [];
  for (let ci = 0; ci < COLOURS.length; ci++) {
    let m = new Uint8Array(W * H); let cnt = 0; for (let i = 0; i < m.length; i++) if (cls[i] === ci) { m[i] = 1; cnt++; }
    if (cnt < (4 * S) ** 2) continue;
    m = close_(open_(m, W, H, 5), W, H, 7);
    let tot = 0; for (let i = 0; i < m.length; i++) tot += m[i]; if (tot < (4 * S) ** 2) continue;
    const fg = components(m, W, H, true, 1), bg = components(m, W, H, false, 0);
    // which background pieces are holes of one sticker region
    const holeOf = new Int32Array(bg.st.length).fill(-2);       // -2 none seen yet, -1 exterior/mixed
    bg.st.forEach((s, L) => { if (s.border) holeOf[L] = -1; });
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x, L = bg.lab[i]; if (L < 0 || holeOf[L] === -1) continue;
      for (const j of [i - 1, i + 1, i - W, i + W]) { const F = fg.lab[j]; if (F < 0) continue; if (holeOf[L] === -2) holeOf[L] = F; else if (holeOf[L] !== F) holeOf[L] = -1; }
    }
    const edges = fg.st.map(() => []);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, F = fg.lab[i]; if (F < 0) continue;
      for (const [xx, yy] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) { edges[F].push([x, y]); break; }
        const L = bg.lab[yy * W + xx]; if (L >= 0 && holeOf[L] !== F) { edges[F].push([x, y]); break; }
      }
    }
    fg.st.forEach((s, F) => {
      if (s.area < (3 * S) ** 2) return;
      for (const [cx, cy, r, cov] of circlesOnEdge(edges[F], m, rMin, rMax, rand))
        circles.push({ x: cx / S, y: cy / S, d: 2 * r / S, colour: COLOURS[ci], cover: Math.round(cov * 100) / 100, kind: "edge" });
    });
    // holes: a sticker of another colour on top, or a pale (white) one
    bg.st.forEach((s, L) => {
      if (holeOf[L] < 0) return;
      const cx = s.sx / s.area, cy = s.sy / s.area; let r = 0, coloured = 0;
      for (let y = s.y0; y <= s.y1; y++) for (let x = s.x0; x <= s.x1; x++) { const i = y * W + x; if (bg.lab[i] !== L) continue; r = Math.max(r, hyp(x - cx, y - cy)); if (cls[i] >= 0) coloured++; }
      r += 0.5;
      if (r < rMin || r > 0.75 * small * S || s.area < 0.7 * Math.PI * r * r) return;
      const frac = coloured / s.area;
      if (dark && frac <= 0.5) return;
      circles.push({ x: cx / S, y: cy / S, d: 2 * r / S, colour: frac > 0.5 ? "inside " + COLOURS[ci] : "pale", cover: 1, kind: "hole" });
    });
  }
  const uniq = [];
  for (const c of circles.sort((a, b) => (a.kind !== "edge") - (b.kind !== "edge") || b.cover - a.cover)) {
    if (!(c.x >= 4 && c.x <= CARD_W - 4 && c.y >= 4 && c.y <= CARD_H - 4)) continue;   // centred at the card's very edge: a hand, a clip
    // near the edge only a clear circle: a hand along the card gives an arc a third round (11 Dec photo 2)
    if (c.kind === "edge" && c.cover < 0.6 && (c.x < 10 || c.x > CARD_W - 10 || c.y < 10 || c.y > CARD_H - 10)) continue;
    if (uniq.some(u => hyp(c.x - u.x, c.y - u.y) < 3 && Math.abs(c.d - u.d) < 3.5)) continue;
    uniq.push(c);
  }
  return uniq;
}
function sizeCut(all) {
  const [big, small] = STICKER_MM, d = all.filter(x => x > 0.7 * small && x < 1.25 * big).sort((a, b) => a - b);
  if (d.length < 4) return SIZE_CUT_MM;
  let g = -1, mid = SIZE_CUT_MM;
  for (let i = 0; i + 1 < d.length; i++) { const m = (d[i + 1] + d[i]) / 2; if (m > small && m < big && d[i + 1] - d[i] > g) { g = d[i + 1] - d[i]; mid = m; } }
  return g > 0.15 * (big - small) * 2 ? mid : SIZE_CUT_MM;
}

// ---------- 5. snap to the grid ----------
const colourName = c => (c.colour === "pale" ? "white" : c.colour);
// Row 5: one sticker of either size is the answer (Maks, 10 Dec: "Any one sticker."). Several: CHECK,
// value = the one small sticker if exactly one, else the most common dot (the lower on a tie).
function readFeel(cs) {
  cs = [...cs].sort((a, b) => a.x - b.x);
  for (const c of cs) { const [i, dx] = nearest(c.x, DOT_X); c.step = i + 1; c.dx = dx; }
  const fe = { value: null, per_sticker: cs.map(c => c.step), colours: cs.map(colourName), colour: null, confidence: "high", notes: [] };
  if (!cs.length) { fe.confidence = "low"; fe.notes.push("no sticker on the feeling row"); return fe; }
  const smalls = cs.filter(c => c.size === "small");
  let pick;
  if (smalls.length === 1) pick = smalls[0];
  else { const cnt = v => fe.per_sticker.filter(x => x === v).length; const best = [...new Set(fe.per_sticker)].sort((a, b) => cnt(b) - cnt(a) || a - b)[0]; pick = cs.find(c => c.step === best); }
  fe.value = pick.step; fe.colour = colourName(pick);
  if (cs.length > 1) { fe.confidence = "low"; fe.notes.push(`${cs.length} stickers on the feeling row`); }
  if (cs.some(c => Math.abs(c.dx) > 6)) { fe.confidence = "low"; fe.notes.push("feeling sticker between two dots"); }
  return fe;
}
function readCardLayout(circles, cut, layout) {
  const res = { layout, questions: [], flags: [] };
  const dys = circles.map(c => nearest(c.y, ROW_Y)[1]);
  let shift = dys.length ? median(dys) : 0;
  if (Math.abs(shift) < 3) shift = 0; else res.flags.push(`stickers sit ${Math.abs(shift).toFixed(0)} mm ${shift < 0 ? "above" : "below"} the rows; read with that shift`);
  const rows = [[], [], [], [], []];
  for (const c of circles) {
    const [r, dy] = nearest(c.y - shift, ROW_Y);
    c.size = c.d >= cut ? "big" : "small";
    if (Math.abs(dy) < 0.5 * (ROW_Y[1] - ROW_Y[0])) { c.row = r; rows[r].push(c); } else { c.row = null; res.flags.push(`sticker at ${c.x.toFixed(0)},${c.y.toFixed(0)} mm is on no row`); }
  }
  for (let r = 0; r < 4; r++) {
    const cs = rows[r];
    for (const c of cs) { const [i, dx] = nearest(c.x, DOT_X); c.step = i + 1; c.dx = dx; }
    const q = { q: r + 1, today: null, prediction: null, confidence: "high", notes: [], today_colour: null, prediction_colour: null };
    const bigs = cs.filter(c => c.size === "big"), smalls = cs.filter(c => c.size === "small");
    if (cs.some(c => Math.abs(c.dx) > 6)) { q.confidence = "low"; q.notes.push("sticker between two dots"); }
    if (cs.some(c => Math.abs(c.d - cut) < 1.2)) { q.confidence = "low"; q.notes.push("size between big and small"); }
    if (bigs.length === 1 && smalls.length === 1) {
      q.today = bigs[0].step; q.prediction = smalls[0].step; q.today_colour = colourName(bigs[0]); q.prediction_colour = colourName(smalls[0]);
      if (smalls[0].colour === "pale") q.notes.push("pale centre: read as a white small sticker on top");
    } else if (bigs.length === 1 && !smalls.length) {
      q.today = q.prediction = bigs[0].step; q.today_colour = q.prediction_colour = colourName(bigs[0]);
      q.confidence = "low"; q.notes.push("only a big sticker: read as prediction = today");
    } else if (smalls.length === 1 && !bigs.length) {
      q.today = q.prediction = smalls[0].step; q.prediction_colour = colourName(smalls[0]);
      q.confidence = "low"; q.notes.push("only a small sticker (a white big one under it?)");
    } else if (!cs.length) { q.confidence = "low"; q.notes.push("no sticker"); }
    else {
      const b = cs.reduce((a, c) => (c.d > a.d ? c : a)), s_ = cs.reduce((a, c) => (c.d < a.d ? c : a));
      q.today = b.step; q.prediction = s_.step; q.today_colour = colourName(b); q.prediction_colour = colourName(s_);
      q.confidence = "low"; q.notes.push(`${bigs.length} big + ${smalls.length} small: largest = today, smallest = prediction`);
    }
    res.questions.push(q);
  }
  if (layout === "feel") res.feel = readFeel(rows[4]);
  else {
    const ys = [...rows[4]].sort((a, b) => a.x - b.x);
    for (const c of ys) { const [i, dx] = nearest(c.x, YEAR_X); c.stop = YEAR_LABELS[i]; c.dx = dx; }
    const yr = { values: [...new Set(ys.map(c => c.stop))].sort((a, b) => a - b), per_sticker: ys.map(c => c.stop), confidence: "high", notes: [], colours: ys.map(colourName) };
    if (!ys.length) { yr.confidence = "low"; yr.notes.push("no sticker"); }
    if (ys.length > 1) { yr.notes.push(`${ys.length} stickers`); if (yr.values.length > 1 || ys.length > 2) yr.confidence = "low"; }
    if (ys.some(c => Math.abs(c.dx) > 4.5)) { yr.confidence = "low"; yr.notes.push("between two stops"); }
    if (ys.some(c => c.size === "big")) yr.notes.push("big sticker used");
    res.years = yr;
  }
  res.row_shift_mm = Math.round(shift * 10) / 10;
  res.stickers = circles.map(c => ({ ...c, x: Math.round(c.x * 10) / 10, y: Math.round(c.y * 10) / 10, d: Math.round(c.d * 10) / 10 }));
  return res;
}

// ---------- 6. one photo -> the read ----------
// data: RGBA bytes (ImageData.data); opts.guide: the on-screen card outline's corners in image
// pixels (TL, TR, BR, BL), used to search near it and as a fallback when no card edge is found.
export function readImageData(data, width, height, opts = {}) {
  const t0 = Date.now(), layout = opts.layout || LAYOUT;
  if (opts.stickerMM) configure({ stickerMM: opts.stickerMM });
  let crop = null, guide = opts.guide ? opts.guide.map(p => [...p]) : null;
  if (guide) {                                                   // search a margin around the outline only
    const xs = guide.map(p => p[0]), ys = guide.map(p => p[1]), mw = (Math.max(...xs) - Math.min(...xs)) * 0.3, mh = (Math.max(...ys) - Math.min(...ys)) * 0.3;
    crop = [Math.min(...xs) - mw, Math.min(...ys) - mh, Math.max(...xs) + mw, Math.max(...ys) + mh];
  }
  const im = fromRGBA(data, width, height, opts.maxSide || 1600, crop);
  const toIm = p => [(p[0] - im.x0) / im.scale, (p[1] - im.y0) / im.scale];
  const small = fromRGBA(data, width, height, 700, crop), k = im.w / small.w;
  // ways to find the card, best first; the first whose printed dots anchor the grid wins
  const tries = [];
  let c1 = findCardAuto(small);
  c1 = c1 && c1.map(p => [p[0] * k, p[1] * k]);
  if (c1 && guide) {                                             // a card far from the outline is something else
    const g = guide.map(toIm), gc = [g.reduce((a, p) => a + p[0], 0) / 4, g.reduce((a, p) => a + p[1], 0) / 4];
    if (!inQuad(c1, gc[0], gc[1])) c1 = null;
  }
  if (c1) tries.push([c1, "edge"]);
  if (guide) {
    const gs = guide.map(p => [(p[0] - small.x0) / small.scale, (p[1] - small.y0) / small.scale]);
    const c2 = findCardNearGuide(small, orderCorners(gs));
    if (c2) tries.push([c2.map(p => [p[0] * k, p[1] * k]), "edge near outline"]);
    tries.push([orderCorners(guide.map(toIm)), "outline"]);
  } else tries.push([[[0, 0], [im.w, 0], [im.w, im.h], [0, im.h]], "whole photo"]);   // card held close: it fills the frame
  if (!tries.length) return { ok: false, reason: "no-card", detail: "no card found: line the card up with the outline", ms: Date.now() - t0 };
  let res, flat, first; readImageData.log = [];
  for (const [corners, found] of tries) {
    const guessed = found === "outline" || found === "whole photo";
    const fl = flatten(im, corners, layout, guessed), info = fl.info;
    if (guessed && info.aligned) {
      // only the outline to go on: most dots matched and the title clearly at the top only
      const other = (info.titles || []).filter(([t]) => t !== info.turned).map(([, v]) => v)[0] || 0;
      if (!(info.dots >= (layout === "feel" ? 16 : 13) && info.title_ink >= 2 * other)) info.aligned = false;
    }
    const circles = findCircles(fl.flat, fl.dark);
    const r = readCardLayout(circles, sizeCut(circles.map(c => c.d)), layout);
    r.dark_card = fl.dark; r.grid = info; r.found = found;
    // only the outline or the whole photo to go on, and the dots fit but not well enough to trust (a card
    // much smaller than the frame, 11 Dec): take where the dots say the card is and read again from there
    if (guessed && !info.aligned && !tries.some(t => t[1] === "found by dots")) {
      const c2 = cornersFromDots(corners, info.fits || []);
      if (c2) tries.push([c2, "found by dots"]);
    }
    if (opts.debug) (readImageData.log = readImageData.log || []).push({ found, corners: corners.map(p => p.map(Math.round)), aligned: info.aligned, dots: info.dots, tried: info.tried });
    if (!first) first = [r, fl.flat];
    if (info.aligned) { res = r; flat = fl.flat; break; }
  }
  if (!res) {
    [res, flat] = first;
    res.flags.push("grid not anchored on the printed dots: check every field");
    res.questions.forEach(q => (q.confidence = "low"));
    (res.feel || res.years).confidence = "low";
  }
  const out = publicRead(res);
  out.ms = Date.now() - t0;
  if (opts.debug) { out.debug = res; out.flat = flat; }
  return out;
}

// The card's corners in the photo from a dot fit made on a flat warped from `corners` (with margin m):
// the fit maps the printed grid into that flat, so the card's own corners go the same way and back.
function cornersFromDots(corners, fits) {
  const f = fits.filter(x => x.pairs >= 10 && x.err < 1).sort((a, b) => b.pairs - a.pairs || a.err - b.err)[0];
  if (!f) return null;
  const Hm = homography([[0, 0], [W - 1, 0], [W - 1, H - 1], [0, H - 1]], corners); if (!Hm) return null;
  const M = f.m * S;
  const toPhoto = ([mx, my]) => {                               // a point in the fit's flat (card mm) -> photo px
    let fx = (mx + f.m) * S, fy = (my + f.m) * S;
    if (f.turned) { fx = f.w - 1 - fx; fy = f.h - 1 - fy; }
    const X = fx - M, Y = fy - M, z = Hm[6] * X + Hm[7] * Y + 1;
    return [(Hm[0] * X + Hm[1] * Y + Hm[2]) / z, (Hm[3] * X + Hm[4] * Y + Hm[5]) / z];
  };
  // the printed dots the fit matched, each with its place on the card: a perspective fit through them
  // (the photo's perspective and a bowed card defeat a straight-line fit at the card's far ends)
  const src = [], dst = [];
  for (const [gx, gy] of f.grid) {
    const px = f.A[0][0] * gx + f.A[0][1] * gy + f.A[0][2], py = f.A[1][0] * gx + f.A[1][1] * gy + f.A[1][2];
    let bd = 2.5, bj = -1; f.dots.forEach((d, j) => { const dd = hyp(d[0] - px, d[1] - py); if (dd < bd) { bd = dd; bj = j; } });
    if (bj >= 0) { src.push([gx, gy]); dst.push(toPhoto(f.dots[bj])); }
  }
  const Hp = src.length >= 8 && homographyLsq(src, dst);
  const out = [[0, 0], [CARD_W, 0], [CARD_W, CARD_H], [0, CARD_H]].map(([x, y]) => {
    if (Hp) { const z = Hp[6] * x + Hp[7] * y + 1; return [(Hp[0] * x + Hp[1] * y + Hp[2]) / z, (Hp[3] * x + Hp[4] * y + Hp[5]) / z]; }
    return toPhoto([f.A[0][0] * x + f.A[0][1] * y + f.A[0][2], f.A[1][0] * x + f.A[1][1] * y + f.A[1][2]]);
  });
  const [wq, hq] = quadWH(out);
  return hq / wq > 1.2 && hq / wq < 1.65 ? out : null;
}

// The read the page uses: booth-record shape (today, prediction, feel, colours, check) plus
// per-row notes for "please confirm" prompts. No image, no sticker positions.
function publicRead(res) {
  const qs = res.questions, fe = res.feel;
  const check = qs.filter(q => q.confidence === "low").map(q => "Q" + q.q);
  if (fe && fe.confidence === "low") check.push("feel");
  if (res.years && res.years.confidence === "low") check.push("years");
  const out = {
    ok: !!res.grid.aligned, reason: res.grid.aligned ? null : "not-aligned",
    detail: res.grid.aligned ? null : "the printed dots were not found: move closer, avoid glare, hold the card flat",
    layout: res.layout,
    today: qs.map(q => q.today), prediction: qs.map(q => q.prediction),
    feel: fe ? fe.value : null,
    colours: { today: qs.map(q => q.today_colour), prediction: qs.map(q => q.prediction_colour), feel: fe ? fe.colour : null },
    check,
    notes: Object.fromEntries([...qs.map(q => ["Q" + q.q, q.notes]), ...(fe ? [["feel", fe.notes]] : [])].filter(([, n]) => n.length)),
    dark_card: res.dark_card, found: res.found, rows: res.grid.rows,
    questions: qs, years: res.years || null
  };
  return out;
}

// Browser entry point: a <video> (current frame), <img>, <canvas>, ImageBitmap or a Blob/File.
// Throws when the card could not be read (ok: false), unless opts.noThrow.
export async function readCard(source, opts = {}) {
  if (typeof Blob !== "undefined" && source instanceof Blob) {
    try { source = await createImageBitmap(source, { imageOrientation: "from-image" }); }
    catch (e) { source = await createImageBitmap(source); }               // older Safari: no options
  }
  const w = source.videoWidth || source.naturalWidth || source.width, h = source.videoHeight || source.naturalHeight || source.height;
  const k = Math.min(1, (opts.maxSide || 1600) * 1.5 / Math.max(w, h));      // read the photo at most ~2400 px
  const cw = Math.round(w * k), ch = Math.round(h * k);
  const cv = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(cw, ch) : Object.assign(document.createElement("canvas"), { width: cw, height: ch });
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, cw, ch);
  const data = ctx.getImageData(0, 0, cw, ch).data;
  const guide = opts.guide && opts.guide.map(p => [p[0] * k, p[1] * k]);
  const r = readImageData(data, cw, ch, { ...opts, guide });
  // the site's contract: a read that is not anchored throws (the page then goes to tapping, empty);
  // the error carries the read as `read` for a debug view. {noThrow: true} returns it instead.
  if (!r.ok && !opts.noThrow) throw Object.assign(new Error(r.detail || r.reason), { read: r });
  return r;
}

// The on-screen outline as the reader's `guide`: the corners of `outline` (an element drawn over
// the <video>) in the video's own pixels, for object-fit cover, contain or fill. Take it when the
// frame is captured, and pass it with that frame: readCard(canvas, { guide: guideFor(video, el) }).
export function guideFor(video, outline) {
  const vr = video.getBoundingClientRect(), r = outline.getBoundingClientRect();
  const vw = video.videoWidth, vh = video.videoHeight, fit = getComputedStyle(video).objectFit;
  let sx = vr.width / vw, sy = vr.height / vh;
  if (fit === "cover") sx = sy = Math.max(sx, sy); else if (fit !== "fill") sx = sy = Math.min(sx, sy);   // contain is the default for video
  const ox = (vr.width - vw * sx) / 2, oy = (vr.height - vh * sy) / 2;
  const P = (x, y) => [(x - vr.left - ox) / sx, (y - vr.top - oy) / sy];
  return [P(r.left, r.top), P(r.right, r.top), P(r.right, r.bottom), P(r.left, r.bottom)];
}

// Draw the flattened card and the read (for a debug view): pass the `flat` from {debug: true}.
export function drawFlat(flat, canvas) {
  canvas.width = flat.w; canvas.height = flat.h;
  const ctx = canvas.getContext("2d"), id = ctx.createImageData(flat.w, flat.h);
  for (let i = 0; i < flat.r.length; i++) { id.data[4 * i] = flat.r[i]; id.data[4 * i + 1] = flat.g[i]; id.data[4 * i + 2] = flat.b[i]; id.data[4 * i + 3] = 255; }
  ctx.putImageData(id, 0, 0);
}

// for tests only
export const _t = { fromRGBA, findCardAuto, flatten, warp, printedDots, inkMask, searchGrid, fitGrid, rotate180, orderCorners, GRID4, GRID5 };
