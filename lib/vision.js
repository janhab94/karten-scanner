// Findet die Karte im Rahmen, entzerrt sie und vergleicht Bilder. Arbeitet auf rohen RGBA-Daten.

export const ASPECT = 63 / 88;
const ROWS = 30, SPREAD = 0.13;

/** Beste Geraden durch die stärksten Helligkeitskanten einer Seite. `at(i, t)` liefert den Pixelindex zu Zeile i und Position t. */
function sideLines(data, from, to, positions, index, outward) {
  const points = [];
  positions.forEach((p, row) => {
    const g = [];
    for (let t = from; t <= to; t++) {
      let sum = 0;
      for (let d = -1; d <= 1; d++) {
        const a = index(t - 1, p + d), b = index(t + 1, p + d);
        if (a < 0 || b < 0) continue;
        sum += Math.abs(data[a] - data[b]) + Math.abs(data[a + 1] - data[b + 1]) + Math.abs(data[a + 2] - data[b + 2]);
      }
      g.push(sum / 3);
    }
    const peaks = [];
    for (let i = 1; i < g.length - 1; i++) if (g[i] > 26 && g[i] >= g[i - 1] && g[i] > g[i + 1]) {
      const c = g[i - 1] - 2 * g[i] + g[i + 1];
      peaks.push({ t: from + i + (c ? (g[i - 1] - g[i + 1]) / (2 * c) : 0), g: g[i], p, row });
    }
    points.push(peaks.sort((a, b) => b.g - a.g).slice(0, 5));
  });
  const middle = (positions[0] + positions.at(-1)) / 2, lines = [];
  for (let i = 0; i < ROWS; i += 2) for (const gap of [9, 14, 20]) for (const a of points[i] ?? []) for (const b of points[i + gap] ?? []) {
    const slope = (b.t - a.t) / (b.p - a.p);
    if (Math.abs(slope) > 0.14) continue;
    const offset = a.t + slope * (middle - a.p);
    let hits = 0, st = 0, sq = 0, stq = 0, sqq = 0;
    for (const row of points) {
      const hit = row.find(q => Math.abs(q.t - offset - slope * (q.p - middle)) < 1.3);
      if (hit) { const q = hit.p - middle; hits++; st += hit.t; sq += q; stq += hit.t * q; sqq += q * q; }
    }
    if (hits < ROWS * 0.45) continue;
    const s = (hits * stq - sq * st) / (hits * sqq - sq * sq || 1); // Ausgleichsgerade
    lines.push({ support: hits / ROWS, slope: s, offset: (st - s * sq) / hits, middle });
  }
  lines.sort((a, b) => b.support - a.support);
  const best = [];
  for (const l of lines) if (best.length < 4 && !best.some(o => Math.abs(o.offset - l.offset) < 2.5)) best.push(l);
  for (const l of best) l.outer = outward < 0 ? (to - l.offset) / (to - from) : (l.offset - from) / (to - from);
  return best;
}

/** @param guide {{x,y,w,h}} erwartete Kartenlage in Pixeln
 *  @returns {{quad:number[][], support:number}|null} Ecken oben links, oben rechts, unten rechts, unten links */
export function findCard({ data, width, height }, guide) {
  const at = (x, y) => (x < 0 || y < 0 || x >= width || y >= height ? -1 : (Math.round(y) * width + Math.round(x)) * 4);
  const m = guide.w * SPREAD, spread = (start, length) => Array.from({ length: ROWS }, (_, i) => start + length * (0.1 + 0.8 * i / (ROWS - 1)));
  const range = c => [Math.round(c - m), Math.round(c + m)], ys = spread(guide.y, guide.h), xs = spread(guide.x, guide.w);
  const horizontal = (t, p) => at(t, p), vertical = (t, p) => at(p, t);
  const left = sideLines(data, ...range(guide.x), ys, horizontal, -1), right = sideLines(data, ...range(guide.x + guide.w), ys, horizontal, 1);
  if (!left.length || !right.length) return null;
  const top = sideLines(data, ...range(guide.y), xs, vertical, -1), bottom = sideLines(data, ...range(guide.y + guide.h), xs, vertical, 1);
  let best = null;
  for (const l of left) for (const r of right) for (const t of top) for (const b of bottom) {
    const w = r.offset - l.offset, h = b.offset - t.offset, support = (l.support + r.support + t.support + b.support) / 4;
    const aspectError = Math.abs(w / h / ASPECT - 1);
    if (aspectError > 0.09) continue;
    // Gedruckte Innenrahmen haben fast dasselbe Seitenverhältnis; im Zweifel zählt die äußere Kante.
    const outer = (l.outer + r.outer + t.outer + b.outer) / 4;
    const skew = Math.abs(l.slope - r.slope) + Math.abs(t.slope - b.slope) + Math.abs(l.slope + r.slope + t.slope + b.slope) / 2;
    const score = support + outer * 0.9 - aspectError * 3 - skew * 1.5;
    if (!best || score > best.score) best = { score, support, l, r, t, b };
  }
  if (!best || best.support < 0.62) return null;
  // Schnittpunkt aus x = ox + sx·(y − my) und y = oy + sy·(x − mx)
  const corner = (v, h) => { const y = (h.offset + h.slope * (v.offset - v.slope * v.middle - h.middle)) / (1 - v.slope * h.slope); return [v.offset + v.slope * (y - v.middle), y]; };
  return { quad: [corner(best.l, best.t), corner(best.r, best.t), corner(best.r, best.b), corner(best.l, best.b)], support: best.support };
}

/** Wie `findCard`, sucht aber auch nach Karten, die deutlich kleiner oder versetzt im Rahmen liegen.
 *  @returns bis zu drei verschiedene mögliche Lagen, die wahrscheinlichste zuerst */
export const findSmallerCards = (image, guide) => search(image, guide, [0.9, 0.8], [0, 0.09, -0.09], [0, 0.07, -0.07]);
/** Karten, die über den Rahmen hinausragen, weil sie zu nah an der Kamera liegen. */
export const findLargerCards = (image, guide) => search(image, guide, [1.2, 1.45, 1.75, 2.1], [0, 0.16, -0.16, 0.32, -0.32], [0, 0.14, -0.14]);

function search(image, guide, sizes, shiftsY, shiftsX) {
  const all = [];
  for (const f of sizes) for (const dy of shiftsY) for (const dx of shiftsX) {
    const w = guide.w * f, h = guide.h * f, found = findCard(image, { x: guide.x + (guide.w - w) / 2 + dx * guide.w, y: guide.y + (guide.h - h) / 2 + dy * guide.h, w, h });
    if (!found) continue;
    const [a, b, , d] = found.quad, area = Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.hypot(d[0] - a[0], d[1] - a[1]) / (guide.w * guide.h);
    all.push({ ...found, rate: found.support + 0.3 * area }); // größere Fläche bevorzugt, sonst gewinnt der gedruckte Innenrahmen
  }
  const result = [];
  for (const c of all.sort((a, b) => b.rate - a.rate))
    if (result.length < 3 && !result.some(r => r.quad.every((p, i) => Math.hypot(p[0] - c.quad[i][0], p[1] - c.quad[i][1]) < guide.w * 0.03))) result.push(c);
  return result;
}

/** Abbildung vom Einheitsquadrat (Karte) auf das Viereck im Bild. */
export function homography([[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) {
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  const det = dx1 * dy2 - dx2 * dy1, g = (dx3 * dy2 - dx2 * dy3) / det, h = (dx1 * dy3 - dx3 * dy1) / det;
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h];
}

/** Schneidet den Ausschnitt u0…u1, v0…v1 der Karte entzerrt aus. Verkleinert mit Mittelung, damit kleine Schrift nicht zerfällt. */
export function warp({ data, width, height }, H, [u0, v0, u1, v1], w, h) {
  const out = new Uint8ClampedArray(w * h * 4), [h0, h1, h2, h3, h4, h5, h6, h7] = H, right = width - 1.001, low = height - 1.001;
  const n = Math.hypot(h0, h3) * (u1 - u0) / w > 1.6 ? 2 : 1, all = n * n, row = width * 4;
  // Was nur von der Spalte abhängt, wird einmal vorweg gerechnet: Diese Schleife läuft je Karte millionenfach.
  const X = new Float64Array(w * n), Y = new Float64Array(w * n), Z = new Float64Array(w * n);
  for (let i = 0, c = 0; i < w; i++) for (let k = 0; k < n; k++, c++) { const u = u0 + (u1 - u0) * (i + (k + 0.5) / n) / w; X[c] = h0 * u; Y[c] = h3 * u; Z[c] = h6 * u; }
  for (let j = 0, o = 0; j < h; j++) {
    const va = v0 + (v1 - v0) * (j + 0.5 / n) / h, vb = v0 + (v1 - v0) * (j + 1.5 / n) / h;
    for (let i = 0; i < w; i++, o += 4) {
      let r = 0, g = 0, b = 0;
      for (let k = 0; k < all; k++) {
        const c = i * n + (k & n - 1), v = k < n ? va : vb, z = Z[c] + h7 * v + 1;
        let x = (X[c] + h1 * v + h2) / z - 0.5, y = (Y[c] + h4 * v + h5) / z - 0.5;
        if (!(x > 0)) x = 0; else if (x > right) x = right;
        if (!(y > 0)) y = 0; else if (y > low) y = low;
        const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, p = (y0 * width + x0) * 4, q = p + row;
        const a = (1 - fx) * (1 - fy), d = fx * (1 - fy), e = (1 - fx) * fy, f = fx * fy;
        r += data[p] * a + data[p + 4] * d + data[q] * e + data[q + 4] * f;
        g += data[p + 1] * a + data[p + 5] * d + data[q + 1] * e + data[q + 5] * f;
        b += data[p + 2] * a + data[p + 6] * d + data[q + 2] * e + data[q + 6] * f;
      }
      out[o] = r / all; out[o + 1] = g / all; out[o + 2] = b / all; out[o + 3] = 255;
    }
  }
  return { data: out, width: w, height: h };
}

/** 64-Bit-Differenzhash: erkennt, ob noch dieselbe Karte liegt. `contrast` ist bei leerer Fläche nahe 0. */
export function fingerprint(image, quad) {
  const { data } = warp(image, homography(quad), [0.04, 0.04, 0.96, 0.96], 36, 32), cells = [];
  let sum = 0, square = 0;
  for (let row = 0; row < 8; row++) for (let col = 0; col < 9; col++) {
    let s = 0;
    for (let y = row * 4; y < row * 4 + 4; y++) for (let x = col * 4; x < col * 4 + 4; x++) { const p = (y * 36 + x) * 4; s += data[p] * 0.3 + data[p + 1] * 0.59 + data[p + 2] * 0.11; }
    s /= 16; cells.push(s); sum += s; square += s * s;
  }
  const hash = [0, 0];
  for (let row = 0, bit = 0; row < 8; row++) for (let col = 1; col < 9; col++, bit++) if (cells[row * 9 + col] > cells[row * 9 + col - 1] + 1) hash[bit >> 5] |= 1 << (bit & 31);
  return { hash, cells, contrast: Math.sqrt(Math.max(0, square / 72 - (sum / 72) ** 2)) };
}
