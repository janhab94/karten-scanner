// Vergleicht die fotografierte Karte mit dem Originalbild der Datenbank. Reverse-Holo-Karten haben im Textfeld ein aufgedrucktes Muster,
// das auf dem Originalbild fehlt. Es ist auch dann zu sehen, wenn gerade nichts glänzt.
import { homography, warp } from "./vision.js";
import { foilPicture, foilSure } from "./picture-foil.js";
import { WHEEL, WHEEL_SIZE } from "./wheel.js";

/** Die Karte wird mit etwas Rand ausgeschnitten, damit sie auch bei ungenauen Kanten ganz drauf ist. */
export const EDGE = 0.1, CROP = [528, 739];
const W = 360, H = 504, FULL = [0, 0, 1, 1];

export const gray = ({ data }) => { const g = new Float32Array(data.length / 4); for (let i = 0, p = 0; i < g.length; i++, p += 4) g[i] = data[p] * 0.299 + data[p + 1] * 0.587 + data[p + 2] * 0.114; return g; };
export function boxes(a, w, h, r) { // Mittelwert im Quadrat, erst waagerecht, dann senkrecht
  const b = new Float32Array(a.length), c = new Float32Array(a.length), n = 2 * r + 1;
  for (let y = 0; y < h; y++) { let s = 0; const o = y * w, at = x => a[o + (x < 0 ? 0 : x >= w ? w - 1 : x)]; for (let x = -r; x <= r; x++) s += at(x); for (let x = 0; x < w; x++) { b[o + x] = s / n; s += at(x + r + 1) - at(x - r); } }
  for (let x = 0; x < w; x++) { let s = 0; const at = y => b[(y < 0 ? 0 : y >= h ? h - 1 : y) * w + x]; for (let y = -r; y <= r; y++) s += at(y); for (let y = 0; y < h; y++) { c[y * w + x] = s / n; s += at(y + r + 1) - at(y - r); } }
  return c;
}
const soft = (a, r) => boxes(boxes(a, W, H, r), W, H, r);
const band = (a, small, large) => { const s = soft(a, small), l = soft(a, large); return s.map((v, i) => v - l[i]); };

/** Ähnlichkeit zweier Ausschnitte, unabhängig von Helligkeit und Kontrast. */
export function alike(a, aw, ax, ay, b, bw, bx, by, w, h, step = 1) {
  let n = 0, sa = 0, sb = 0, aa = 0, bb = 0, ab = 0;
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) { const p = a[(ay + y) * aw + ax + x], q = b[(by + y) * bw + bx + x]; n++; sa += p; sb += q; aa += p * p; bb += q * q; ab += p * q; }
  return (ab - sa * sb / n) / Math.sqrt(Math.max(1e-6, (aa - sa * sa / n) * (bb - sb * sb / n)));
}
const apply = (M, x, y) => { const z = M[6] * x + M[7] * y + 1; return [(M[0] * x + M[1] * y + M[2]) / z, (M[3] * x + M[4] * y + M[5]) / z]; };
/** Beste Abbildung Karte → Bild aus vielen Punktpaaren [u, v, x, y, Gewicht]; Ausreißer verlieren schrittweise ihr Gewicht. */
function fit(pairs) {
  let M = null, weights = pairs.map(p => p[4]);
  for (let round = 0; round < 6; round++) {
    const A = Array.from({ length: 8 }, () => new Float64Array(9));
    pairs.forEach(([u, v, x, y], i) => { for (const [r, t] of [[[u, v, 1, 0, 0, 0, -u * x, -v * x], x], [[0, 0, 0, u, v, 1, -u * y, -v * y], y]]) for (let a = 0; a < 8; a++) { for (let b = 0; b < 8; b++) A[a][b] += weights[i] * r[a] * r[b]; A[a][8] += weights[i] * r[a] * t; } });
    for (let c = 0; c < 8; c++) {
      let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      if (Math.abs(A[p][c]) < 1e-12) return M;
      [A[c], A[p]] = [A[p], A[c]];
      for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k]; }
    }
    M = A.map((r, i) => r[8] / r[i]);
    weights = pairs.map(([u, v, x, y, w]) => { const [a, b] = apply(M, u, v), d = Math.hypot(a - x, b - y) * W; return w / (1 + (d / 1.5) ** 2) ** 2; });
  }
  return M;
}

/** Rechnet ungleichmäßiges Licht heraus: Jede Stelle zählt nur im Vergleich zu ihrer Umgebung. */
function even(a, w, h, r = 5) {
  const m = boxes(a, w, h, r), s = boxes(a.map(v => v * v), w, h, r);
  return a.map((v, i) => (v - m[i]) / Math.sqrt(Math.max(9, s[i] - m[i] * m[i])));
}
/** Sucht die Karte im ganzen Ausschnitt, auch wenn sie darin klein oder schräg liegt, zum Beispiel weil statt der Karte der Kartenständer erkannt wurde.
 *  Hält Schatten und Spiegelungen aus. @returns Ecken im Ausschnitt */
function search(crop, reference) {
  const w = 72, h = 101, S = 2, map = (q, [mw, mh]) => q.map(([x, y]) => [x * mw, y * mh]), target = even(gray(warp(reference, homography(map(UNIT, [reference.width, reference.height])), FULL, w, h)), w, h);
  const across = crop.width / (1 + 2 * EDGE), down = crop.height / (1 + 2 * EDGE); let best = { score: -1 };
  const look = (f, turn, near) => { // ganzer Ausschnitt, gedreht und so verkleinert, dass die Karte so groß wie das Vergleichsbild wäre
    const px = across * f / w, py = down * f / h, W2 = Math.round(crop.width / px), H2 = Math.round(crop.height / py), c = Math.cos(turn), s = Math.sin(turn), mx = crop.width / 2, my = crop.height / 2;
    if (W2 < w || H2 < h) return;
    const point = (x, y) => { const dx = x * px - mx, dy = y * py - my; return [mx + dx * c - dy * s, my + dx * s + dy * c]; };
    const seen = even(gray(warp(crop, homography([point(0, 0), point(W2, 0), point(W2, H2), point(0, H2)]), FULL, W2, H2)), W2, H2);
    const x0 = near ? Math.max(0, Math.round(near.x / px) - 3) : 0, y0 = near ? Math.max(0, Math.round(near.y / py) - 3) : 0, x1 = Math.min(W2 - w, near ? x0 + 6 : W2), y1 = Math.min(H2 - h, near ? y0 + 6 : H2), step = near ? 1 : S;
    for (let y = y0; y <= y1; y += step) for (let x = x0; x <= x1; x += step) { const score = alike(seen, W2, x, y, target, w, 0, 0, w, h, 3); if (score > best.score) best = { score, f, turn, x: x * px, y: y * py, quad: [point(x, y), point(x + w, y), point(x + w, y + h), point(x, y + h)] }; }
  };
  for (let f = 0.62; f < 1.16; f += 0.04) for (const turn of [-0.05, 0, 0.05]) look(f, turn);
  for (const [df, dt] of [[0.02, 0.025], [0.01, 0.0125]]) { const b = best; for (const f of [b.f - df, b.f, b.f + df]) for (const t of [b.turn - dt, b.turn, b.turn + dt]) look(f, t, b); }
  return best;
}
const UNIT = [[0, 0], [1, 0], [1, 1], [0, 1]];

/** Richtet den Ausschnitt genau am Originalbild aus. Passt die vermutete Lage nicht, wird die Karte im ganzen Ausschnitt gesucht. */
export function align(crop, reference) {
  const near = alignFrom(crop, reference);
  if (near && fits(near) >= 0.6) return near;
  const found = search(crop, reference), far = found.quad && alignFrom(crop, reference, homography(found.quad));
  return far && (!near || fits(far) > fits(near)) ? far : near;
}
/** Übereinstimmung ohne den Einfluss von Schatten und Spiegelungen: richtige Karte ab etwa 0,7, auch im Kartenständer */
export const fits = ({ card, target }) => alike(even(gray(card), W, H, 20), W, 12, 12, even(target, W, H, 20), W, 12, 12, W - 24, H - 24, 2);
function alignFrom(crop, reference, known) {
  const start = EDGE / (1 + 2 * EDGE), size = 1 / (1 + 2 * EDGE), quad = (x, y, w, h) => homography([[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([a, b]) => [a * crop.width, b * crop.height]));
  // Grob: Lage und Größe, damit auch Hüllen und ungenaue Kanten gehen
  let best = { score: -1 };
  if (!known) {
    const w = 72, h = 101, small = gray(warp(reference, homography([[0, 0], [reference.width, 0], [reference.width, reference.height], [0, reference.height]]), FULL, w, h));
    const look = (x, y, f) => { const score = alike(gray(warp(crop, quad(x, y, size * f, size * f), FULL, w, h)), w, 3, 3, small, w, 3, 3, w - 6, h - 6, 2); if (score > best.score) best = { score, x, y, f }; };
    for (const f of [0.86, 0.93, 1, 1.07]) for (const dx of [-0.05, 0, 0.05]) for (const dy of [-0.05, 0, 0.05]) look(start + size * (1 - f) / 2 + dx, start + size * (1 - f) / 2 + dy, f);
    for (const d of [0.025, 0.0125, 0.006]) for (let again = 0; again < 2; again++) { const { x, y, f } = best; for (const [a, b, c] of [[d, 0, 0], [-d, 0, 0], [0, d, 0], [0, -d, 0], [0, 0, d], [0, 0, -d]]) look(x + a - size * c / 2, y + b - size * c / 2, f + c); }
  }
  // Fein: viele kleine Stellen einzeln suchen
  let M = known ?? quad(best.x, best.y, size * best.f, size * best.f);
  const target = gray(warp(reference, homography([[0, 0], [reference.width, 0], [reference.width, reference.height], [0, reference.height]]), FULL, W, H));
  for (const [reach, stride] of [[14, 2], [6, 1], [3, 1]]) {
    const now = gray(warp(crop, M, FULL, W, H)), pairs = [], P = 40;
    for (let gy = 0; gy < 9; gy++) for (let gx = 0; gx < 6; gx++) {
      const px = Math.round(16 + gx * (W - 32 - P) / 5), py = Math.round(16 + gy * (H - 32 - P) / 8);
      let top = { score: 0.5 };
      for (let dy = -reach; dy <= reach; dy += stride) for (let dx = -reach; dx <= reach; dx += stride) {
        if (px + dx < 0 || py + dy < 0 || px + dx + P > W || py + dy + P > H) continue;
        const score = alike(target, W, px, py, now, W, px + dx, py + dy, P, P, 2);
        if (score > top.score) top = { score, dx, dy };
      }
      if (top.dx == null) continue;
      const u = (px + P / 2) / W, v = (py + P / 2) / H, [x, y] = apply(M, u + top.dx / W, v + top.dy / H);
      pairs.push([u, v, x / crop.width, y / crop.height, top.score ** 4]);
    }
    if (pairs.length < 10) return null;
    const N = fit(pairs);
    if (!N) return null;
    M = [N[0] * crop.width, N[1] * crop.width, N[2] * crop.width, N[3] * crop.height, N[4] * crop.height, N[5] * crop.height, N[6], N[7]];
  }
  return { card: warp(crop, M, FULL, W, H), target, M };
}

function rest(a, b, use) { // was von a übrig bleibt, wenn man b so gut wie möglich abzieht
  let pp = 0, pq = 0, n = 0, s = 0, ss = 0;
  for (let i = 0; i < a.length; i++) if (use(i)) { pq += a[i] * b[i]; pp += b[i] * b[i]; }
  const f = Math.max(0, Math.min(1.5, pq / (pp + 1)));
  for (let i = 0; i < a.length; i++) if (use(i)) { const d = a[i] - f * b[i]; n++; s += d; ss += d * d; }
  return n > 1500 ? Math.sqrt(Math.max(0, ss / n - (s / n) ** 2)) : null;
}

const TEXT = [0.085, 0.53, 0.915, 0.83], [WX, WY] = [Math.ceil(TEXT[0] * W), Math.ceil(TEXT[1] * H)];
/** Was auf dem Foto im Textfeld zusätzlich zu sehen ist, auf den ruhigen Flächen des Originalbilds. Halb so groß wie die Karte, NaN = Schrift. */
export function relief(card, target, quiet) {
  const log = a => band(a.map(v => Math.log(v + 8)), 1, 12), A = log(card), B = log(target), [w, h] = WHEEL_SIZE, out = new Float32Array(w * h).fill(NaN), at = [];
  let pq = 0, qq = 0; for (let y = 0; y < 2 * h; y++) for (let x = 0; x < 2 * w; x++) { const i = (WY + y) * W + WX + x; if (quiet[i]) { pq += A[i] * B[i]; qq += B[i] * B[i]; } }
  const f = Math.max(0, Math.min(1.5, pq / (qq + 1e-6))); let sum = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let n = 0, s = 0; for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const i = (WY + 2 * y + b) * W + WX + 2 * x + a; if (quiet[i]) { n++; s += A[i] - f * B[i]; } } if (n > 2) { out[y * w + x] = s / n; at.push(y * w + x); sum += (s / n) ** 2; } }
  const top = 3 * Math.sqrt(sum / Math.max(1, at.length)); for (const i of at) out[i] = Math.max(-top, Math.min(top, out[i])); // einzelne Lichtpunkte sollen nicht den Ausschlag geben
  return out;
}
/** Ähnlichkeit mit dem Zahnrad, das ab Karmesin & Purpur auf Reverse-Holo-Karten liegt. Gelernt aus echten Karten: Reverse 0,4 bis 0,9, alle anderen unter 0,1. */
export function wheelOf(found, wheel = WHEEL) {
  let n = 0, sa = 0, sb = 0, aa = 0, bb = 0, ab = 0;
  for (let i = 0; i < found.length; i++) { const p = found[i], q = wheel[i]; if (p !== p || q === -128) continue; n++; sa += p; sb += q; aa += p * p; bb += q * q; ab += p * q; }
  return n < 1000 ? null : (ab - sa * sb / n) / Math.sqrt(Math.max(1e-9, (aa - sa * sa / n) * (bb - sb * sb / n)));
}

/** Ab hier ist das Zahnrad sicher da. In 304 Messungen an echten Karten ab Karmesin & Purpur: mit Zahnrad 0,58 bis 0,95, ohne höchstens 0,15. */
export const WHEEL_SURE = 0.25;
/** Hellste Stellen der Karte (0 bis 255), ab denen sie in der Sonne oder sehr hellem Licht liegt. */
export const BRIGHT = 175;
/** Ab diesem Grundwert liegt der ganze Stapel in hartem Licht. Ruhiges Licht: 1,4 bis 2,5, Sonne: 5,1 bis 6,4. */
export const RAISED = 3.5;
/** Merkt sich, wie stark das Licht gerade jede Karte verändert: der mittlere Wert der letzten Karten ohne Reverse-Muster. */
export class Ground {
  #last = [];
  /** @returns Grundwert oder null, solange zu wenige Karten da sind */
  level(at = Date.now()) {
    const v = this.#last.filter(x => at - x.at < 20 * 60e3).map(x => x.pattern).sort((a, b) => a - b); return v.length < 4 ? null : v[v.length >> 1];
  }
  /** Reverse-Karten zählen nicht mit, sonst höbe ein Stapel davon die Grenze an. Sicher ohne Muster sind nur Pokémon aus Karmesin & Purpur ohne Zahnrad. */
  add(m, finish, info, at = Date.now()) {
    const sure = /^sv0[1-3]/.test(info?.set?.id ?? "") && /^Pok/i.test(info.category ?? "") && m?.wheel != null && m.wheel <= 0.15;
    if (m?.pattern == null || finish === "reverse" && !sure || m.lit || !sure && m.pattern >= 7.5) return;
    this.#last = [...this.#last, { pattern: m.pattern, at }].slice(-9);
  }
}
/** Kein Zeichen von Glanz, aber auch kein Beweis: In Serien ohne gemessene Reverse-Karten (vor 2020) und in hartem Licht wird dann „kein Muster“ angenommen. Ein Verdacht bleibt offen. */
export const calm = m => m?.pattern != null && m.base >= RAISED && !(m.wheel >= 0.16) && m.match >= 0.5 && m.sharp >= 0.3 && m.pattern < 2.2 * m.base || m?.pattern != null && !(m.wheel >= 0.16) && m.match >= 0.55 && m.sharp >= 0.3 && m.pattern <= (m.base >= RAISED ? Math.max(6.7, 1.45 * m.base) : m.light >= BRIGHT - 10 ? 6.7 : 4);
/** "reverse": Muster klar da. "flach": sicher kein Muster, also Normal oder Holo. "": nicht sicher.
 *  Geeicht an echten Karten ab Karmesin & Purpur: Reverse 4,8 bis 8,0, alle anderen 1,3 bis 2,1. Lichtflecken senken die Übereinstimmung, deshalb zählt sie mit. */
export function finishOf(m, info) {
  // EX-Serie mit Set-Logo: echte Karten mit Logo 0,58 bis 0,87, nachgestellte ab 0,44. Ohne Logo höchstens 0,13.
  if (/^ex([7-9]|1[0-6])$/.test(info?.set?.id ?? "")) return m?.stamp == null ? "" : m.stamp >= 0.36 ? "reverse" : m.stamp <= 0.2 && !/^energ/i.test(info.category ?? "") ? "flach" : ""; // bei Energien reicht das Bild tiefer, dort ist ohne Fund nichts bewiesen
  if (info?.set?.id === "ex6" && foilSure(m?.foil)) return "reverse"; // das Muster liegt dort im Bild. Ist keins zu sehen, heißt das noch nicht matt
  if (m?.wheel >= WHEEL_SURE) return "reverse"; // Form des Zahnrads erkannt, das schafft kein Lichtfleck. Gilt auch, wenn die Schrift zu dunkel zum Messen ist
  if (m?.pattern == null) return "";
  // In der Sonne (hellste Stellen der Karte ab 175) treten Druck und Kratzer stärker hervor: normale Karten bis 6,6 statt 3,7, Reverse dort ab 8,1.
  // Hartes Licht hebt alle Karten eines Stapels an, auch dunklere (gemessen: 5 bis 9, einmal 10,6 statt 1 bis 3). Was die Karten davor hatten, zieht die Grenzen nach.
  const raised = m.base >= RAISED, bright = (m.light >= BRIGHT || raised) && m.sharp >= 0.3, limit = raised ? Math.max(6.7, 1.45 * m.base) : 6.7, shiny = raised ? 2.2 * m.base : m.light >= BRIGHT - 10 ? 9.5 : 0;
  const id = info?.set?.id ?? "", plain = /^(Pok[eé]mon|Trainer)$/i.test(info?.category ?? "") && !info.variants_detailed?.some(v => /reverse/i.test(v.type) && v.foil);
  // Schwert & Schild (2020 bis 2022), gemessen im Kartenständer: Reverse 8,2 bis 12,4 (Übereinstimmung 0,73 bis 0,80), normale 1,1 bis 4,0, einmal 6,3 durch einen Schatten.
  if (/^swsh\d/.test(id)) {
    if (m.sharp < 0.25) return "";
    // Mit Lampe: Reverse 5,8 bis 14,0, normale 1,5 bis 2,9. Die Spiegelung liegt auf dem Bild und drückt die Übereinstimmung bis 0,17; das Textfeld ist davon frei.
    if (m.lit) return m.pattern >= 5 ? "reverse" : plain && (m.match >= 0.6 && m.pattern <= 3.2
      || m.sharp >= 0.5 && m.wheel != null && m.wheel <= 0.15 && m.match >= 0.4 && m.pattern <= (/^Pok/i.test(info.category) ? 3.9 : 3.2)) ? "flach" : ""; // 146 normale Karten eines Nachmittags: 1,0 bis 4,7 bei Übereinstimmung ab 0,31
    if (m.match >= 0.55 && m.pattern >= Math.max(10, shiny)) return "reverse"; // Barry in Hülle: 14,2 bei 0,63
    if (plain && m.match >= (bright ? 0.5 : 0.55) && m.pattern <= (bright ? limit : 3.7)) return "flach";
    if (m.match < 0.7) return "";
    return m.pattern >= Math.max(7.5, shiny) ? "reverse" : plain && m.pattern <= 4.8 ? "flach" : "";
  }
  // Jede Pokémon-Reverse von Karmesin & Purpur bis 151 trägt das Zahnrad (74 gemessen, alle ab 0,58). Ohne Zahnrad ist auch ein starkes Muster nur Licht: normale Karten kamen in der Mittagssonne bis 13,7.
  if (/^sv0[1-3]/.test(id) && m.wheel != null && plain && /^Pok/i.test(info?.category ?? "") && m.wheel <= 0.15 && raised && m.match >= 0.45 && m.sharp >= 0.3) return "flach";
  // Manche Reverse tragen kein Zahnrad, etwa Items und Spezial-Energien: 14,5 und 16,2. Karten ohne Muster kamen in 202 Messungen höchstens auf 8,4.
  if (/^sv\d/.test(id) && m.pattern >= Math.max(12, shiny) && m.match >= 0.65 && m.sharp >= 0.22) return "reverse";
  // Karmesin & Purpur bis 151: Jede Reverse-Karte trägt das Zahnrad (0,4 bis 0,9). Fehlt es, ist das Muster nur Licht: 14 nachgesehene normale Karten hatten im Kartenständer 3,9 bis 8,4.
  if (/^sv0[1-3]/.test(id) && m.wheel != null) return plain && m.wheel <= (m.pattern <= 3 ? 0.2 : 0.14) && m.pattern < Math.max(9, raised ? limit : 0) && m.match >= 0.35 && m.sharp >= (raised ? 0.3 : 0.35) ? "flach" : "";
  // Ohne erkanntes Zahnrad zählt nur ein deutliches Muster: Normale Karten erreichen im Halbdunkel bis 4,0 (Felilou, Tenterra).
  if (m.match >= 0.82 && m.pattern >= Math.max(shiny, /^(sv|me)\d/.test(id) ? 9 : 4.8) && m.sharp >= 0.25) return "reverse";
  // Sets mit Ball-Mustern: Auch die liegen auf dem Textfeld. Ist es ganz ruhig (gemessen 2,0 bis 3,3), ist es keine Reverse. Karten mit Ball-Muster lagen noch keine vor, deshalb enger als sonst.
  if (/^sv\d/.test(id) && !plain && /^(Pok[eé]mon|Trainer)$/i.test(info?.category ?? "") && m.wheel != null && m.wheel <= 0.1 && m.pattern <= 3.5 && m.match >= 0.7 && m.sharp >= 0.35) return "flach";
  // Fehlt das Muster, sagt das nur dort etwas aus, wo es nachgemessen ist: Pokémon und Trainer ab 2023, ohne Sets mit eigenen Ball-Mustern.
  const known = /^sv\d/.test(id) && plain;
  // Im Kartenständer: Normal und Holo bis 3,9 ohne Zahnrad (höchstens 0,14), Reverse ab 4,8. „Vergangenheit“-Reverse hat kein Zahnrad, aber 11.
  // Ein schwaches Zahnrad (0,12 bis 0,19) kommt in nachgestellten Fotos fast nur bei Reverse-Karten vor, 654 andere hatten höchstens 0,12: dann lieber offen lassen.
  if (known && bright && m.wheel != null && m.wheel <= 0.12 && m.match >= 0.55 && m.pattern <= limit) return "flach";
  return known && m.sharp >= 0.25 && m.wheel != null && m.wheel <= (m.pattern <= 3 ? 0.14 : 0.1) && m.pattern <= 4.2 ? "flach" : "";
}

/** @returns null, wenn Karte und Originalbild nicht zusammenpassen, sonst { match, pattern, sharp, wheel }.
 *  match: Übereinstimmung 0…1; pattern: Stärke des Musters im Textfeld; sharp: wie viel vom Kontrast der Schrift ankommt (unscharf oder dunkel = klein) */
export function measure(crop, reference, { logo = null, foil = false } = {}) {
  const found = align(crop, reference);
  if (!found) return null;
  const a = gray(found.card), b = found.target, stamp = logo && fits(found) >= 0.55 ? stampOf(found, logo).over : null, shiny = foil && fits(found) >= 0.55 ? foilPicture(found) : null, inside = (x0, y0, x1, y1) => i => { const x = i % W / W, y = (i / W | 0) / H; return x > x0 && x < x1 && y > y0 && y < y1; };
  const match = alike(a, W, 12, 12, b, W, 12, 12, W - 24, H - 24, 2);
  if (fits(found) < 0.6) return { match, pattern: null, sharp: null, wheel: null, stamp, foil: shiny };
  // Schrift und Linien aussparen: nur ruhige Flächen des Originalbilds zählen
  const quiet = new Uint8Array(b.length), R = 4;
  for (let y = R; y < H - R; y++) for (let x = R; x < W - R; x++) { let low = 255, high = 0; for (let k = -R; k <= R; k += 2) for (let l = -R; l <= R; l += 2) { const v = b[(y + k) * W + x + l]; if (v < low) low = v; if (v > high) high = v; } quiet[y * W + x] = high - low < 45 ? 1 : 0; }
  const text = inside(...TEXT), A = band(a, 1, 12), B = band(b, 1, 12);
  let pq = 0, qq = 0; for (let i = 0; i < a.length; i++) if (text(i) && !quiet[i]) { pq += A[i] * B[i]; qq += B[i] * B[i]; }
  const sharp = pq / (qq + 1), raw = rest(band(a, 1, 12), band(b, 1, 12), i => quiet[i] && text(i));
  const print = relief(a, b, quiet);
  return { match, sharp, stamp, foil: shiny, wheel: wheelOf(print), print, pattern: raw == null || sharp < 0.2 ? null : raw / sharp };
}

/** EX-Serie: Reverse-Karten tragen unten rechts im Bild das Logo des Sets. Sucht es auf der ausgerichteten Karte und zieht ab, was dort auch das Originalbild zeigt.
 *  @param found Ergebnis von align() @param logo Logo des Sets mit durchsichtigem Grund @returns { logo: Ähnlichkeit 0…1, over: Vorsprung vor dem Originalbild } */
export function stampOf({ card, target }, logo) {
  const X0 = 0.44, Y0 = 0.33, w = Math.round(0.52 * W), h = Math.round(0.16 * H), x0 = Math.round(X0 * W), y0 = Math.round(Y0 * H), part = a => { const o = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[y * w + x] = a[(y0 + y) * W + x0 + x]; return o; };
  const seen = part(gray(card)), plain = part(target); let best = { score: -1 };
  const tile = width => { // Logo in Zielgröße: nur die deckenden Punkte zählen
    const tw = Math.round(width), th = Math.round(width * logo.height / logo.width), q = homography([[0, 0], [logo.width, 0], [logo.width, logo.height], [0, logo.height]]), small = warp(logo, q, FULL, tw, th), l = gray(small), at = [];
    for (let i = 0; i < l.length; i++) { const x = (i % tw + 0.5) * logo.width / tw | 0, y = ((i / tw | 0) + 0.5) * logo.height / th | 0; if (logo.data[(y * logo.width + x) * 4 + 3] > 127) at.push([i % tw, i / tw | 0, l[i]]); } // warp() macht alles deckend, deshalb gilt die Durchsichtigkeit des Originals
    return { tw, th, at };
  };
  const score = (a, { at }, x, y, every = 1) => { let n = 0, p = 0, q = 0, pp = 0, qq = 0, pq = 0; for (let i = 0; i < at.length; i += every) { const [u, v, l] = at[i], c = a[(y + v) * w + x + u]; n++; p += c; q += l; pp += c * c; qq += l * l; pq += c * l; } return (pq - p * q / n) / Math.sqrt(Math.max(1e-6, (pp - p * p / n) * (qq - q * q / n))); };
  const look = (width, xs, ys, step) => { const t = tile(width); if (t.th > h || t.tw > w) return; for (let y = Math.max(0, ys[0]); y <= Math.min(h - t.th, ys[1]); y += step) for (let x = Math.max(0, xs[0]); x <= Math.min(w - t.tw, xs[1]); x += step) { const s = score(seen, t, x, y, step > 1 ? 7 : 1); if (s > best.score) { const over = s - Math.max(0, score(plain, t, x, y, step > 1 ? 7 : 1)); if (over > best.score) best = { score: over, width, x, y, t }; } } };
  for (let width = 84; width <= 160; width += 2) look(width, [0, w], [0, h], 2);
  const b = best; if (b.score < 0) return { logo: 0, over: 0 }; best = { score: -1 };
  for (let d = -3; d <= 3; d++) look(b.width + d, [b.x - 3, b.x + 3], [b.y - 3, b.y + 3], 1);
  return { logo: score(seen, best.t, best.x, best.y), over: best.score, at: [(x0 + best.x) / W, (y0 + best.y) / H, best.width / W] };
}

/** Zwei Aufnahmen derselben ruhig liegenden Karte, ohne und mit Lampe. Der Druck ist auf beiden gleich und fällt weg; übrig bleibt, was die Lampe zum Glitzern bringt.
 *  Weiche Spiegelungen zählen nicht, nur feine Strukturen. `text` und `picture` sind die Stärke im Textfeld und im Bild. @returns null, wenn die Karte bewegt wurde */
export function glitter(dark, bright) {
  const s = EDGE / (1 + 2 * EDGE), e = 1 - s, q = homography([[s, s], [e, s], [e, e], [s, e]].map(([x, y]) => [x * dark.width, y * dark.height]));
  const a = gray(warp(dark, q, FULL, W, H)), b = gray(warp(bright, q, FULL, W, H)), log = v => band(v.map(x => Math.log(x + 8)), 1, 12), A = log(a), B = log(b);
  let best = { score: -1 }; // Autofokus und Bildstabilisierung verschieben das Bild um wenige Punkte
  for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) { const score = alike(A, W, 12, 12, B, W, 12 + x, 12 + y, W - 24, H - 24, 3); if (score > best.score) best = { score, x, y }; }
  if (best.score < 0.35) return null;
  const strength = ([x0, y0, x1, y1]) => {
    const at = []; let pq = 0, pp = 0, all = 0;
    for (let y = Math.ceil(y0 * H); y < y1 * H; y++) for (let x = Math.ceil(x0 * W); x < x1 * W; x++) { const i = y * W + x, k = (y + best.y) * W + x + best.x; all++; if (a[i] < 8 || b[k] > 248) continue; at.push([i, k]); pq += A[i] * B[k]; pp += A[i] * A[i]; }
    if (at.length < all * 0.4) return null; // überstrahlt
    const f = Math.max(0, Math.min(2, pq / (pp + 1e-6))); let sum = 0; for (const [i, k] of at) sum += (B[k] - f * A[i]) ** 2;
    return 100 * Math.sqrt(sum / at.length);
  };
  const middle = v => Float32Array.from(v).sort()[v.length >> 1]; let blown = 0; for (const v of b) if (v > 248) blown++;
  return { text: strength(TEXT), picture: strength([0.1, 0.12, 0.9, 0.46]), same: best.score, before: middle(a), after: middle(b), blown: blown / b.length };
}
