// Der Stempel „Edition 1“ alter Karten: schwarzer Kreis mit weißer 1, darüber im Bogen das Wort EDITION.
import { homography, warp } from "./vision.js";

const W = 44, H = 40, CARD = [500, 698]; // Muster bei 500 Punkten Kartenbreite, gemittelt aus 97 Katalogbildern mit Stempel
const STAMP = Int8Array.from(atob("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"), c => c.charCodeAt(0));
/** Sets, in denen es Karten mit und ohne Stempel gibt (deutsch und englisch gleich). */
export const STAMPED = /^(base[1235]|gym[12]|neo[1-4])$/;
/** Linke obere Ecke des Musters auf der Karte. */
const PLACES = { pokemon: [22, 369], trainer: [80, 619], energie: [413, 41] }, REACH = [52, 56];

const shapes = [];
/** Muster in halber Auflösung für die grobe Suche und in voller für die genaue, jeweils gedreht und in der Größe verändert. */
function shape(scale, angle, step) {
  const known = shapes.find(s => s.scale === scale && s.angle === angle && s.step === step);
  if (known) return known;
  const w = Math.round(W * scale / step), h = Math.round(H * scale / step), v = new Float32Array(w * h), c = Math.cos(angle), s = Math.sin(angle);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let sum = 0, n = 0;
    for (let k = 0; k < 4; k++) {
      const dx = ((x + 0.25 + (k & 1) / 2) / w - 0.5) * W, dy = ((y + 0.25 + (k >> 1) / 2) / h - 0.5) * H, u = Math.round(c * dx + s * dy + W / 2 - 0.5), t = Math.round(c * dy - s * dx + H / 2 - 0.5);
      sum += STAMP[Math.min(Math.max(t, 0), H - 1) * W + Math.min(Math.max(u, 0), W - 1)]; n++;
    }
    v[y * w + x] = sum / n;
  }
  let mean = 0, square = 0; for (const a of v) mean += a / v.length;
  for (let i = 0; i < v.length; i++) { v[i] -= mean; square += v[i] ** 2; }
  for (let i = 0; i < v.length; i++) v[i] /= Math.sqrt(square);
  // Nur der Bogen mit dem Wort: runde Energiesymbole ähneln dem Kreis, einen Bogen aus Buchstaben haben sie nicht.
  const arc = []; for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { const dx = ((x + 0.5) / w - 0.5) * W, dy = ((y + 0.5) / h - 0.5) * H - 2, d = Math.hypot(dx, dy); if (d > 10.5 && d < 19 && dy < 2.5) arc.push(i); }
  const made = { scale, angle, step, w, h, v, arc }; shapes.push(made); return made;
}

function gray(image, H0, area, w, h) {
  const { data } = warp(image, H0, area, w, h), g = new Float32Array(w * h);
  for (let i = 0; i < g.length; i++) g[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  return g;
}
/** Ähnlichkeit −1…1 an einer Stelle, unabhängig von Helligkeit und Kontrast. */
function at(g, gw, x0, y0, t) {
  let sum = 0, square = 0, both = 0;
  for (let y = 0, i = 0; y < t.h; y++) for (let x = 0, p = (y0 + y) * gw + x0; x < t.w; x++, i++, p++) { const v = g[p]; sum += v; square += v * v; both += v * t.v[i]; }
  const spread = square - sum * sum / t.v.length;
  return spread < t.v.length * 4 ? 0 : both / Math.sqrt(spread); // fast einfarbig: nichts zu sehen
}

function arcAt(g, gw, x0, y0, t) {
  let a = 0, b = 0, aa = 0, bb = 0, ab = 0; const n = t.arc.length;
  for (const i of t.arc) { const p = g[(y0 + (i / t.w | 0)) * gw + x0 + i % t.w], q = t.v[i]; a += p; b += q; aa += p * p; bb += q * q; ab += p * q; }
  const spread = aa - a * a / n; return spread < n * 4 ? 0 : (ab - a * b / n) / Math.sqrt(spread * (bb - b * b / n));
}

/** "stempel": sicher da. "ohne": sicher nicht da. "": nicht sicher.
 *  Gemessen an 203 Katalogbildern mit und 64 ohne Stempel, je fünfmal verzerrt, verdunkelt oder unscharf, und 13 echten Fotos: Schriftbogen ohne Stempel höchstens 0,51, mit Stempel ab 0,62, sofern die Lage stimmt.
 *  @param fit Ähnlichkeit der Karte mit ihrem Katalogbild. Ist sie klein, liegt der Ausschnitt vielleicht daneben, und ein fehlender Stempel beweist nichts. */
export function stampFinish(m, fit) {
  if (!m) return "";
  if (m.arc >= 0.62 && m.whole >= 0.66) return "stempel";
  return m.arc <= 0.52 && m.whole >= 0.3 && m.whole < 0.78 && fit >= 0.6 ? "ohne" : "";
}

/** Sucht den Stempel dort, wo er auf dieser Kartenart sitzt.
 *  @param category Kartenart aus dem Katalog @returns { whole, arc } Ähnlichkeit des ganzen Stempels und seines Schriftbogens, je −1…1 */
export function stampOf(image, quad, category) {
  const H0 = homography(quad); let best = { whole: -1, arc: -1 };
  for (const [px, py] of /^Pok/i.test(category ?? "") ? [PLACES.pokemon] : /^(Energ)/i.test(category ?? "") ? [PLACES.energie, PLACES.trainer] : [PLACES.trainer]) {
    const w = W + 2 * REACH[0], h = H + 2 * REACH[1], area = [(px - REACH[0]) / CARD[0], (py - REACH[1]) / CARD[1], (px - REACH[0] + w) / CARD[0], (py - REACH[1] + h) / CARD[1]];
    const small = gray(image, H0, area, w / 2, h / 2), found = [];
    for (const scale of [0.9, 1, 1.1]) for (const angle of [-0.08, 0, 0.08]) {
      const t = shape(scale, angle, 2); let top = { v: -1 };
      for (let y = 0; y + t.h <= h / 2; y++) for (let x = 0; x + t.w <= w / 2; x++) { const v = at(small, w / 2, x, y, t); if (v > top.v) top = { v, x, y, scale, angle }; }
      found.push(top);
    }
    found.sort((a, b) => b.v - a.v);
    const full = gray(image, H0, area, w, h);
    for (const f of found.slice(0, 3)) for (const scale of [f.scale - 0.05, f.scale, f.scale + 0.05]) for (const angle of [f.angle - 0.04, f.angle, f.angle + 0.04]) {
      const t = shape(+scale.toFixed(2), +angle.toFixed(2), 1);
      for (let y = Math.max(0, f.y * 2 - 4); y <= Math.min(h - t.h, f.y * 2 + 4); y++) for (let x = Math.max(0, f.x * 2 - 4); x <= Math.min(w - t.w, f.x * 2 + 4); x++) { const whole = at(full, w, x, y, t); if (whole > best.whole - 0.05) { const arc = arcAt(full, w, x, y, t); if (whole + arc > best.whole + best.arc) best = { whole, arc }; } }
    }
  }
  return best;
}
