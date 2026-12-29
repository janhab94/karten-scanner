// Kleines neuronales Netz für das große Symbol der Basis-Energien. Gelernt an 332 Energiekarten aus 25 Jahren, künstlich verdunkelt, verdreht, verfärbt und mit Spiegelungen (tools/train-symbol.py).
import { homography } from "./vision.js";
const K = 20, AREA = [0.2, 0.27, 0.8, 0.73], OUT = 9;

export class SymbolNet {
  /** Aufbau: Eingänge, Zwischenschicht (Uint32) · Maßstab der beiden Gewichtstabellen (Float32) · Versatz (Float32) · Gewichte (Int8) */
  constructor(buffer) {
    const [size, hidden] = new Uint32Array(buffer, 0, 2), [a, b] = new Float32Array(buffer, 8, 2); let o = 16;
    this.size = size; this.hidden = hidden; this.a = a; this.b = b;
    this.first = new Float32Array(buffer, o, hidden); o += hidden * 4; this.last = new Float32Array(buffer, o, OUT); o += OUT * 4;
    this.w1 = new Int8Array(buffer, o, size * hidden); o += size * hidden; this.w2 = new Int8Array(buffer, o, hidden * OUT);
  }
  /** Wahrscheinlichkeit je Energieart, gemittelt über mehrere leicht verschobene Ausschnitte. */
  read(image, quad) {
    const H = homography(quad), sum = new Float32Array(OUT); let n = 0;
    for (const d of [-0.05, 0, 0.05]) for (const [dx, dy] of [[0, 0], [0, 0.04], [0, -0.04], [0.04, 0], [-0.04, 0]]) {
      const p = this.#one(features(image, H, [AREA[0] + d + dx, AREA[1] + d + dy, AREA[2] - d + dx, AREA[3] - d + dy]));
      p.forEach((v, i) => { sum[i] += v; }); n++;
    }
    return sum.map(v => v / n);
  }
  #one(x) {
    const h = new Float32Array(this.hidden), z = new Float32Array(OUT);
    for (let i = 0, o = 0; i < this.size; i++) for (let j = 0; j < this.hidden; j++, o++) h[j] += x[i] * this.w1[o];
    for (let j = 0; j < this.hidden; j++) { const v = Math.max(0, h[j] * this.a + this.first[j]); for (let k = 0; k < OUT; k++) z[k] += v * this.w2[j * OUT + k]; }
    let top = -Infinity, all = 0; for (let k = 0; k < OUT; k++) { z[k] = z[k] * this.b + this.last[k]; top = Math.max(top, z[k]); }
    for (let k = 0; k < OUT; k++) all += z[k] = Math.exp(z[k] - top);
    return z.map(v => v / all);
  }
}

/** 20×20 Helligkeiten und 5×5 Farbwerte, unabhängig von Beleuchtung und Kontrast. */
function features(image, H, [x0, y0, x1, y1]) {
  const light = new Float32Array(K * K), color = new Float32Array(K * K / 8), { data, width, height } = image, N = K * 2;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const u = x0 + (x1 - x0) * (i + 0.5) / N, v = y0 + (y1 - y0) * (j + 0.5) / N, w = H[6] * u + H[7] * v + 1;
    const x = Math.min(width - 1.001, Math.max(0, (H[0] * u + H[1] * v + H[2]) / w - 0.5)), y = Math.min(height - 1.001, Math.max(0, (H[3] * u + H[4] * v + H[5]) / w - 0.5));
    const px = x | 0, py = y | 0, fx = x - px, fy = y - py, o = (py * width + px) * 4, down = width * 4;
    const at = k => (data[o + k] * (1 - fx) + data[o + 4 + k] * fx) * (1 - fy) + (data[o + down + k] * (1 - fx) + data[o + down + 4 + k] * fx) * fy;
    const r = at(0), g = at(1), b = at(2), l = 0.299 * r + 0.587 * g + 0.114 * b, c = ((j >> 3) * (K / 4) + (i >> 3)) * 2;
    light[(j >> 1) * K + (i >> 1)] += l / 4; color[c] += (b - l) / 64; color[c + 1] += (r - l) / 64;
  }
  let mean = 0, square = 0; for (const v of light) mean += v / light.length; for (const v of light) square += (v - mean) ** 2;
  const spread = Math.sqrt(square / light.length) + 2, out = new Float32Array(light.length + color.length);
  light.forEach((v, i) => { out[i] = (v - mean) / spread; }); color.forEach((v, i) => { out[light.length + i] = v / (mean + 5) * 2; });
  return out;
}
