// Findet die Karte im ganzen Kamerabild. Ausgangspunkt ist der gelesene Name: Mit Spiegelung sieht manch kleines Stück
// einer Karte zufällig irgendeiner anderen Karte ähnlich, aber kaum einer mit genau diesem Namen.
import { ASPECT } from "./vision.js";

const box = ({ x, y, w, h }) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
export const widthOf = q => (Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) + Math.hypot(q[2][0] - q[3][0], q[2][1] - q[3][1])) / 2;

/** Ungefähre Lagen nach dem Text: Die Kopfzeile reicht über gut 85 % der Breite, die unterste Zeile steht bei etwa 97 % der Höhe. */
export function guesses({ top, bottom, left, right, headLeft, headRight }, area) {
  const y = area.y + top * area.h, at = (x, w) => ({ x, y: y - 0.05 * w / ASPECT, w, h: w / ASPECT }), list = [];
  const head = (headRight - headLeft) * area.w; list.push(at(area.x + headLeft * area.w - 0.045 * head / 0.85, head / 0.85));
  if (bottom != null) { const w = (bottom - top) / 0.92 * area.h * ASPECT, x0 = area.x + left * area.w, x1 = area.x + right * area.w; list.push(at(x1 - x0 > w * 0.6 ? (x0 + x1 - w) / 2 : x0 - 0.05 * w, w)); }
  return list;
}

/** Stellen, an denen gelesen wird: zuerst der jetzige Ausschnitt, dann das ganze Bild in Stücken. */
export function areas({ width, height, first }) {
  const list = [first];
  for (const f of [0.95, 0.6]) {
    const w = width * f, h = Math.min(height, w / ASPECT), nx = Math.ceil((width - w) / (w * 0.35)) + (f < 0.9 ? 1 : 0), ny = Math.ceil((height - h) / (h * 0.35)) + 1;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) list.push({ x: nx > 1 ? (width - w) * i / (nx - 1) : (width - w) / 2, y: ny > 1 ? (height - h) * j / (ny - 1) : (height - h) / 2, w, h });
  }
  return list;
}

/** @returns {Promise<{name:string, quad:number[][]}|null>} */
export async function findByText(scene, { probe, align, rows, card, recognize }) {
  const seen = [];
  for (const area of areas(scene)) {
    const { lines, extent } = await probe(box(area)), named = extent ? rows(lines) : [];
    if (!named.length) continue;
    let best = null;
    for (const g of guesses(extent, area)) if (g.w > scene.width * 0.15 && g.w < scene.width * 1.2) { const r = await align(box(g), named); if (!best || r.score > best.score) best = r; }
    if (!best || best.score < 0.45) continue;
    // Gegenprobe: Im genauen Ausschnitt muss auch die Nummer passen, außer das Bild ist eindeutig.
    const sure = best.score >= 0.8 ? card(best.row) : recognize((await probe(best.quad, true)).lines);
    if (sure) return { name: sure.name, quad: best.quad };
    // Mit starker Spiegelung bleibt die Nummer unlesbar. Führen zwei verschiedene Stellen zur selben Lage, stimmt sie trotzdem.
    const w = widthOf(best.quad);
    if (seen.some(q => q.every((p, i) => Math.hypot(p[0] - best.quad[i][0], p[1] - best.quad[i][1]) < w * 0.05))) return { name: card(best.row).name, quad: best.quad };
    seen.push(best.quad); if (seen.length > 5) return null;
  }
  return null;
}
