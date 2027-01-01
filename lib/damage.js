// Schäden beim Scannen: legt das Kamerabild genau auf das Originalbild und lässt ein kleines neuronales Netz die Stellen suchen, die nicht zum Druck gehören.
// Gemeldet wird nur, was auf dem Bild zu sehen ist. Kein Fund heißt nie, dass die Karte fehlerfrei ist.
import { align, boxes, fits } from "./shine.js";
import { homography, warp } from "./vision.js";

export const VIEW = [480, 656], EDGE = 16; // Karte 448 × 624 Punkte, ringsum 16 Punkte Umgebung
const [W, H] = VIEW, CELL = 8, CW = W / CELL, CH = H / CELL, KW = W - 2 * EDGE, KH = H - 2 * EDGE, FRAME = [-EDGE / KW, -EDGE / KH, 1 + EDGE / KW, 1 + EDGE / KH];
/** Liegt der Punkt auf der Karte? Ecken sind rund. `off` rückt die Grenze nach innen. */
const inside = (x, y, off = 0) => {
  const r = 21, a = EDGE + r, b = W - EDGE - r, c = H - EDGE - r, dx = x < a ? a - x : x > b ? x - b : 0, dy = y < a ? a - y : y > c ? y - c : 0;
  return x >= EDGE + off && y >= EDGE + off && x <= W - EDGE - off && y <= H - EDGE - off && (!dx || !dy || dx * dx + dy * dy <= (r - off) ** 2);
};
const CARD = Uint8Array.from({ length: W * H }, (_, i) => inside(i % W, i / W | 0)), CORE = Uint8Array.from({ length: W * H }, (_, i) => inside(i % W, i / W | 0, 4));

/** Mittelwerte je Feld, weich verteilt. Punkte außerhalb der Karte zählen nicht. */
function smooth(at) {
  const a = new Float32Array(CW * CH);
  for (let i = 0; i < W * H; i++) if (CORE[i]) a[((i / W | 0) / CELL | 0) * CW + ((i % W) / CELL | 0)] += at(i) / CELL ** 2;
  // Rand mit Nullen, damit Foto und Original gleich behandelt werden
  const P = 11, w = CW + 2 * P, h = CH + 2 * P, big = new Float32Array(w * h); for (let y = 0; y < CH; y++) big.set(a.subarray(y * CW, (y + 1) * CW), (y + P) * w + P);
  const cut = b => { const o = new Float32Array(w * h); for (let y = P; y < P + CH; y++) for (let x = P; x < P + CW; x++) o[y * w + x] = b[y * w + x]; return o; };
  const s = boxes(cut(boxes(big, w, h, 5)), w, h, 5), out = new Float32Array(CW * CH); for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) out[y * CW + x] = s[(y + P) * w + x + P];
  return out;
}
const WEIGHT = smooth(() => 1);

/** Gleicht Schatten, Lampe und Farbstich großflächig ans Originalbild an. @returns Eingabe des Netzes und das ausgeglichene Foto */
export function prepare(photo, original) {
  const x = new Float32Array(6 * W * H), view = new Uint8ClampedArray(4 * W * H).fill(255);
  for (let k = 0; k < 3; k++) {
    const a = smooth(i => photo[4 * i + k]), b = smooth(i => original[4 * i + k]), gain = a.map((v, i) => { const w = WEIGHT[i] + 1e-6; return Math.min(12, Math.max(0.25, (b[i] / w + 6) / (v / w + 6))); });
    for (let y = 0; y < H; y++) {
      const v = Math.min(CH - 1, Math.max(0, (y + 0.5) / CELL - 0.5)), y0 = Math.min(CH - 2, v | 0), fy = v - y0;
      for (let u = 0; u < W; u++) {
        const t = Math.min(CW - 1, Math.max(0, (u + 0.5) / CELL - 0.5)), x0 = Math.min(CW - 2, t | 0), fx = t - x0, p = y0 * CW + x0, i = y * W + u;
        const g = (gain[p] * (1 - fx) + gain[p + 1] * fx) * (1 - fy) + (gain[p + CW] * (1 - fx) + gain[p + CW + 1] * fx) * fy, n = Math.min(383, photo[4 * i + k] * g);
        x[k * W * H + i] = n / 128 - 1; x[(k + 3) * W * H + i] = CARD[i] ? original[4 * i + k] / 128 - 1 : -2; view[4 * i + k] = n;
      }
    }
  }
  return { x, view: { data: view, width: W, height: H } };
}

export class DamageNet {
  constructor(ort, session) { this.ort = ort; this.session = session; }
  /** @param crop Karte mit Rand, wie für den Vergleich mit dem Originalbild ausgeschnitten @returns null, wenn beide nicht zusammenpassen, sonst { map, view } */
  async look(crop, reference) {
    const found = align(crop, reference); if (!found || fits(found) < 0.6) return null;
    const photo = warp(crop, found.M, FRAME, W, H), original = warp(reference, homography([[0, 0], [reference.width, 0], [reference.width, reference.height], [0, reference.height]]), FRAME, W, H);
    const { x, view } = prepare(photo.data, original.data), y = (await this.session.run({ x: new this.ort.Tensor("float32", x, [1, 6, H, W]) })).y.data;
    return { map: Float32Array.from(y, v => 1 / (1 + Math.exp(-v))), ground: ground(original.data, photo.data), view };
  }
}

// Das Netz sucht auch Knicke und Kratzer (dritte Karte). An echten Fotos ist das nicht belegt, deshalb meldet die App sie nicht.
const KINDS = ["Weiße Stellen", "Flecken oder Schmutz"], NAMES = { ol: "Ecke oben links", or: "Ecke oben rechts", ur: "Ecke unten rechts", ul: "Ecke unten links", o: "Rand oben", r: "Rand rechts", u: "Rand unten", l: "Rand links", bild: "obere Hälfte", text: "untere Hälfte" };
/** Ab wann ein Feld zählt und wie viel an einer Stelle zusammenkommen muss. Gezählt wird nur am Rand: Innen sind helle Stellen meist Spiegelungen und dunkle oft ein Stempel oder andere Schrift. */
const PALE = 0.72, LEAK = 0.75, BUSY = 90, MOST = 12, LIMITS = [{ cell: 0.7, sum: 4, rim: true }, { cell: 0.7, sum: 2.5, rim: true }];

function placeOf(x, y) {
  const m = EDGE / CELL, a = x - m, b = CW - m - 1 - x, c = y - m, d = CH - m - 1 - y, near = 7, rim = 3; // Felder zu rund 1,1 mm
  const side = [[a, "l"], [b, "r"], [c, "o"], [d, "u"]].sort((p, q) => p[0] - q[0]);
  if (Math.min(c, d) < near && Math.min(a, b) < near && side[0][0] < rim + 1) return (c < d ? "o" : "u") + (a < b ? "l" : "r");
  return side[0][0] < rim ? side[0][1] : y < CH * 0.52 ? "bild" : "text";
}

/** Wo lässt sich ein Schaden überhaupt vom Druck unterscheiden? Weiß nicht auf hellem Grau und Silber, Flecken und Linien nicht in Schrift und feinen Zeichnungen.
 *  Liegt neben der Karte etwas ebenso Helles (weißer Ständer), kann eine helle Stelle auch der Untergrund sein.
 *  @param original Originalbild in der Größe VIEW @param photo Foto dazu @returns je Feld { pale, busy } und die Farben des Fotos auf der Karte und daneben */
export function ground(original, photo) {
  const n = CW * CH, low = new Float32Array(n).fill(255), high = new Float32Array(n), sum = new Float32Array(3 * n), pale = new Uint8Array(n), busy = new Uint8Array(n), on = new Float32Array(4 * n), off = new Float32Array(4 * n);
  for (let i = 0; i < W * H; i++) {
    const q = ((i / W | 0) / CELL | 0) * CW + ((i % W) / CELL | 0), to = CARD[i] ? on : off; for (let c = 0; c < 3; c++) to[4 * q + c] += photo[4 * i + c]; to[4 * q + 3]++;
    if (!CARD[i]) continue;
    const [r, g, b] = original.subarray(4 * i, 4 * i + 3), v = 0.299 * r + 0.587 * g + 0.114 * b;
    low[q] = Math.min(low[q], v); high[q] = Math.max(high[q], v); sum[q] += r; sum[q + n] += g; sum[q + 2 * n] += b;
  }
  for (let q = 0; q < n; q++) {
    const c = [sum[q], sum[q + n], sum[q + 2 * n]].map(v => v / CELL ** 2), most = Math.max(...c); pale[q] = most > 100 && Math.min(...c) > PALE * most ? 1 : 0;
    let a = 255, b = 0; for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) { const p = q + y * CW + x; if (p >= 0 && p < n && high[p]) { a = Math.min(a, low[p]); b = Math.max(b, high[p]); } } busy[q] = b - a > BUSY ? 1 : 0;
  }
  return { pale, busy, on, off };
}
/** Sieht die Stelle aus wie das, was direkt daneben liegt? */
function leaks(cells, box, on, off) {
  const a = [0, 0, 0, 0], b = [0, 0, 0, 0]; for (const q of cells) for (let c = 0; c < 4; c++) a[c] += on[4 * q + c];
  for (let y = Math.max(0, box[1] - 2); y < Math.min(CH, box[3] + 2); y++) for (let x = Math.max(0, box[0] - 2); x < Math.min(CW, box[2] + 2); x++) for (let c = 0; c < 4; c++) b[c] += off[4 * (y * CW + x) + c];
  if (!a[3] || !b[3]) return false;
  const tint = v => v[2] / (v[0] + v[1] + v[2] + 1), light = v => (v[0] + v[1] + v[2]) / v[3]; // Blauanteil: trennt Papier und Ständer von gelbem Rand
  return light(b) > LEAK * light(a) && tint(b) > tint(a) - 0.04;
}
/** Fasst benachbarte Felder zu Fundstellen zusammen. @returns { places: [Art, Ort, [x0, y0, x1, y1] in Anteilen des Bildes][], total: Summe über alle } */
export function places(raw, { pale, busy, on, off } = {}, limits = LIMITS) {
  const found = [], n = CW * CH, map = raw.map((p, i) => i < n ? pale?.[i] ? 0 : p : busy?.[i % n] ? 0 : p);
  for (let k = 0; k < limits.length; k++) {
    const { cell, sum, rim } = limits[k], done = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      if (done[i] || map[k * n + i] < cell) continue;
      const todo = [i], cells = [], box = [CW, CH, 0, 0]; let s = 0, sx = 0, sy = 0; done[i] = 1;
      for (let j; (j = todo.pop()) != null;) {
        const x = j % CW, y = j / CW | 0, p = map[k * n + j]; cells.push(j); s += p; sx += p * x; sy += p * y;
        box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x + 1); box[3] = Math.max(box[3], y + 1);
        for (let b = Math.max(0, y - 2); b <= Math.min(CH - 1, y + 2); b++) for (let a = Math.max(0, x - 2); a <= Math.min(CW - 1, x + 2); a++) { const q = b * CW + a; if (!done[q] && map[k * n + q] >= cell) { done[q] = 1; todo.push(q); } }
      }
      const name = placeOf(sx / s, sy / s); if (s >= sum && !(rim && ["bild", "text"].includes(name)) && !(k === 0 && on && leaks(cells, box, on, off))) found.push({ k, s, name, box });
    }
  }
  found.sort((a, b) => b.s - a.s); found.splice(MOST);
  return { places: found.map(f => [f.k, f.name, f.box.map((v, i) => +(v / (i % 2 ? CH : CW)).toFixed(3))]), total: Math.round(found.reduce((s, f) => s + f.s, 0)) };
}
/** Nur die Orte, jeder einmal */
export const spots = list => [...new Set(list.map(p => NAMES[p[1]]))].join(", ");
const AREAS = ["Ecken", "Kanten", "Flecken"], ORDER = ["EX", "GD", "LP"];
/** Zustand je Bereich nach der Cardmarket-Skala, mit denselben Flächen wie `grade` in condition.js (ein Feld ist rund 1,2 mm²). `total` wird nach der Größe der Stellen aufgeteilt. Nur die Vorderseite, und nie besser als „Excellent“.
 *  @returns [Bereich, Stufe, Fundstellen][], nur Bereiche mit Fund */
export function areas({ places, total }) {
  const size = ([, , [a, b, c, d]]) => (c - a) * (d - b) || 1e-4, all = places.reduce((s, p) => s + size(p), 0), sums = [0, 0, 0], of = p => p[0] === 1 ? 2 : p[1].length === 2 ? 0 : 1;
  for (const p of places) sums[of(p)] += total * size(p) / all;
  return sums.map((s, i) => [AREAS[i], s > 25 ? "LP" : s > 7 ? "GD" : "EX", places.filter(p => of(p) === i)]).filter(a => a[2].length);
}
/** Vorschlag für die ganze Karte: Der schwächste Bereich entscheidet. */
export const suggestion = damage => ORDER[Math.max(0, ...areas(damage).map(a => ORDER.indexOf(a[1])))];
/** Prüft gespeicherte Funde aus einer Sicherung. */
export function checked(d) {
  if (!Array.isArray(d?.places) || !d.places.length || d.places.length > MOST || !Number.isFinite(d.at) || !Number.isFinite(d.total)) return null;
  const list = d.places.filter(p => Array.isArray(p) && KINDS[p[0]] && Object.hasOwn(NAMES, p[1]) && Array.isArray(p[2]) && p[2].length === 4 && p[2].every(v => v >= 0 && v <= 1));
  return list.length === d.places.length ? { places: list.map(([k, n, b]) => [k, n, [...b]]), total: d.total, at: d.at, ...(typeof d.key === "string" && d.key.length < 40 ? { key: d.key } : {}), ...(d.seen === true ? { seen: true } : {}) } : null;
}
