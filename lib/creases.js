// Knicke und Druckstellen: Zwei Fotos derselben Karte, einmal mit Licht von links, einmal von rechts.
// Das Gedruckte ist auf beiden gleich, ein Knick wirft dagegen verschiedene Schatten.
import { around, locate, settle } from "./condition.js";
import { boxes, gray } from "./shine.js";
import { homography, warp } from "./vision.js";

const W = 900, H = 1257, N = W * H, FULL = [0, 0, 1, 1], EDGE = 36; // ganz außen stört die Schnittkante
const median = v => { const s = [...v].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0; };
const soft = (a, r, times) => { for (let k = 0; k < times; k++) a = boxes(a, W, H, r); return a; };

/** Entzerrte Karte in Graustufen, auf Wunsch mit Verschiebung je Bildpunkt. */
function flat({ data, width, height }, M, move = null) {
  const out = new Float32Array(N);
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
    const [dx, dy] = move ? move(x, y) : [0, 0], u = (x + dx + 0.5) / W, v = (y + dy + 0.5) / H, z = M[6] * u + M[7] * v + 1;
    const px = Math.min(width - 1.001, Math.max(0, (M[0] * u + M[1] * v + M[2]) / z - 0.5)), py = Math.min(height - 1.001, Math.max(0, (M[3] * u + M[4] * v + M[5]) / z - 0.5)), a = px | 0, b = py | 0, fx = px - a, fy = py - b, p = (b * width + a) * 4, q = p + width * 4;
    const at = o => data[o] * 0.299 + data[o + 1] * 0.587 + data[o + 2] * 0.114;
    out[i] = (at(p) * (1 - fx) + at(p + 4) * fx) * (1 - fy) + (at(q) * (1 - fx) + at(q + 4) * fx) * fy;
  }
  return out;
}

const COLS = 9, ROWS = 12, HALF = 40;
/** Restliche Verschiebung zwischen beiden Fotos in kleinen Feldern, auf Bruchteile eines Bildpunkts. */
function offsets(a, b, reach) {
  const fine = g => { const s = soft(g, 8, 2); return g.map((v, i) => v - s[i]); }, A = fine(a), B = fine(b), dx = [], dy = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const x = Math.round(50 + c * (W - 100) / (COLS - 1)), y = Math.round(50 + r * (H - 100) / (ROWS - 1)), size = 2 * reach + 1, score = new Float64Array(size * size);
    for (let j = -reach; j <= reach; j++) for (let i = -reach; i <= reach; i++) { let ab = 0, aa = 0, bb = 0; for (let v = -HALF; v < HALF; v += 2) for (let u = -HALF; u < HALF; u += 2) { const p = A[(y + v) * W + x + u], q = B[(y + v + j) * W + x + u + i] ?? 0; ab += p * q; aa += p * p; bb += q * q; } score[(j + reach) * size + i + reach] = ab / Math.sqrt(aa * bb + 1); }
    let k = 0; score.forEach((v, i) => { if (v > score[k]) k = i; });
    const i = k % size, j = k / size | 0, part = (l, m, r) => { const d = l - 2 * m + r; return d < -1e-9 ? 0.5 * (l - r) / d : 0; };
    dx.push(i - reach + (i > 0 && i < size - 1 ? part(score[k - 1], score[k], score[k + 1]) : 0)); dy.push(j - reach + (j > 0 && j < size - 1 ? part(score[k - size], score[k], score[k + size]) : 0));
  }
  const calm = d => d.map((_, k) => { const r = k / COLS | 0, c = k % COLS, near = []; for (let j = Math.max(0, r - 1); j <= Math.min(ROWS - 1, r + 1); j++) for (let i = Math.max(0, c - 1); i <= Math.min(COLS - 1, c + 1); i++) near.push(d[j * COLS + i]); return median(near); });
  const X = calm(dx), Y = calm(dy);
  return (x, y) => {
    const c = Math.min(COLS - 1.001, Math.max(0, (x - 50) / (W - 100) * (COLS - 1))), r = Math.min(ROWS - 1.001, Math.max(0, (y - 50) / (H - 100) * (ROWS - 1))), i = c | 0, j = r | 0, u = c - i, v = r - j, k = j * COLS + i;
    const mix = d => (d[k] * (1 - u) + d[k + 1] * u) * (1 - v) + (d[k + COLS] * (1 - u) + d[k + COLS + 1] * u) * v;
    return [mix(X), mix(Y)];
  };
}
const slope = g => { const e = new Float32Array(N); for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; e[i] = Math.hypot(g[i + 1] - g[i - 1], g[i + W] - g[i - W]) / 2; } return e; };

/** @returns {{problem}|{image, mask, lines: number[], texture}} lines: Längen in mm; mask: 5 = Knick */
export function creases(first, second, reference) {
  const places = [];
  for (const photo of [first, second]) {
    const found = locate(photo, reference), quad = found && settle(photo, found.quad, reference); if (!quad) return { problem: "suche" };
    if (Math.hypot(quad[1][0] - quad[0][0], quad[1][1] - quad[0][1]) < 700) return { problem: "klein" };
    places.push(homography(quad));
  }
  const a = flat(first, places[0]); let b = flat(second, places[1]);
  const coarse = offsets(a, b, 6); b = flat(second, places[1], coarse);
  const rest = offsets(a, b, 2); b = flat(second, places[1], (x, y) => { const [p, q] = rest(x, y), [r, s] = coarse(x, y); return [p + r, q + s]; });

  const A = soft(a, 1, 2), B = soft(b, 1, 2); let r = new Float32Array(N); for (let i = 0; i < N; i++) r[i] = Math.log((A[i] + 12) / (B[i] + 12));
  const wide = soft(r, 20, 3); for (let i = 0; i < N; i++) r[i] -= wide[i];
  // Dunkle und helle Farben glänzen verschieden. Dieser Anteil hängt nur von der Helligkeit ab.
  const steps = Array.from({ length: 33 }, () => []); for (let y = 60; y < H - 60; y += 3) for (let x = 60; x < W - 60; x += 3) { const i = y * W + x; steps[A[i] >> 3].push(r[i]); }
  const usual = steps.map(s => s.length > 30 ? median(s) : 0); for (let i = 0; i < N; i++) r[i] -= usual[A[i] >> 3];
  // An gedruckten Kanten und auf dunklen Flächen ist der Vergleich unsicher.
  const ea = slope(A), eb = slope(B), edge = around(ea.map((v, i) => Math.max(v, eb[i])), W, H, 1, false), dark = around(A, W, H, 4, true), trust = new Float32Array(N), value = new Float32Array(N);
  for (let i = 0; i < N; i++) { trust[i] = dark[i] > 75 ? Math.exp(-((edge[i] / 14) ** 2)) : 0; value[i] = r[i] * trust[i]; }
  let sum = 0, all = 0; for (let i = 0; i < N; i++) if (trust[i] > 0.8) { sum += r[i] * r[i]; all++; }
  const texture = Math.sqrt(sum / Math.max(1, all));

  if (texture < 0.01) return { problem: "licht" }; // Die Papierstruktur sieht auf beiden gleich aus: Die Lampe stand nicht auf verschiedenen Seiten.

  // Lange dünne Linien in 16 Richtungen: Mittelwert entlang der Linie gegen die Linien daneben
  const V = soft(value, 1, 2), T = soft(trust, 1, 2), strong = new Float32Array(N), REACH = 27, STEP = 3, SIDES = [-7, -4, 4, 7], pad = REACH + 9;
  for (let k = 0; k < 16; k++) {
    const t = Math.PI * k / 16, cos = Math.cos(t), sin = Math.sin(t), along = []; for (let l = -REACH; l <= REACH; l += STEP) along.push(Math.round(l * sin) * W + Math.round(l * cos));
    const mean = new Float32Array(N), cover = new Float32Array(N), beside = SIDES.map(d => Math.round(d * cos) * W - Math.round(d * sin));
    for (let y = REACH + 1; y < H - REACH - 1; y++) for (let x = REACH + 1; x < W - REACH - 1; x++) { const i = y * W + x; let s = 0, w = 0; for (const o of along) { s += V[i + o]; w += T[i + o]; } mean[i] = s / (w + 1); cover[i] = w / along.length; }
    for (let y = pad; y < H - pad; y++) for (let x = pad; x < W - pad; x++) { const i = y * W + x; if (cover[i] < 0.55) continue; let near = 0; for (const o of beside) near += mean[i + o]; const v = Math.abs(mean[i] - near / 4); if (v > strong[i]) strong[i] = v; }
  }
  // Gedruckte Linien des Originalbildes zählen nicht.
  const o = soft(gray(warp(reference, homography([[0, 0], [reference.width, 0], [reference.width, reference.height], [0, reference.height]]), FULL, W, H)), 1, 2), print = around(slope(o), W, H, 5, false);
  const mask = new Uint8Array(N), seen = new Uint8Array(N), lines = [], LOW = 0.022, HIGH = 0.026, LONG = 8 / 0.07; // eingestellt an einer Karte mit Knick und einer ohne
  for (let start = 0; start < N; start++) if (strong[start] > HIGH && !seen[start]) {
    const todo = [start], blob = []; seen[start] = 1; let x0 = W, x1 = 0, y0 = H, y1 = 0, on = 0;
    for (let i; (i = todo.pop()) != null;) {
      const x = i % W, y = i / W | 0; if (x < EDGE || y < EDGE || x >= W - EDGE || y >= H - EDGE) continue;
      blob.push(i); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); if (print[i] > 9) on++;
      for (let q = -2; q <= 2; q++) for (let p = -2; p <= 2; p++) { const j = i + q * W + p; if (j >= 0 && j < N && !seen[j] && strong[j] > LOW) { seen[j] = 1; todo.push(j); } }
    }
    const length = Math.hypot(x1 - x0, y1 - y0);
    if (!blob.length || length < LONG || on > blob.length * 0.5 || blob.length / length > 12) continue; // mindestens 8 mm lang und schmal
    lines.push(length * 0.07); for (const i of blob) mask[i] = 5;
  }
  return { image: warp(first, places[0], FULL, W, H), mask, lines: lines.sort((p, q) => q - p), texture };
}
