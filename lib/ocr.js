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

/** Hebt schwachen Kontrast an: `radius` 0 über den ganzen Ausschnitt, sonst je nach Umgebung. So wird dunkle Schrift auf dunklem Grund lesbar, auch wenn Schatten über der Karte liegen. */
export function sharpen(image, radius = 0) {
  const { data, width: w, height: h } = image, n = w * h, light = new Float32Array(n);
  for (let i = 0; i < n; i++) light[i] = data[i * 4] * 0.3 + data[i * 4 + 1] * 0.59 + data[i * 4 + 2] * 0.11;
  if (!radius) {
    const sorted = light.slice().sort(), low = sorted[n * 0.02 | 0], span = Math.max(20, sorted[n * 0.98 | 0] - low);
    for (let i = 0; i < n * 4; i++) if (i % 4 < 3) data[i] = (data[i] - low) * 255 / span;
    return image;
  }
  const sums = new Float64Array((w + 1) * (h + 1)), squares = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) for (let x = 0, a = 0, b = 0; x < w; x++) { const v = light[y * w + x], o = (y + 1) * (w + 1) + x + 1; a += v; b += v * v; sums[o] = sums[o - w - 1] + a; squares[o] = squares[o - w - 1] + b; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.max(0, x - radius * 2), x1 = Math.min(w, x + radius * 2 + 1), y0 = Math.max(0, y - radius), y1 = Math.min(h, y + radius + 1), m = (x1 - x0) * (y1 - y0);
    const sum = t => t[y1 * (w + 1) + x1] - t[y0 * (w + 1) + x1] - t[y1 * (w + 1) + x0] + t[y0 * (w + 1) + x0], mean = sum(sums) / m, spread = Math.sqrt(Math.max(0, sum(squares) / m - mean * mean));
    const p = (y * w + x) * 4; data[p] = data[p + 1] = data[p + 2] = 165 + (light[y * w + x] - mean) * 45 / Math.max(4, spread);
  }
  return image;
}

/** Welche untere Ecke wie aufbereitet wird: linker Rand, Breite, Umgebung für den Kontrast. Alte Karten tragen die Nummer rechts, neue links. */
const CLOSER = [[0.5, 0.5, 0], [0.5, 0.5, 20], [0, 0.5, 0], [0.6, 0.35, 30], [0, 0.5, 20]];
/** Dasselbe, wenn die vorige Aufnahme schon verrät, auf welcher Seite die Nummer steht. */
const SIDE = { left: [[0, 0.5, 0], [0, 0.35, 20], [0, 0.5, 20], [0, 0.35, 0]], right: [[0.5, 0.5, 20], [0.6, 0.35, 30], [0.5, 0.5, 0], [0.6, 0.35, 0]] };

/** Wo die Nummer steht: Rand, Breite und mögliche Höhen */
const STRIP = { left: [0.135, 0.16, [0.945, 0.951, 0.957, 0.963]], right: [0.77, 0.175, [0.951, 0.959, 0.967, 0.975]] };

/** Vergleicht eine Zeichenkette mit dem Ergebnis der Texterkennung: Wie viel unwahrscheinlicher als die beste freie Lesung ist sie (Logarithmus, 0 = gleich)?
 *  Davor und danach darf alles stehen außer weiteren Ziffern, sonst passte „12/167“ auch auf „112/167“. */
export function spotter({ dims: [, steps, classes], data: p }, characters) {
  const place = c => characters.indexOf(c) + 1, digits = new Set([..."0123456789/"].map(place)), low = -12, top = new Float32Array(steps), around = new Float32Array(steps);
  for (let s = 0; s < steps; s++) { let all = 0, rest = 0; for (let c = 0, o = s * classes; c < classes; c++, o++) { if (p[o] > all) all = p[o]; if (p[o] > rest && !digits.has(c)) rest = p[o]; } top[s] = Math.log(all + 1e-9); around[s] = Math.max(low, Math.log(rest + 1e-9) - top[s]); }
  return text => {
    const letters = [...text].map(place), last = 2 * letters.length - 1; // Zustände: 0 davor, ungerade Zeichen, gerade Lücke dazwischen, last + 1 danach
    if (!letters.length || letters.includes(0)) return -99;
    let a = new Float64Array(last + 2).fill(-Infinity); a[0] = 0;
    for (let s = 0; s < steps; s++) {
      const at = c => Math.max(low, Math.log(p[s * classes + c] + 1e-9) - top[s]), gap = at(0), b = new Float64Array(last + 2);
      b[0] = a[0] + around[s]; b[last + 1] = Math.max(a[last], a[last + 1]) + around[s];
      letters.forEach((l, k) => { const z = 2 * k + 1; b[z] = Math.max(a[z], a[z - 1], k && l !== letters[k - 1] ? a[z - 2] : -Infinity) + at(l); if (z < last) b[z + 1] = Math.max(a[z], a[z + 1]) + gap; });
      a = b;
    }
    return Math.max(-99, a[last], a[last + 1]);
  };
}

export class CardReader {
  constructor(ort, det, rec, characters) { this.ort = ort; this.det = det; this.rec = rec; this.characters = characters; }

  /** Ohne bekannte Kartenkante (Hülle, Folie, gemusterter Untergrund): sucht Text im ganzen Rahmen und leitet daraus ab,
   *  wo die Karte liegt. Oberste und unterste Zeile einer Karte stehen immer nahe am Rand. */
  async readLoose(image, quad) {
    const H = homography(quad), across = Math.hypot(quad[1][0] - quad[0][0], quad[1][1] - quad[0][1]), down = Math.hypot(quad[3][0] - quad[0][0], quad[3][1] - quad[0][1]);
    const w = 736, h = Math.round(w * down / across / 32) * 32, page = warp(image, H, [0, 0, 1, 1], w, h);
    const out = await this.det.run({ [this.det.inputNames[0]]: tensor(this.ort, page.data, w, h) });
    const found = boxes(out[this.det.outputNames[0]].data, w, h).filter(b => b.w > b.h * 0.6).map(b => ({ x: b.x / w, y: b.y / h, w: b.w / w, h: b.h / h, middle: (b.y + b.h / 2) / h, long: b.w > b.h * 20 }));
    const read = async b => { const r = await this.line(image, H, b, down / across); return r.text && r.confidence >= 0.5 ? { text: r.text, confidence: r.confidence, x: b.x, raw: b.middle, height: b.h, box: b } : null; };
    const done = new Set(), lines = [];
    let top = null, bottom = null;
    for (const b of [...found].sort((a, b) => a.middle - b.middle)) { // von oben, bis der Kopfbereich vorbei ist
      if (lines.length >= 7 || (top != null && b.middle > top + 0.13)) break;
      done.add(b);
      const l = await read(b);
      if (l && /\p{L}{3}/u.test(l.text)) top ??= l.raw;
      if (l) lines.push(l);
    }
    let count = 0, after = 0, numberFound = false, numberAt = null, above = false; // above: Über der Nummer endet schon eine Karte, im Stapel schaut also eine andere darunter hervor
    for (const b of [...found].sort((a, b) => b.middle - a.middle)) { // von unten, bis die Nummer gefunden ist
      if (done.has(b) || count >= (above ? 16 : 10) || (numberFound && after >= (above ? 9 : 3)) || (bottom != null && b.middle < bottom - 0.17)) break;
      if (b.long && bottom != null && numberFound) continue;
      count++; if (numberFound) after++;
      const l = await read(b);
      if (!l) continue;
      if (/[\p{L}0-9]{3}/u.test(l.text)) bottom ??= l.raw;
      lines.push(l);
      if (numberAt != null && l.raw < numberAt - 0.01 && /nintendo|creatures|game ?freak/i.test(l.text)) above = true;
      if (parse([{ text: l.text, y: 0.95 }]).numbers.length) { if (above && l.raw < numberAt - 0.02) break; numberFound = true; numberAt ??= l.raw; }
    }
    this.extent = null;
    if (top == null) return [];
    const span = bottom != null && bottom - top > 0.4 ? bottom - top : null;
    // Wo der Text der Karte liegt, in Anteilen der Fläche. Daraus folgt ungefähr die Lage der ganzen Karte.
    const own = lines.filter(l => l.raw >= top - 0.01 && l.raw <= (bottom ?? 1) + 0.01).map(l => l.box);
    const head = own.filter(b => b.middle < top + 0.08), left = l => Math.min(...l.map(b => b.x)), right = l => Math.max(...l.map(b => b.x + b.w));
    if (head.length) this.extent = { top, bottom: span ? bottom : null, left: left(own), right: right(own), headLeft: left(head), headRight: right(head) };
    const placed = lines.map(({ raw, ...l }) => ({ ...l, y: Math.min(1, Math.max(0, span ? 0.04 + (raw - top) / span * 0.93 : raw)) }));
    return this.finish(image, H, placed, numberFound, down / across);
  }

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
      const r = await this.line(image, H, { x: b.x / W, y: b.y / HEIGHT, w: b.w / W, h: b.h / HEIGHT }, HEIGHT / W);
      if (!r.text || r.confidence < 0.5) continue;
      const line = { text: r.text, confidence: r.confidence, x: b.x / W, y: (b.y + b.h / 2) / HEIGHT, height: b.h / HEIGHT, box: { x: b.x / W, y: b.y / HEIGHT, h: b.h / HEIGHT } };
      lines.push(line);
      numberFound ||= parse([line]).numbers.length > 0;
    }
    lines.push(...await this.trainerName(image, H, lines));
    return this.finish(image, H, lines, numberFound, HEIGHT / W);
  }

  /** Auf den Trainer-Karten bis 2003 steht oben groß „TRAINER“ und der Name erst darunter, tiefer als auf allen anderen Karten. Fehlt er noch, wird dort nachgesehen. */
  async trainerName(image, H, lines) {
    const word = lines.find(l => l.y > 0.08 && l.y < 0.15 && /^\W*T[A-Z0-9]{3,8}\W*$/.test(l.text));
    if (!word || lines.some(l => l.y > word.y + 0.02 && l.y < 0.25)) return [];
    const y0 = 0.14, high = 0.08, w = W, h = 64, page = warp(image, H, [0, y0, 1, y0 + high], w, h), out = await this.det.run({ [this.det.inputNames[0]]: tensor(this.ort, page.data, w, h) }), found = [];
    for (const b of boxes(out[this.det.outputNames[0]].data, w, h).filter(b => b.w > b.h * 1.2 && b.y > 2).sort((a, b) => b.h - a.h).slice(0, 2)) {
      const place = { x: b.x / w, y: y0 + b.y / h * high, w: b.w / w, h: b.h / h * high }, r = await this.line(image, H, place, HEIGHT / W);
      if (r.confidence >= 0.6 && /\p{L}{3}/u.test(r.text)) found.push({ text: r.text, confidence: r.confidence, x: place.x, y: Math.min(0.19, place.y + place.h / 2), height: place.h, box: { x: place.x, y: place.y, h: place.h } });
    }
    return found;
  }

  /** Attacken, Fähigkeiten und Kartentext in der Mitte. Die Schrift ist größer als die Nummer und bleibt oft lesbar, wenn unten etwas fehlt. Große Zeilen zuerst. */
  async body(image, quad, most = 5) {
    const y0 = 0.49, high = 0.38, w = W, h = Math.round(HEIGHT * high / 32) * 32, H = homography(quad), page = warp(image, H, [0, y0, 1, y0 + high], w, h), lines = [];
    const out = await this.det.run({ [this.det.inputNames[0]]: tensor(this.ort, page.data, w, h) });
    for (const b of boxes(out[this.det.outputNames[0]].data, w, h).filter(b => b.w > b.h * 2.5).sort((a, b) => b.h - a.h || b.w - a.w).slice(0, most)) {
      const place = { x: b.x / w, y: y0 + b.y / h * high, w: b.w / w, h: b.h / h * high }, r = await this.line(image, H, place, HEIGHT / W);
      if (r.confidence >= 0.6) lines.push({ text: r.text, confidence: r.confidence, x: place.x, y: place.y + place.h / 2, height: place.h });
    }
    return lines;
  }

  /** Zweiter Blick auf die winzige Kartennummer: eine untere Ecke doppelt so groß und mit angehobenem Kontrast. */
  async closer(image, quad, turn, side = null) {
    const way = SIDE[side] ?? CLOSER, [left, wide, radius] = way[(turn - (SIDE[side] ? 1 : 0) + way.length) % way.length], w = 640, h = 288, H = homography(quad), high = wide * 63 / 88 * h / w;
    const page = sharpen(warp(image, H, [left, 1 - high, left + wide, 1], w, h), radius);
    const out = await this.det.run({ [this.det.inputNames[0]]: tensor(this.ort, page.data, w, h) }), lines = [], small = [];
    for (const b of boxes(out[this.det.outputNames[0]].data, w, h).filter(b => b.w > b.h * 1.2 && b.w < b.h * 20).sort((a, b) => b.y - a.y).slice(0, 7)) {
      const place = { x: left + b.x / w * wide, y: 1 - high + b.y / h * high, w: b.w / w * wide, h: b.h / h * high }, r = await this.line(image, H, place, 88 / 63, radius);
      const line = { text: r.text, confidence: r.confidence, x: place.x, y: Math.max(0.95, place.y + place.h / 2), height: place.h };
      if (r.confidence >= 0.5 && parse([line]).numbers.some(n => n.total && n.number !== "0")) lines.push(line); else if (r.confidence >= 0.5) small.push(line);
    }
    // Basis-Energien ab 2023 tragen keine Gesamtzahl: „SVE DE 002“, oft in zwei Teilen gelesen.
    const code = small.find(l => /^\W*(SVE|MEE)/.test(l.text)), digits = code && small.find(l => /^\W*0[0-9]{2}\W*$/.test(l.text) && Math.abs(l.y - code.y) < 0.015);
    if (!lines.length && digits) lines.push({ ...code, text: `${code.text.match(/SVE|MEE/)[0]} ${digits.text.match(/[0-9]{3}/)[0]}` }); // die winzige Sprache dahinter ist hier oft verlesen
    return lines;
  }

  /** Prüft gezielt, welche der möglichen Nummern auf der Karte steht. Das gelingt oft noch, wenn die Nummer zu unscharf zum freien Lesen ist oder die Textsuche sie im bunten Bild nicht findet.
   *  Die Zeile steht je Generation an fester Stelle; wegen ungenauer Kanten werden vier Höhen versucht. @returns je Nummer 0 (steht genau so da) bis −99 */
  async check(image, quad, texts, side, turn = 0) {
    const H = homography(quad), scores = texts.map(() => -99), high = 0.028, [x, wide, ys] = STRIP[side];
    for (const y of ys) {
      const result = await this.recognize(image, H, { x, y: y - high / 2, w: wide, h: high }, 88 / 63, null, turn % 2 === 0), test = spotter(result, this.characters);
      texts.forEach((t, i) => { scores[i] = Math.max(scores[i], test(t)); });
    }
    return scores;
  }

  /** Basis-Energien ohne Nummer: Nur das Jahr in der winzigen Zeile am unteren Rand verrät, dass es keine neuere ist. Die Zeile wird vergrößert gesucht und nur ihr Anfang gelesen, ganz wäre sie zu lang und würde gestaucht. */
  async foot(image, quad, turn = 0) {
    const H = homography(quad), w = 960, h = 192, x0 = 0.16, wide = 0.68, y0 = 0.925, high = wide * 63 / 88 * h / w;
    const page = sharpen(warp(image, H, [x0, y0, x0 + wide, y0 + high], w, h), [0, 12, 4][turn % 3]), out = await this.det.run({ [this.det.inputNames[0]]: tensor(this.ort, page.data, w, h) });
    // Im Stapel sind mehrere solche Zeilen zu sehen, die der obersten Karte liegt am höchsten.
    for (const b of boxes(out[this.det.outputNames[0]].data, w, h).filter(b => b.w > b.h * 9).sort((a, b) => a.y - b.y).slice(0, 2)) {
      const at = { x: x0 + (b.x - b.h * 0.3) / w * wide, y: y0 + b.y / h * high, w: b.w * 0.42 / w * wide, h: b.h / h * high };
      for (const radius of [null, 20, 0]) {
        const r = await this.line(image, H, at, 88 / 63, radius);
        if (r.confidence >= 0.6 && /^.{0,2}20(19|2[0-9])\W{0,2}[PFR][o0].{0,3}[mnr]/i.test(r.text)) return [{ text: `${r.text} Nintendo`, confidence: r.confidence, x: at.x, y: 0.97, height: at.h }];
      }
    }
    return [];
  }

  /** Basis-Energien ab 2023: Das Feld „SVE DE 002“ steht immer links unten. Im Stapel liegt die Karte aber oft höher oder tiefer als gedacht, deshalb wird ein breiter Streifen abgesucht. */
  async energyCode(image, quad) {
    const H = homography(quad), w = 960, h = 640, x0 = -0.06, y0 = 0.8, wide = 0.56, high = wide * 63 / 88 * h / w, unsure = [];
    for (const radius of [4, 2]) {
      const page = sharpen(warp(image, H, [x0, y0, x0 + wide, y0 + high], w, h), radius), out = await this.det.run({ [this.det.inputNames[0]]: tensor(this.ort, page.data, w, h) }), read = [];
      for (const b of boxes(out[this.det.outputNames[0]].data, w, h).filter(b => b.w > b.h * 1.1 && b.w < b.h * 8 && b.h > 14).sort((a, b) => a.y - b.y).slice(0, 10)) {
        const at = { x: x0 + b.x / w * wide, y: y0 + b.y / h * high, w: b.w / w * wide, h: b.h / h * high }, r = await this.line(image, H, at, 88 / 63, radius);
        if (r.confidence >= 0.5) read.push({ text: r.text, confidence: r.confidence, ...at });
      }
      // Von mehreren Karten im Stapel gilt die oberste: Ihr Feld liegt am weitesten oben und ist als einziges ganz zu sehen.
      for (const c of read.filter(l => /^\W*(SVE|MEE|SYE|SVF)/i.test(l.text))) {
        const joined = c.text.replace(/\s/g, "").match(/(0[0-9]{2})\W*$/)?.[1], beside = read.find(l => l !== c && /^\W*0[0-9]{2}\W*$/.test(l.text) && l.x > c.x && l.x < c.x + c.w + 0.12 && Math.abs(l.y + l.h / 2 - c.y - c.h / 2) < 0.018);
        const number = joined ?? beside?.text.match(/0[0-9]{2}/)[0];
        const line = number && { text: `${/^\W*MEE/i.test(c.text) ? "MEE" : "SVE"} ${number}`, confidence: Math.min(c.confidence, beside?.confidence ?? 1), x: c.x, y: 0.95, height: c.h };
        if (line && number < "030") return [line];
        if (line) { unsure.push(line); break; } // so hoch zählt kein Energie-Set: eine Ziffer ist verlesen, darüber entscheidet der Matcher
      }
    }
    return unsure;
  }

  /** @param b Zeile in Anteilen der Fläche, `ratio` = Höhe zu Breite der Fläche */
  async finish(image, H, lines, numberFound, ratio) {
    const year = numberFound ? null : await this.yearLine(image, H, lines, ratio);
    if (year) lines.push(year);
    return lines.map(({ box, ...l }) => l).sort((a, b) => a.y - b.y);
  }

  /** Bei Karten ohne lesbare Nummer hilft das Copyright-Jahr. Oft ist es vom Rest der Zeile getrennt, deshalb weiter links noch einmal lesen. */
  async yearLine(image, H, lines, ratio) {
    const hasYear = l => /(?:19|20)[0-9]{2}/.test(l.text);
    if (lines.some(l => l.y > 0.8 && hasYear(l))) return null;
    const line = lines.find(l => l.y > 0.8 && /nintendo|creatures/i.test(l.text));
    if (!line) return null;
    const { x, y, h } = line.box, from = Math.max(0, x - 0.2);
    const r = await this.line(image, H, { x: from, y, w: x + 0.12 - from, h }, ratio);
    return r.confidence >= 0.5 && hasYear(r) ? { text: r.text, confidence: r.confidence, x: from, y: line.y, height: h } : null;
  }

  /** bright: Es zählt die hellste Farbe je Bildpunkt. Schwarze Schrift hebt sich so auch von kräftigen Farben ab. */
  async recognize(image, H, b, ratio, radius = null, bright = false) {
    const h = 48, w = Math.min(960, Math.max(16, Math.round(b.w / (b.h * ratio) * h))), full = Math.max(96, Math.ceil(w / 32) * 32);
    const crop = warp(image, H, [b.x, b.y, b.x + b.w, b.y + b.h], w, h);
    if (bright) for (let i = 0, d = crop.data; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = Math.max(d[i], d[i + 1], d[i + 2]);
    if (radius != null) sharpen(crop, radius);
    return (await this.rec.run({ [this.rec.inputNames[0]]: tensor(this.ort, crop.data, w, h, full, h) }))[this.rec.outputNames[0]];
  }

  async line(image, H, b, ratio, radius = null) {
    const result = await this.recognize(image, H, b, ratio, radius);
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
