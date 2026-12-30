// Vergleicht das Aussehen der ganzen Karte mit allen Katalogbildern. Jedes Bild ist auf 96 Zahlen verdichtet, daher geht das offline.
// Welche Zahlen das sind, ist an 174.000 künstlichen, zum Teil abgeschnittenen oder verdeckten Aufnahmen aller Katalogkarten im dunklen Kartenständer gelernt (tools/train-looks.py): Was Licht, Schieflage und Spiegelung verändern, zählt wenig.
import { homography, warp } from "./vision.js";

const W = 12, H = 16;
export const RAW = W * H + 2 * (W / 2) * (H / 2);

/** Grobe Helligkeits- und Farbverteilung, unabhängig von Beleuchtung und Farbstich. */
export function describe(image, quad, area = [0.03, 0.03, 0.97, 0.97]) {
  const { data } = warp(image, homography(quad), area, W * 4, H * 4), out = new Float32Array(RAW), color = [W * H, W * H + W * H / 4];
  for (let y = 0; y < H * 4; y++) for (let x = 0; x < W * 4; x++) {
    const p = (y * W * 4 + x) * 4, r = data[p], g = data[p + 1], b = data[p + 2], l = 0.299 * r + 0.587 * g + 0.114 * b, c = (y >> 3) * (W / 2) + (x >> 3);
    out[(y >> 2) * W + (x >> 2)] += l / 16; out[color[0] + c] += (b - l) / 64; out[color[1] + c] += (r - l) / 64;
  }
  const normalize = (from, to, weight) => {
    let mean = 0, square = 0;
    for (let i = from; i < to; i++) mean += out[i] / (to - from);
    for (let i = from; i < to; i++) { out[i] -= mean; square += out[i] ** 2; }
    const f = weight / Math.sqrt(square + 1);
    for (let i = from; i < to; i++) out[i] *= f;
  };
  normalize(0, W * H, 1); normalize(W * H, RAW, 0.8); // Farbanteile gemeinsam: ihr Verhältnis zueinander trägt die Energieart
  return out;
}

/** Rechnet die gelernte Ähnlichkeit auf die gewohnte Skala um: Eine fremde Karte erreicht denselben Wert gleich selten wie vor dem Training. */
const CURVE = [[-1, -1], [0.54, 0.54], [0.634, 0.599], [0.781, 0.661], [0.871, 0.736], [0.919, 0.821], [0.945, 0.882], [0.956, 0.909], [1, 1], [2, 1]];
const scaled = v => { let i = 1; while (v > CURVE[i][0]) i++; const [a, b] = CURVE[i - 1], [c, d] = CURVE[i]; return b + (v - a) / (c - a) * (d - b); };

export const ENERGY = [
  ["pflanze", "Pflanzen-Energie"], ["feuer", "Feuer-Energie"], ["wasser", "Wasser-Energie"], ["elektro", "Elektro-Energie"], ["psycho", "Psycho-Energie"],
  ["kampf", "Kampf-Energie"], ["finsternis", "Finsternis-Energie"], ["metall", "Metall-Energie"], ["fee", "Feen-Energie"],
].map(([id, name]) => ({ id, name }));
// Der Katalog nennt dieselbe Energie je nach Set „Kampf-Energie“, „Basis-Kampf-Energie“ oder „Basis-Fighting-Energie“, auf Chinesisch „基本【鬥】能量“.
const energyNames = [["pflanzen?|grass", "草"], ["feuer|fire", "炎|火"], ["wasser|water", "水"], ["elektro|lightning", "雷"], ["psycho|psychic", "超"], ["kampf|fighting", "闘|鬥|斗"], ["finsternis|darkness", "悪|惡|恶"], ["metall?", "鋼|金属"], ["feen|fairy", "フェアリー|妖精"]]
  .map(([west, east]) => new RegExp(`^(?:(?:basis-|basic )?(?:${west})-?\\s?(?:energie|energy)|基本【?(?:${east})】?(?:エネルギー|能量))\\*?$`, "i"));
/** Art einer Basis-Energie nach ihrem Katalognamen, sonst −1. */
export const energyType = names => energyNames.findIndex(r => names.some(n => r.test(n)));
/** Farbton je Energieart (Beginn, Breite in Grad), im warmen Halbdunkel des Kartenständers gemessen: Feuer 3, Kampf 18, Elektro 38, Wasser 196, Psycho 333. Finsternis und Metall sind zu blass dafür. */
const HUES = [[65, 100], [340, 34], [170, 65], [27, 38], [255, 85], [9, 24], null, null, [290, 60]];
/** Farbton der Karte rund um das Symbol, null wenn blass oder uneinheitlich. */
export function tint(image, quad) {
  const H = homography(quad); let x = 0, y = 0, n = 0, all = 0;
  for (let v = 0.25; v < 0.75; v += 0.02) for (let u = 0.16; u < 0.86; u += 0.02) {
    const z = H[6] * u + H[7] * v + 1, px = Math.round((H[0] * u + H[1] * v + H[2]) / z), py = Math.round((H[3] * u + H[4] * v + H[5]) / z);
    if (px < 0 || py < 0 || px >= image.width || py >= image.height) continue;
    const o = (py * image.width + px) * 4, r = image.data[o], g = image.data[o + 1], b = image.data[o + 2], top = Math.max(r, g, b), d = top - Math.min(r, g, b); all++;
    if (top < 45 || d < 0.45 * top) continue;
    const a = (top === r ? (g - b) / d : top === g ? 2 + (b - r) / d : 4 + (r - g) / d) * Math.PI / 3; x += Math.cos(a); y += Math.sin(a); n++;
  }
  return n >= 0.45 * all && n > 200 && Math.hypot(x, y) >= 0.96 * n ? (Math.atan2(y, x) * 180 / Math.PI + 360) % 360 : null;
}

/** Hier sitzt bei Basis-Energien das große Symbol. */
export const SYMBOL = [0.2, 0.27, 0.8, 0.73];

/** Freie Plätze für Karten, deren Aussehen erst beim Benutzen gelernt wird */
const SPARE = 240;

export class Looks {
  /** Aufbau: Anzahl, Maße (Uint32) · Mittelwert, Achsen (Float32) · Kartennummern (Uint32) · Merkmale (Int8) · Energiearten (Uint8) · Symbole (Int8)
   *  @param cards Katalogkarten; im Hintergrundprozess nicht nötig */
  constructor(buffer, cards = null) {
    const [count, size, symbols] = new Uint32Array(buffer, 0, 3); let o = 12;
    this.known = count; this.count = count + SPARE; this.size = size; // hinten Platz für Gelerntes, damit alle Werte immer gleich viele sind
    this.mean = new Float32Array(buffer, o, RAW); o += RAW * 4;
    this.axes = new Float32Array(buffer, o, RAW * size); o += RAW * size * 4;
    this.owners = new Uint32Array(this.count); this.owners.set(new Uint32Array(buffer, o, count)); o += count * 4;
    this.features = new Int8Array(this.count * size); this.features.set(new Int8Array(buffer, o, count * size)); o += count * size;
    this.types = new Uint8Array(buffer, o, symbols); o += symbols;
    this.symbols = new Int8Array(buffer, o, symbols * RAW);
    this.cards = cards; this.row = new Map();
    if (cards) for (let i = 0; i < count; i++) this.row.set(cards[this.owners[i]].id, i);
    // Aufsteigend stehen die Bilder von TCGdex, danach die aus der zweiten Quelle. Nur für die ersten gibt es in der App ein Bild zum Anzeigen.
    this.shown = count; for (let i = 1; i < count; i++) if (this.owners[i] < this.owners[i - 1]) { this.shown = i; break; }
    this.lengths = new Float32Array(this.count);
    for (let i = 0; i < count; i++) this.#measure(i);
  }
  /** Bildmerkmale → die gelernten Zahlen. Vier auf einmal, in gleicher Reihenfolge gerechnet: dasselbe Ergebnis, aber schneller. @returns Länge des Vektors q im Quadrat */
  #project(raw, q) {
    const { axes, mean, size } = this, d = new Float64Array(RAW); let sum = 0;
    for (let i = 0; i < RAW; i++) d[i] = raw[i] - mean[i];
    for (let k = 0; k < size; k += 4) {
      let a = 0, b = 0, c = 0, e = 0;
      for (let i = 0, o = k * RAW, p = o + RAW, r = p + RAW, t = r + RAW; i < RAW; i++) { const v = d[i]; a += v * axes[o + i]; b += v * axes[p + i]; c += v * axes[r + i]; e += v * axes[t + i]; }
      q[k] = a; q[k + 1] = b; q[k + 2] = c; q[k + 3] = e; sum = sum + a * a + b * b + c * c + e * e;
    }
    return sum;
  }
  #measure(i) { let s = 0; for (let k = 0; k < this.size; k++) s += this.features[i * this.size + k] ** 2; this.lengths[i] = Math.sqrt(s) || 1; }
  /** Trägt gelernte Bilder auf den freien Plätzen ein, in der App und im Hintergrundprozess gleich. @param list [{ card, features }] */
  learn(list) {
    if (this.cards) { for (const [id, r] of this.row) if (r >= this.known) this.row.delete(id); this.places ??= new Map(this.cards.map((c, i) => [c.id, i])); }
    this.features.fill(0, this.known * this.size); this.lengths.fill(1, this.known);
    list.slice(-SPARE).forEach(({ card, features }, i) => {
      if (features.length !== this.size || this.cards && (!this.places.has(card) || this.row.has(card))) return;
      const r = this.known + i; this.features.set(features, r * this.size); this.#measure(r);
      if (this.cards) { this.owners[r] = this.places.get(card); this.row.set(card, r); }
    });
  }
  /** Gibt es ein Katalogbild (kein gelerntes)? */
  pictured(id) { return this.row.get(id) < this.known; }
  /** Zeigt TCGdex ein Bild dieser Karte? */
  displayed(id) { return this.row.get(id) < this.shown; }
  /** Ähnlichkeit mit dieser Karte, null ohne Vergleichsbild. Ein gelerntes Bild stammt aus dem Halbdunkel: Es kann eine Karte bestätigen, aber keine ausschließen. */
  of(scores, id) { const r = this.row.get(id); return r == null || r >= this.known && !(scores[r] >= 0.6) ? null : scores[r]; }
  /** Aussehen der Karte an dieser Stelle, zum Lernen */
  mark(image, quad) {
    const q = new Float64Array(this.size); this.#project(describe(image, quad, [0.03, 0.03, 0.97, 0.97]), q);
    let top = 0; for (const v of q) top = Math.max(top, Math.abs(v));
    return Int8Array.from(Float32Array.from(q), v => Math.round(v / (top || 1) * 127));
  }
  has(id) { return this.row.has(id); }
  cardAt(row) { return this.cards[this.owners[row]]; }

  /** Ähnlichkeit (−1…1) zu jedem Katalogbild. Kleine Verschiebungen gleichen eine ungenaue Kante oder den Rand einer Hülle aus. */
  compare(image, quad) {
    const { size, features, lengths, count } = this, best = new Float32Array(count).fill(-1), all = [], long = [];
    for (const inset of [-0.02, 0.015, 0.05, 0.09]) for (const [dx, dy] of inset === 0.015 ? [[0, 0], [0.025, 0], [-0.025, 0], [0, 0.02], [0, -0.02]] : [[0, 0]]) {
      const q = new Float32Array(size); long.push(Math.sqrt(this.#project(describe(image, quad, [0.015 + inset + dx, 0.015 + inset + dy, 0.985 - inset + dx, 0.985 - inset + dy]), q)) || 1); all.push(q);
    }
    // Vier der acht Ausschnitte in einem Durchgang durch den Katalog
    for (let n = 0; n < 8; n += 4) {
      const [q0, q1, q2, q3] = all.slice(n), [l0, l1, l2, l3] = long.slice(n);
      for (let i = 0, o = 0; i < count; i++) {
        let a = 0, b = 0, c = 0, d = 0;
        for (let k = 0; k < size; k++, o++) { const f = features[o]; a += q0[k] * f; b += q1[k] * f; c += q2[k] * f; d += q3[k] * f; }
        const l = lengths[i]; let top = best[i];
        if ((a /= l0 * l) > top) top = a; if ((b /= l1 * l) > top) top = b; if ((c /= l2 * l) > top) top = c; if ((d /= l3 * l) > top) top = d;
        best[i] = top;
      }
    }
    for (let i = 0; i < best.length; i++) best[i] = scaled(best[i]);
    return best;
  }

  /** Rückt eine ungefähre Lage zurecht, bis die Karte ihrem Katalogbild am ähnlichsten sieht. Hilft, wo keine klare Kante zu sehen ist, etwa im Kartenstapel.
   *  @param row Zeile der schon erkannten Karte, oder mehrere, von denen eine passt  @param reach wie weit gesucht wird, in Kartenbreiten */
  refine(image, quad, row, reach = 0.15) {
    const rows = [row].flat(); let last = rows[0];
    const cx = quad.reduce((s, p) => s + p[0], 0) / 4, cy = quad.reduce((s, p) => s + p[1], 0) / 4, W = Math.hypot(quad[1][0] - quad[0][0], quad[1][1] - quad[0][1]);
    const place = ([dx, dy, zoom, turn]) => { const c = Math.cos(turn) * zoom, s = Math.sin(turn) * zoom; return quad.map(([x, y]) => [cx + dx * W + (x - cx) * c - (y - cy) * s, cy + dy * W + (x - cx) * s + (y - cy) * c]); };
    const rate = at => {
      const raw = describe(image, place(at), [0.03, 0.03, 0.97, 0.97]), q = new Float32Array(this.size), sum = this.#project(raw, q); let top = -1;
      for (const r of rows) { let dot = 0; for (let k = 0, o = r * this.size; k < this.size; k++, o++) dot += q[k] * this.features[o]; dot /= Math.sqrt(sum) * this.lengths[r] || 1; if (dot > top) { top = dot; last = r; } }
      return scaled(top);
    };
    const start = rate([0, 0, 1, 0]), tries = [];
    for (const zoom of [0.8, 0.88, 0.96, 1.05, 1.15]) for (let dy = -reach; dy <= reach + 0.001; dy += 0.05) for (let dx = -reach; dx <= reach + 0.001; dx += 0.05) tries.push({ at: [dx, dy, zoom, 0], score: rate([dx, dy, zoom, 0]) });
    let best = { at: [0, 0, 1, 0], score: start };
    for (let t of tries.sort((a, b) => b.score - a.score).slice(0, 3)) {
      for (let step = 1; step > 0.12; step /= 2) for (let better = true, n = 0; better && n < 6; n++) {
        better = false;
        for (const [i, size] of [[0, 0.025], [1, 0.025], [2, 0.03], [3, 0.02]]) for (const sign of [-1, 1]) { const at = [...t.at]; at[i] += sign * size * step; const score = rate(at); if (score > t.score) { t = { at, score }; better = true; } }
      }
      if (t.score > best.score) best = t;
    }
    rate(best.at); // merkt sich, welche Karte es war
    return { quad: place(best.at), score: best.score, before: start, row: last };
  }

  /** Legt mehrere Kandidaten einzeln passgenau über das Foto. Eine schiefe Karte im Stapel sieht ihrem Katalogbild sonst zu wenig ähnlich.
   *  @returns Ähnlichkeit je Zeile und die Lage der ähnlichsten Karte */
  fitEach(image, quad, rows) {
    const best = new Float32Array(rows.length).fill(-1), at = rows.map(() => [0, 0, 1, 0]), q = new Float32Array(this.size);
    const cx = quad.reduce((s, p) => s + p[0], 0) / 4, cy = quad.reduce((s, p) => s + p[1], 0) / 4, W = Math.hypot(quad[1][0] - quad[0][0], quad[1][1] - quad[0][1]);
    const place = ([dx, dy, zoom, turn]) => { const c = Math.cos(turn) * zoom, s = Math.sin(turn) * zoom; return quad.map(([x, y]) => [cx + dx * W + (x - cx) * c - (y - cy) * s, cy + dy * W + (x - cx) * s + (y - cy) * c]); };
    const rate = p => {
      const raw = describe(image, place(p), [0.03, 0.03, 0.97, 0.97]), sum = this.#project(raw, q);
      const length = Math.sqrt(sum) || 1;
      rows.forEach((r, j) => { let dot = 0; for (let k = 0, o = r * this.size; k < this.size; k++, o++) dot += q[k] * this.features[o]; dot /= length * this.lengths[r]; if (dot > best[j]) { best[j] = dot; at[j] = p; } });
    };
    for (const zoom of [0.88, 0.94, 1, 1.07]) for (const dy of [-0.09, -0.045, 0, 0.045, 0.09]) for (const dx of [-0.09, -0.045, 0, 0.045, 0.09]) rate([dx, dy, zoom, 0]);
    // Die drei ähnlichsten einzeln nachrücken, auch gedreht
    for (const j of [...rows.keys()].sort((a, b) => best[b] - best[a]).slice(0, 3)) for (let step = 1; step > 0.2; step /= 2) for (let n = 0; n < 5; n++) {
      const from = at[j], before = best[j];
      for (const [i, size] of [[0, 0.025], [1, 0.025], [2, 0.03], [3, 0.025]]) for (const sign of [-1, 1]) { const p = [...at[j]]; p[i] += sign * size * step; rate(p); }
      if (at[j] === from || best[j] - before < 0.001) break;
    }
    const top = best.indexOf(Math.max(...best)); best.forEach((v, i) => { best[i] = scaled(v); });
    return { scores: best, quad: place(at[top]), score: best[top], row: rows[top] };
  }

  /** Vergleicht mehrere mögliche Lagen. Nur ein wirklich guter Treffer verdrängt die erste, wahrscheinlichste Lage. */
  locate(image, quads) {
    let best = null, first = null;
    for (const [place, quad] of quads.entries()) {
      const scores = this.compare(image, quad), top = scores.reduce((a, b) => Math.max(a, b), -1);
      if (!best || top > best.top) best = { scores, place, top };
      first ??= best;
      if (top > 0.95) break; // eindeutig getroffen
    }
    return best.top >= 0.8 ? best : first;
  }

  /** Ähnlichkeit des großen Symbols zu jeder der neun Energiearten. */
  /** Zweite Hälfte der Werte: dasselbe, aber ohne die Energiearten, deren Farbe nicht zur Karte passt. Gilt nur für das Kugel-Motiv ab 2023. */
  energies(image, quad) {
    const best = new Float32Array(ENERGY.length).fill(-1);
    for (const d of [-0.03, 0, 0.03, 0.055, 0.08]) for (const [dx, dy] of [[0, 0], [0, 0.03], [0, -0.03], [0.03, 0], [-0.03, 0]]) {
      const raw = describe(image, quad, [SYMBOL[0] + d + dx, SYMBOL[1] + d + dy, SYMBOL[2] - d + dx, SYMBOL[3] - d + dy]);
      let length = 0; for (const v of raw) length += v * v;
      for (let i = 0; i < this.types.length; i++) {
        let s = 0, l = 0;
        for (let k = 0, o = i * RAW; k < RAW; k++, o++) { s += raw[k] * this.symbols[o]; l += this.symbols[o] ** 2; }
        best[this.types[i]] = Math.max(best[this.types[i]], s / Math.sqrt(length * l || 1));
      }
    }
    const hue = tint(image, quad), out = new Float32Array(2 * best.length);
    best.forEach((v, i) => { const r = HUES[i]; out[i] = v; out[best.length + i] = hue == null || !r || (hue - r[0] + 360) % 360 <= r[1] ? v : v - 0.3; });
    return out;
  }

  /** Beste Treffer, absteigend; bei Gleichstand der frühere zuerst. Alle rund 30.000 Werte zu sortieren dauerte je Aufnahme ein Vielfaches. */
  top(scores, n = 12) {
    const best = [];
    for (let i = 0; i < scores.length; i++) {
      const v = scores[i]; let k = best.length; if (k === n && !(v > scores[best[k - 1]])) continue;
      while (k && v > scores[best[k - 1]]) k--;
      best.splice(k, 0, i); if (best.length > n) best.pop();
    }
    return best.map(i => ({ card: this.cards[this.owners[i]], score: scores[i] }));
  }
}
