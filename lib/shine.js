// Vergleicht die fotografierte Karte mit dem Originalbild der Datenbank. Reverse-Holo-Karten haben im Textfeld ein aufgedrucktes Muster,
// das auf dem Originalbild fehlt. Es ist auch dann zu sehen, wenn gerade nichts glänzt.
import { homography, warp } from "./vision.js";

/** Die Karte wird mit etwas Rand ausgeschnitten, damit sie auch bei ungenauen Kanten ganz drauf ist. */
export const EDGE = 0.1, CROP = [528, 739];
const W = 360, H = 504, FULL = [0, 0, 1, 1];

export const gray = ({ data }) => { const g = new Float32Array(data.length / 4); for (let i = 0, p = 0; i < g.length; i++, p += 4) g[i] = data[p] * 0.299 + data[p + 1] * 0.587 + data[p + 2] * 0.114; return g; };
export function boxes(a, w, h, r) { // Mittelwert im Quadrat, erst waagerecht, dann senkrecht
  const b = new Float32Array(a.length), c = new Float32Array(a.length), n = 2 * r + 1;
  for (let y = 0; y < h; y++) { let s = 0; const o = y * w, at = x => a[o + (x < 0 ? 0 : x >= w ? w - 1 : x)]; for (let x = -r; x <= r; x++) s += at(x); for (let x = 0; x < w; x++) { b[o + x] = s / n; s += at(x + r + 1) - at(x - r); } }
  for (let x = 0; x < w; x++) { let s = 0; const at = y => b[(y < 0 ? 0 : y >= h ? h - 1 : y) * w + x]; for (let y = -r; y <= r; y++) s += at(y); for (let y = 0; y < h; y++) { c[y * w + x] = s / n; s += at(y + r + 1) - at(y - r); } }
  return c;
}
const soft = (a, r) => boxes(boxes(a, W, H, r), W, H, r);
const band = (a, small, large) => { const s = soft(a, small), l = soft(a, large); return s.map((v, i) => v - l[i]); };

/** Ähnlichkeit zweier Ausschnitte, unabhängig von Helligkeit und Kontrast. */
export function alike(a, aw, ax, ay, b, bw, bx, by, w, h, step = 1) {
  let n = 0, sa = 0, sb = 0, aa = 0, bb = 0, ab = 0;
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) { const p = a[(ay + y) * aw + ax + x], q = b[(by + y) * bw + bx + x]; n++; sa += p; sb += q; aa += p * p; bb += q * q; ab += p * q; }
  return (ab - sa * sb / n) / Math.sqrt(Math.max(1e-6, (aa - sa * sa / n) * (bb - sb * sb / n)));
}
const apply = (M, x, y) => { const z = M[6] * x + M[7] * y + 1; return [(M[0] * x + M[1] * y + M[2]) / z, (M[3] * x + M[4] * y + M[5]) / z]; };
/** Beste Abbildung Karte → Bild aus vielen Punktpaaren [u, v, x, y, Gewicht]; Ausreißer verlieren schrittweise ihr Gewicht. */
function fit(pairs) {
  let M = null, weights = pairs.map(p => p[4]);
  for (let round = 0; round < 6; round++) {
    const A = Array.from({ length: 8 }, () => new Float64Array(9));
    pairs.forEach(([u, v, x, y], i) => { for (const [r, t] of [[[u, v, 1, 0, 0, 0, -u * x, -v * x], x], [[0, 0, 0, u, v, 1, -u * y, -v * y], y]]) for (let a = 0; a < 8; a++) { for (let b = 0; b < 8; b++) A[a][b] += weights[i] * r[a] * r[b]; A[a][8] += weights[i] * r[a] * t; } });
    for (let c = 0; c < 8; c++) {
      let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      if (Math.abs(A[p][c]) < 1e-12) return M;
      [A[c], A[p]] = [A[p], A[c]];
      for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k]; }
    }
    M = A.map((r, i) => r[8] / r[i]);
    weights = pairs.map(([u, v, x, y, w]) => { const [a, b] = apply(M, u, v), d = Math.hypot(a - x, b - y) * W; return w / (1 + (d / 1.5) ** 2) ** 2; });
  }
  return M;
}

/** Richtet den Ausschnitt genau am Originalbild aus. Alle Angaben in Anteilen der Kartengröße. */
export function align(crop, reference) {
  const start = EDGE / (1 + 2 * EDGE), size = 1 / (1 + 2 * EDGE), quad = (x, y, w, h) => homography([[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([a, b]) => [a * crop.width, b * crop.height]));
  // Grob: Lage und Größe, damit auch Hüllen und ungenaue Kanten gehen
  const w = 72, h = 101, small = gray(warp(reference, homography([[0, 0], [reference.width, 0], [reference.width, reference.height], [0, reference.height]]), FULL, w, h));
  let best = { score: -1 };
  const look = (x, y, f) => { const score = alike(gray(warp(crop, quad(x, y, size * f, size * f), FULL, w, h)), w, 3, 3, small, w, 3, 3, w - 6, h - 6, 2); if (score > best.score) best = { score, x, y, f }; };
  for (const f of [0.86, 0.93, 1, 1.07]) for (const dx of [-0.05, 0, 0.05]) for (const dy of [-0.05, 0, 0.05]) look(start + size * (1 - f) / 2 + dx, start + size * (1 - f) / 2 + dy, f);
  for (const d of [0.025, 0.0125, 0.006]) for (let again = 0; again < 2; again++) { const { x, y, f } = best; for (const [a, b, c] of [[d, 0, 0], [-d, 0, 0], [0, d, 0], [0, -d, 0], [0, 0, d], [0, 0, -d]]) look(x + a - size * c / 2, y + b - size * c / 2, f + c); }
  // Fein: viele kleine Stellen einzeln suchen
  let M = quad(best.x, best.y, size * best.f, size * best.f);
  const target = gray(warp(reference, homography([[0, 0], [reference.width, 0], [reference.width, reference.height], [0, reference.height]]), FULL, W, H));
  for (const [reach, stride] of [[14, 2], [6, 1], [3, 1]]) {
    const now = gray(warp(crop, M, FULL, W, H)), pairs = [], P = 40;
    for (let gy = 0; gy < 9; gy++) for (let gx = 0; gx < 6; gx++) {
      const px = Math.round(16 + gx * (W - 32 - P) / 5), py = Math.round(16 + gy * (H - 32 - P) / 8);
      let top = { score: 0.5 };
      for (let dy = -reach; dy <= reach; dy += stride) for (let dx = -reach; dx <= reach; dx += stride) {
        if (px + dx < 0 || py + dy < 0 || px + dx + P > W || py + dy + P > H) continue;
        const score = alike(target, W, px, py, now, W, px + dx, py + dy, P, P, 2);
        if (score > top.score) top = { score, dx, dy };
      }
      if (top.dx == null) continue;
      const u = (px + P / 2) / W, v = (py + P / 2) / H, [x, y] = apply(M, u + top.dx / W, v + top.dy / H);
      pairs.push([u, v, x / crop.width, y / crop.height, top.score ** 4]);
    }
    if (pairs.length < 10) return null;
    const N = fit(pairs);
    if (!N) return null;
    M = [N[0] * crop.width, N[1] * crop.width, N[2] * crop.width, N[3] * crop.height, N[4] * crop.height, N[5] * crop.height, N[6], N[7]];
  }
  return { card: warp(crop, M, FULL, W, H), target, M };
}

function rest(a, b, use) { // was von a übrig bleibt, wenn man b so gut wie möglich abzieht
  let pp = 0, pq = 0, n = 0, s = 0, ss = 0;
  for (let i = 0; i < a.length; i++) if (use(i)) { pq += a[i] * b[i]; pp += b[i] * b[i]; }
  const f = Math.max(0, Math.min(1.5, pq / (pp + 1)));
  for (let i = 0; i < a.length; i++) if (use(i)) { const d = a[i] - f * b[i]; n++; s += d; ss += d * d; }
  return n > 1500 ? Math.sqrt(Math.max(0, ss / n - (s / n) ** 2)) : null;
}

/** "reverse": Muster klar da. "flach": sicher kein Muster, also Normal oder Holo. "": nicht sicher.
 *  Geeicht an echten Karten ab Karmesin & Purpur: Reverse 4,8 bis 8,0, alle anderen 1,3 bis 2,1. Lichtflecken senken die Übereinstimmung, deshalb zählt sie mit. */
export function finishOf(m, info) {
  if (m?.pattern == null) return "";
  if (m.match >= 0.82 && m.pattern >= 3.9 && m.sharp >= 0.25) return "reverse";
  // Fehlt das Muster, sagt das nur dort etwas aus, wo es nachgemessen ist: Pokémon ab 2023, ohne Sets mit eigenen Ball-Mustern.
  const known = /^sv\d/.test(info?.set?.id ?? "") && /^Pok[eé]mon$/i.test(info?.category ?? "") && !info.variants_detailed?.some(v => /reverse/i.test(v.type) && v.foil);
  return known && m.pattern <= 2.7 && m.sharp >= 0.25 ? "flach" : "";
}

/** @returns null, wenn Karte und Originalbild nicht zusammenpassen, sonst { match, pattern, sharp }.
 *  match: Übereinstimmung 0…1; pattern: Stärke des Musters im Textfeld; sharp: wie viel vom Kontrast der Schrift ankommt (unscharf oder dunkel = klein) */
export function measure(crop, reference) {
  const found = align(crop, reference);
  if (!found) return null;
  const a = gray(found.card), b = found.target, inside = (x0, y0, x1, y1) => i => { const x = i % W / W, y = (i / W | 0) / H; return x > x0 && x < x1 && y > y0 && y < y1; };
  const match = alike(a, W, 12, 12, b, W, 12, 12, W - 24, H - 24, 2);
  if (match < 0.7) return { match, pattern: null, sharp: null };
  // Schrift und Linien aussparen: nur ruhige Flächen des Originalbilds zählen
  const quiet = new Uint8Array(b.length), R = 4;
  for (let y = R; y < H - R; y++) for (let x = R; x < W - R; x++) { let low = 255, high = 0; for (let k = -R; k <= R; k += 2) for (let l = -R; l <= R; l += 2) { const v = b[(y + k) * W + x + l]; if (v < low) low = v; if (v > high) high = v; } quiet[y * W + x] = high - low < 45 ? 1 : 0; }
  const text = inside(0.085, 0.53, 0.915, 0.83), A = band(a, 1, 12), B = band(b, 1, 12);
  let pq = 0, qq = 0; for (let i = 0; i < a.length; i++) if (text(i) && !quiet[i]) { pq += A[i] * B[i]; qq += B[i] * B[i]; }
  const sharp = pq / (qq + 1), raw = rest(band(a, 1, 12), band(b, 1, 12), i => quiet[i] && text(i));
  return { match, sharp, pattern: raw == null || sharp < 0.2 ? null : raw / sharp };
}
