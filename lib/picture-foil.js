// Folie mit Muster im Bild, ohne Logo: FireRed & LeafGreen (ex6). Vergleicht die feine Zeichnung im Bildfenster mit dem Katalogbild.
// Gemessen an 153 echten matten Karten: kein Fehlalarm. Echte Folie: bisher nur ein Mauzi.
import { gray, boxes } from "./shine.js";
const W = 360, H = 504;
/** Bildfenster der Karten aus ex6, ohne den Rahmen */
const PICTURE = [0.12, 0.125, 0.88, 0.455];
const TEXT = [0.085, 0.53, 0.915, 0.83];
const soft = (a, r) => boxes(boxes(a, W, H, r), W, H, r);
const fine = a => { const l = a.map(v => Math.log(v + 8)), s = soft(l, 1), g = soft(l, 4); return s.map((v, i) => v - g[i]); };
const extreme = (a, r, pick) => { // größter oder kleinster Wert im Quadrat
  const b = new Float32Array(a.length), c = new Float32Array(a.length);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let m = a[y * W + x]; for (let k = Math.max(0, x - r); k <= Math.min(W - 1, x + r); k++) m = pick(m, a[y * W + k]); b[y * W + x] = m; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let m = b[y * W + x]; for (let k = Math.max(0, y - r); k <= Math.min(H - 1, y + r); k++) m = pick(m, b[k * W + x]); c[y * W + x] = m; }
  return c;
};
function compare(A, B, use, [x0, y0, x1, y1]) { // Rest von A ohne B (in %) und Ähnlichkeit der feinen Zeichnung
  let n = 0, all = 0, sa = 0, sb = 0, ab = 0, aa = 0, bb = 0; const at = [];
  for (let y = Math.ceil(y0 * H); y < y1 * H; y++) for (let x = Math.ceil(x0 * W); x < x1 * W; x++) { const i = y * W + x; all++; if (!use(i)) continue; const p = A[i], q = B[i]; at.push(i); n++; sa += p; sb += q; ab += p * q; aa += p * p; bb += q * q; }
  if (n < 1500) return { left: null, same: null, area: n / all };
  const f = Math.max(0, Math.min(1.5, ab / (bb + 1e-6))); let sum = 0; for (const i of at) sum += Math.min(0.36, (A[i] - f * B[i]) ** 2);
  return { left: 100 * Math.sqrt(sum / n), same: (ab - sa * sb / n) / Math.sqrt(Math.max(1e-9, (aa - sa * sa / n) * (bb - sb * sb / n))), area: n / all };
}
/** Ein Foto ohne Lampe gegen das Katalogbild. @param found Ergebnis von align()
 *  @returns { left: Rest auf ruhigen Flächen, same: Ähnlichkeit der feinen Zeichnung, text: Rest im Textfeld, light: Helligkeit des Bilds } */
export function foilPicture({ card, target }) {
  const a = gray(card), A = fine(a), B = fine(target), high = extreme(target, 3, Math.max), low = extreme(target, 3, Math.min), hot = extreme(a, 2, Math.max);
  const [x0, y0, x1, y1] = PICTURE, v = []; for (let y = Math.ceil(y0 * H); y < y1 * H; y += 2) for (let x = Math.ceil(x0 * W); x < x1 * W; x += 2) v.push(a[y * W + x]); v.sort((p, q) => p - q);
  const { left, area } = compare(A, B, i => high[i] - low[i] < 45 && hot[i] < 248, PICTURE), { same } = compare(A, B, i => hot[i] < 248, PICTURE);
  const text = compare(A, B, i => high[i] - low[i] < 45 && hot[i] < 248, TEXT).left; // hartes Licht und Kratzer heben auch das matte Textfeld
  return { left, same, area, text, light: v[v.length >> 1] };
}
/** Nur der Nachweis zählt: „ja“ oder „weiß nicht“. Kein Muster zu sehen heißt nicht matt, denn die Folie zeigt es nur bei passendem Licht. */
export const foilSure = m => m?.left >= 8 && m.same <= 0.8 && m.text != null && m.text <= m.left / 2 && m.light >= 25 && m.light < 100 && m.area >= 0.15;
