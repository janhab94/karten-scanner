// Das Jubiläumszeichen auf Nachdrucken alter Karten: ein Pikachu-Kopf, auf den Wangen „25“ (2021) oder „30“ (2026). Motiv, Nummer und Text sind sonst wie beim Original.
import { homography, warp } from "./vision.js";

const WIDTH = 300, HEIGHT = 419; // Kartengröße, in der verglichen wird
/** Muster aus den Katalogbildern: je Punkt 0 egal, 1 gelb, 2 schwarz, 3 rot, 4 heller Rand; als „Wert+Länge“. */
const SHAPES = {
  25: { w: 67, h: 50, runs: "24,059,210,055,214,051,28,0,29,047,29,02,29,02,4,041,4,02,29,03,28,0,12,4,039,4,12,0,29,03,27,0,14,4,037,4,14,0,27,05,26,0,15,4,035,4,15,0,27,05,25,0,17,4,033,4,17,0,25,07,24,0,17,033,4,18,0,24,09,23,19,033,19,24,09,23,110,031,110,0,22,011,2,0,111,4,027,4,111,0,2,014,112,4,027,111,016,112,027,112,017,112,4,06,411,06,4,113,4,015,4,112,0,4,02,42,113,42,02,4,0,112,4,017,4,112,42,119,42,112,4,019,4,0,144,4,021,4,143,4,025,139,0,4,026,4,137,4,029,4,135,4,030,4,135,030,4,137,4,029,138,4,026,4,139,4,026,4,140,025,4,141,4,024,4,141,4,024,4,142,024,4,137,4,14,024,4,13,34,126,4,36,4,1,024,4,1,4,36,125,38,1,024,4,1,38,124,38,1,024,4,39,124,33,15,4,024,4,0,33,1,34,123,37,4,1,4,026,32,1,0,33,124,38,0,4,025,4,1,4,34,125,4,1,4,1,4,33,027,4,0,37,4,122,37,030,37,123,37,031,35,125,35,033,1,42,128,42,033,4,133,4,033,4,0,130,4,037,128,4,038,4,0,124,4,041,42,121,42,044,43,115,43,050,43,17,44,026" },
  30: { w: 71, h: 52, runs: "4,063,4,05,42,25,056,4,0,26,42,27,052,4,0,28,42,29,0,4,048,210,43,210,42,043,4,0,210,42,0,4,210,1,42,041,42,211,4,1,0,4,210,12,42,038,42,13,29,42,03,4,28,14,42,036,42,14,29,42,03,4,28,15,42,033,43,16,27,42,04,42,26,17,42,032,42,17,27,4,1,05,4,26,18,42,031,4,18,4,25,42,07,4,24,4,19,42,029,4,110,24,42,09,4,23,111,4,028,42,110,24,4,1,09,4,0,22,112,4,027,4,111,4,22,42,011,4,22,112,42,025,4,113,2,4,014,42,113,4,013,42,09,42,113,0,4,015,4,114,4,05,412,06,4,113,42,017,4,113,42,0,43,113,43,0,4,113,42,019,4,113,42,119,4,113,4,022,42,145,4,024,42,143,4,026,42,141,4,028,42,138,42,031,4,136,42,032,4,136,42,032,4,137,4,031,4,138,42,029,42,139,4,029,4,140,42,028,4,141,4,027,4,142,4,027,4,143,027,4,143,027,4,15,42,136,4,026,4,13,35,127,35,13,4,026,4,12,36,4,125,37,12,4,026,4,12,32,12,32,125,34,4,33,1,4,027,4,14,4,33,125,33,4,1,4,32,1,4,028,4,13,35,124,33,13,32,1,4,028,4,16,32,4,123,33,12,33,42,028,43,3,4,1,4,32,4,123,33,42,33,4,030,4,1,36,124,37,42,031,42,34,4,125,35,1,4,032,42,1,42,128,4,3,12,42,033,4,134,42,035,4,132,42,037,42,129,42,040,4,126,43,042,42,122,43,046,42,118,43,051,43,111,43,056,4,0,48,0,42,029" },
};
/** Grün und „Gelbheit“ je Farbe. Gelb hebt sich in der zweiten von allem anderen ab, auch von Weiß. */
const COLORS = [null, [221, 221], [20, 0], [30, 0], [245, 50]];
/** Abgesucht wird der ganze Bereich, in dem das Zeichen sitzen kann. In einer dicken Hülle liegt der Ausschnitt oft daneben, und die Karte ist darin kleiner. */
const AREA = { x0: -24, x1: 324, y0: 104, y1: 300 }, SCALES = [0.83, 0.89, 0.95, 1.01, 1.07];

const shapes = Object.entries(SHAPES).map(([name, { w, h, runs }]) => {
  const map = []; for (const r of runs.split(",")) for (let n = +(r.slice(1) || 1); n--;) map.push(+r[0]);
  return { name, w, h, map, cheeks: map.map((v, i) => { const x = i % w / w, y = (i / w | 0) / h; return v && y > 0.58 && y < 0.88 && (x > 0.19 && x < 0.4 || x > 0.6 && x < 0.82); }) };
});
const made = new Map();
function points(s, scale, every, cheeks = false) {
  const k = `${s.name} ${scale} ${every} ${cheeks}`; if (made.has(k)) return made.get(k);
  const x = [], y = [], a = [], b = []; let n = 0;
  for (let j = 0; j < s.h * scale; j++) for (let i = 0; i < s.w * scale; i++) {
    const at = Math.min(s.h - 1, Math.floor((j + 0.5) / scale)) * s.w + Math.min(s.w - 1, Math.floor((i + 0.5) / scale)), v = s.map[at];
    if (!v || cheeks && !s.cheeks[at] || n++ % every) continue;
    x.push(i); y.push(j); a.push(COLORS[v][0]); b.push(COLORS[v][1]);
  }
  const unit = v => { const m = v.reduce((p, q) => p + q, 0) / v.length, r = v.map(q => q - m), l = Math.hypot(...r) || 1; return Float32Array.from(r, q => q / l); };
  const p = { x: Int16Array.from(x), y: Int16Array.from(y), a: unit(a), b: unit(b), n: x.length }; made.set(k, p); return p;
}
/** Ähnlichkeit −1…1, unabhängig von Helligkeit und Kontrast. */
function fit(img, p, x0, y0) {
  let sa = 0, qa = 0, ta = 0, sb = 0, qb = 0, tb = 0;
  for (let i = 0; i < p.n; i++) { const k = (y0 + p.y[i]) * img.w + x0 + p.x[i], a = img.a[k], b = img.b[k]; sa += a; qa += a * a; ta += a * p.a[i]; sb += b; qb += b * b; tb += b * p.b[i]; }
  const va = qa - sa * sa / p.n, vb = qb - sb * sb / p.n; return ((va > p.n * 30 ? ta / Math.sqrt(va) : 0) + (vb > p.n * 30 ? tb / Math.sqrt(vb) : 0)) / 2;
}

/** Sucht das Zeichen. @returns {{ score: number, kind: "25"|"30"|null }} Ähnlichkeit und die Zahl auf den Wangen, soweit sie lesbar ist */
export function jubileeOf(image, quad) {
  const w = AREA.x1 - AREA.x0, h = AREA.y1 - AREA.y0;
  const { data } = warp(image, homography(quad), [AREA.x0 / WIDTH, AREA.y0 / HEIGHT, AREA.x1 / WIDTH, AREA.y1 / HEIGHT], w, h), img = { w, h, a: new Float32Array(w * h), b: new Float32Array(w * h) };
  for (let i = 0; i < w * h; i++) { const r = data[i * 4], g = data[i * 4 + 1]; img.a[i] = g; img.b[i] = Math.max(0, Math.min(r, g) - data[i * 4 + 2]); }
  // Grob mit einem der beiden Mustern, sie haben denselben Umriss. Nur dort, wo Stirn, Kinn und beide Ohren gelb sind.
  const found = [], s = shapes[0], yellow = (x, y) => img.b[Math.round(y) * w + Math.round(x)] > 30;
  for (const scale of SCALES) {
    const p = points(s, scale, 9), W = s.w * scale, H = s.h * scale;
    for (let y = 0; y + H < h - 1; y += 2) for (let x = 0; x + W < w - 1; x += 2) {
      if (!yellow(x + W * 0.5, y + H * 0.5) || !yellow(x + W * 0.5, y + H * 0.85) || !yellow(x + W * 0.25, y + H * 0.26) || !yellow(x + W * 0.75, y + H * 0.26)) continue;
      const v = fit(img, p, x, y); if (v > 0.35) found.push({ v, x, y, scale });
    }
  }
  if (!found.length) return { score: 0, kind: null };
  const starts = []; for (const f of found.sort((a, b) => b.v - a.v)) if (starts.length < 3 && !starts.some(o => Math.abs(o.x - f.x) < 8 && Math.abs(o.y - f.y) < 8)) starts.push(f);
  const [a, b] = shapes.map(s => {
    let top = { v: -1 };
    for (const f of starts) for (const scale of [f.scale - 0.03, f.scale, f.scale + 0.03]) {
      const p = points(s, +scale.toFixed(2), 3);
      for (let y = Math.max(0, f.y - 3); y <= f.y + 3 && y + s.h * scale < h - 1; y++) for (let x = Math.max(0, f.x - 3); x <= f.x + 3 && x + s.w * scale < w - 1; x++) { const v = fit(img, p, x, y); if (v > top.v) top = { v, x, y, scale: +scale.toFixed(2) }; }
    }
    let digits = -1; const c = points(s, top.scale ?? 1, 1, true); // die Zahl auf den Wangen
    for (let y = Math.max(0, top.y - 1); y <= top.y + 1 && y + s.h * top.scale < h - 1; y++) for (let x = Math.max(0, top.x - 1); x <= top.x + 1 && x + s.w * top.scale < w - 1; x++) digits = Math.max(digits, fit(img, c, x, y));
    return { score: top.v, all: top.v + digits };
  }), lead = b.all - a.all;
  return { score: +Math.max(a.score, b.score).toFixed(3), kind: lead > 0.02 ? "30" : lead < -0.1 ? "25" : null, lead: +lead.toFixed(3) };
}
