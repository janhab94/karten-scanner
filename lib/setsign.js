// Set-Symbol: schneidet die vier Stellen aus, an denen es je nach Generation sitzt, und lässt ein kleines neuronales Netz das Set bestimmen.
import { homography } from "./vision.js";

/** Mittelpunkte der Ausschnitte, gemessen an einer Karte von 600 × 825: rechts unter dem Bild (bis 2002), zwei Stellen unten rechts (2002–2016), unten links (ab 2017) */
const SPOTS = [[556, 457], [553, 744], [556, 787], [56, 785]], W = 600, H = 825, HALF = 44;
export const SIDE = 64;

/** Vier Graustufen-Ausschnitte (je SIDE × SIDE), ausgeglichen gegen Helligkeit und Kontrast. */
export function signs(image, quad) {
  const M = homography(quad), { data, width, height } = image, N = SIDE * 3, out = new Float32Array(SPOTS.length * SIDE * SIDE);
  SPOTS.forEach(([cx, cy], s) => {
    const part = out.subarray(s * SIDE * SIDE, (s + 1) * SIDE * SIDE);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      // Über den Kartenrand hinaus zählt der Rand selbst, nicht der Hintergrund
      const u = Math.min(1, Math.max(0, (cx - HALF + 2 * HALF * (i + 0.5) / N) / W)), v = Math.min(1, Math.max(0, (cy - HALF + 2 * HALF * (j + 0.5) / N) / H)), w = M[6] * u + M[7] * v + 1;
      const x = Math.min(width - 1, Math.max(0, (M[0] * u + M[1] * v + M[2]) / w | 0)), y = Math.min(height - 1, Math.max(0, (M[3] * u + M[4] * v + M[5]) / w | 0)), o = (y * width + x) * 4;
      part[(j / 3 | 0) * SIDE + (i / 3 | 0)] += (0.299 * data[o] + 0.587 * data[o + 1] + 0.114 * data[o + 2]) / 9;
    }
    let mean = 0, square = 0; for (const v of part) mean += v / part.length; for (const v of part) square += (v - mean) ** 2;
    const spread = Math.sqrt(square / part.length) + 3; for (let i = 0; i < part.length; i++) part[i] = (part[i] - mean) / spread;
  });
  return out;
}

export class SignNet {
  constructor(ort, session) { this.ort = ort; this.session = session; }
  /** Logarithmus der Wahrscheinlichkeit je Set, in der Reihenfolge von data/signs.json */
  async read(image, quad) { return Float32Array.from((await this.session.run({ x: new this.ort.Tensor("float32", signs(image, quad), [1, SPOTS.length, SIDE, SIDE]) })).y.data); }
}
