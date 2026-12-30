// Kartenkanten: Zwei kleine neuronale Netze rücken eine ungefähre Lage auf die wirklichen vier Ecken, auch im schiefen Stapel, mit Finger oder Spiegelung.
// Das erste sieht die ganze Karte, das zweite jede Kante einzeln und vergrößert.
import { homography, warp } from "./vision.js";
const W = 96, H = 128, MARGIN = 0.16, RATIO = 1.397, FINE = 3; // Eingang des ersten; Rand ringsum in Kartenbreiten; Höhe zu Breite
const LONG = 128, DEEP = 64, REACH = 0.1, ZOOM = 2; // Streifen je Kante des zweiten; so weit reicht er nach innen und außen, in Kartenbreiten

/** RGBA in voller Feinheit → drei ausgeglichene Farbebenen (Blau, Grün, Rot), verkleinert mit Mittelung. */
function planes(data, w, h, fine, out, at) {
  const size = w * h, x = out.subarray(at, at + 3 * size); let mean = 0, square = 0;
  for (let j = 0, o = 0; j < h * fine; j++) for (let i = 0, p = (j / fine | 0) * w; i < w; i++, p++) for (let k = 0; k < fine; k++, o += 4) { x[p] += data[o + 2]; x[size + p] += data[o + 1]; x[2 * size + p] += data[o]; }
  for (let i = 0; i < x.length; i++) mean += (x[i] /= fine * fine) / x.length;
  for (const v of x) square += (v - mean) ** 2;
  const spread = Math.sqrt(square / x.length) + 3; for (let i = 0; i < x.length; i++) x[i] = (x[i] - mean) / spread;
}

export class EdgeNet {
  /** @param whole, side  geladene Netze */
  constructor(ort, whole, side) { this.ort = ort; this.whole = whole; this.side = side; }

  /** Grob: die ganze Karte. @param image verkleinertes Bild (Karte rund 250 Punkte breit) */
  async rough(image, quad, times = 2) {
    for (let n = 0; n < times; n++) {
      const M = homography(quad), y0 = MARGIN / RATIO, x = new Float32Array(3 * W * H);
      planes(warp(image, M, [-MARGIN, -y0, 1 + MARGIN, 1 + y0], W * FINE, H * FINE).data, W, H, FINE, x, 0);
      const d = (await this.whole.run({ x: new this.ort.Tensor("float32", x, [1, 3, H, W]) })).y.data;
      quad = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v], k) => { const a = u + d[2 * k], b = v + d[2 * k + 1] / RATIO, w = M[6] * a + M[7] * b + 1; return [(M[0] * a + M[1] * b + M[2]) / w, (M[3] * a + M[4] * b + M[5]) / w]; });
    }
    return quad;
  }

  /** Fein: jede Kante einzeln. @param image Bild in voller Auflösung  @returns {{line, moved:number}[]} je Kante; moved: letzte Verschiebung in Kartenbreiten, klein = die Kante ist gefunden */
  async fine(image, quad, times = 3) {
    let found;
    for (let n = 0; n < times; n++) {
      const size = 3 * LONG * DEEP, x = new Float32Array(4 * size), which = new Float32Array(16), d = Math.hypot(quad[1][0] - quad[0][0], quad[1][1] - quad[0][1]) * REACH;
      const sides = quad.map((a, k) => { const b = quad[(k + 1) % 4], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, out = [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; return { a, b, out }; });
      sides.forEach(({ a, b, out }, k) => {
        const at = (p, s) => [p[0] + out[0] * s, p[1] + out[1] * s];
        planes(warp(image, homography([at(a, -d), at(b, -d), at(b, d), at(a, d)]), [0, 0, 1, 1], LONG * ZOOM, DEEP * ZOOM).data, LONG, DEEP, ZOOM, x, k * size); which[k * 5] = 1;
      });
      const y = (await this.side.run({ x: new this.ort.Tensor("float32", x, [4, 3, DEEP, LONG]), k: new this.ort.Tensor("float32", which, [4, 4]) })).y.data;
      found = sides.map(({ a, b, out }, k) => { const s = y[2 * k] * d, t = y[2 * k + 1] * d; return { line: [[a[0] + out[0] * s, a[1] + out[1] * s], [b[0] + out[0] * t, b[1] + out[1] * t]], moved: Math.max(Math.abs(y[2 * k]), Math.abs(y[2 * k + 1])) * REACH }; });
      quad = corners(found.map(f => f.line));
    }
    return found;
  }

  /** Sucht von mehreren Startlagen aus. Sitzt eine Kante falsch, etwa auf der Karte darunter, ersetzt sie die aus einem anderen Versuch: Es zählt die Auswahl, die am besten 63 × 88 ergibt.
   *  @returns {{quad, doubt:number}} doubt unter 1: Die Lage stimmt auf rund 2 % der Kartenbreite */
  async find(image, small, starts) {
    const f = small.width / image.width, sides = [[], [], [], []]; let best = { quad: starts[0], doubt: Infinity };
    for (const start of starts) {
      const quad = (await this.rough(small, start.map(p => p.map(v => v * f)))).map(p => p.map(v => v / f));
      (await this.fine(image, quad)).forEach((s, k) => sides[k].push(s));
      for (const a of sides[0]) for (const b of sides[1]) for (const c of sides[2]) for (const d of sides[3]) {
        const q = corners([a.line, b.line, c.line, d.line]), doubt = Math.max(a.moved, b.moved, c.moved, d.moved) * 75 + shape(q) * 50;
        if (doubt < best.doubt) best = { quad: q, doubt };
      }
      if (best.doubt < 0.7) break;
    }
    return best;
  }
}

const corners = lines => lines.map((l, k) => cross(lines[(k + 3) % 4], l));

/** Wie weit ein Viereck von 63 × 88 abweicht (0 = genau) */
export function shape(q) {
  const l = q.map((p, i) => Math.hypot(q[(i + 1) % 4][0] - p[0], q[(i + 1) % 4][1] - p[1]));
  return Math.max(Math.abs((l[1] + l[3]) / (l[0] + l[2]) / RATIO - 1), Math.abs(l[0] / l[2] - 1), Math.abs(l[1] / l[3] - 1));
}

/** Schnittpunkt zweier Geraden */
function cross([a, b], [c, d]) {
  const ux = b[0] - a[0], uy = b[1] - a[1], vx = d[0] - c[0], vy = d[1] - c[1], t = ((c[0] - a[0]) * vy - (c[1] - a[1]) * vx) / (ux * vy - uy * vx);
  return [a[0] + ux * t, a[1] + uy * t];
}
