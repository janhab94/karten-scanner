// Texterkennung mit PP-OCRv6: Textzeilen finden, dann jede Zeile lesen.
import { parse } from "./text.js";
import { homography, warp } from "./vision.js";

const W = 576, TOP = 0.17, BOTTOM = 0.84, HEIGHT = Math.round(W * 88 / 63), GAP = 8;
const topH = Math.round(HEIGHT * TOP), bottomH = HEIGHT - Math.round(HEIGHT * BOTTOM), CANVAS = Math.ceil((topH + GAP + bottomH) / 32) * 32;
const MAX_LINES = 16;

function tensor(ort, image, w, h, W2 = w, H2 = h, fill = 0) {
  const n = W2 * H2, t = new Float32Array(n * 3).fill(fill);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { // Modell erwartet Blau, Grün, Rot
    const p = (y * w + x) * 4, q = y * W2 + x;
    t[q] = image[p + 2] / 127.5 - 1; t[q + n] = image[p + 1] / 127.5 - 1; t[q + 2 * n] = image[p] / 127.5 - 1;
  }
  return new ort.Tensor("float32", t, [1, 3, H2, W2]);
}

/** Zusammenhängende Textflächen als Rechtecke, etwas vergrößert wie im Original (unclip 1,6). */
export function boxes(map, w, h) {
  const seen = new Uint8Array(w * h), found = [], stack = [];
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || map[s] < 0.3) continue;
    let x0 = w, x1 = 0, y0 = h, y1 = 0, n = 0, sum = 0;
    stack.push(s); seen[s] = 1;
    while (stack.length) {
      const p = stack.pop(), x = p % w, y = p / w | 0;
      n++; sum += map[p]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) if (q >= 0 && q < w * h && !seen[q] && map[q] >= 0.3) { seen[q] = 1; stack.push(q); }
    }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    if (n < 12 || bh < 3 || sum / n < 0.5) continue;
    const d = bw * bh * 1.6 / (2 * (bw + bh));
    found.push({ x: x0 - d, y: y0 - d, w: bw + 2 * d, h: bh + 2 * d });
  }
  return found;
}

export class CardReader {
  constructor(ort, det, rec, characters) { this.ort = ort; this.det = det; this.rec = rec; this.characters = characters; }

  /** Liest Kopf- und Fußbereich der Karte. */
  async read(image, quad) {
    const H = homography(quad), top = warp(image, H, [0, 0, 1, TOP], W, topH), bottom = warp(image, H, [0, 1 - bottomH / HEIGHT, 1, 1], W, bottomH);
    const page = new Uint8ClampedArray(W * CANVAS * 4);
    page.set(top.data, 0); page.set(bottom.data, (topH + GAP) * W * 4);
    const out = await this.det.run({ [this.det.inputNames[0]]: tensor(this.ort, page, W, CANVAS) });
    let found = boxes(out[this.det.outputNames[0]].data, W, CANVAS).map(b => {
      const y = b.y + b.h / 2 > topH + GAP / 2 ? b.y - topH - GAP + HEIGHT - bottomH : b.y;
      return { ...b, y };
    }).filter(b => b.w > b.h * 0.6);
    // Reihenfolge nach Nutzen: große Schrift oben (Name), dann Fußzeile von unten (Nummer). Lange Zeilen (Copyright,
    // Beschreibungstext) kosten viel Zeit und helfen selten; sie kommen nur dran, wenn sonst keine Nummer zu finden ist.
    const isTop = b => b.y < HEIGHT / 2, long = b => b.w > b.h * 20;
    const upper = found.filter(isTop).sort((a, b) => b.h - a.h).slice(0, 5);
    const lower = found.filter(b => !isTop(b)).sort((a, b) => long(a) - long(b) || b.y - a.y).slice(0, MAX_LINES - upper.length);
    const lines = [];
    let numberFound = false, extra = 0;
    for (const b of [...upper, ...lower]) {
      if (numberFound && (long(b) || ++extra > 3)) break;
      const r = await this.line(image, H, b);
      if (!r.text || r.confidence < 0.5) continue;
      const line = { text: r.text, confidence: r.confidence, x: b.x / W, y: (b.y + b.h / 2) / HEIGHT, height: b.h / HEIGHT };
      lines.push(line);
      numberFound ||= parse([line]).numbers.length > 0;
    }
    return lines.sort((a, b) => a.y - b.y);
  }

  async line(image, H, b) {
    const h = 48, w = Math.min(960, Math.max(16, Math.round(b.w / b.h * h))), full = Math.max(96, Math.ceil(w / 32) * 32);
    const crop = warp(image, H, [b.x / W, b.y / HEIGHT, (b.x + b.w) / W, (b.y + b.h) / HEIGHT], w, h);
    const result = (await this.rec.run({ [this.rec.inputNames[0]]: tensor(this.ort, crop.data, w, h, full, h) }))[this.rec.outputNames[0]];
    const [, steps, classes] = result.dims, p = result.data;
    let text = "", previous = 0, sum = 0, n = 0;
    for (let s = 0; s < steps; s++) {
      let best = 0, value = -Infinity;
      for (let c = 0, o = s * classes; c < classes; c++, o++) if (p[o] > value) { value = p[o]; best = c; }
      if (best && best !== previous) { text += this.characters[best - 1] ?? " "; sum += value; n++; }
      previous = best;
    }
    return { text: text.trim(), confidence: n ? sum / n : 0 };
  }
}
