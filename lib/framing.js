// Hält den Ausschnitt im Kartenständer von selbst passend und erkennt, ob das iPhone noch scharfstellt. Ohne Kamera und Oberfläche, damit es sich prüfen lässt.

/** Schärfe eines kleinen Bildes in Kamera-Auflösung: Stärke feiner Kanten im Verhältnis zum Kontrast. Heller oder dunkler ändert sie kaum. */
export function sharpness({ data, width, height }) {
  let edges = 0, sum = 0, square = 0, n = 0; const at = (x, y) => data[(y * width + x) * 4 + 1];
  for (let y = 1; y < height - 1; y += 2) for (let x = 1; x < width - 1; x += 2) { const v = at(x, y); edges += Math.abs(4 * v - at(x - 1, y) - at(x + 1, y) - at(x, y - 1) - at(x, y + 1)); sum += v; square += v * v; n++; }
  return edges / n / Math.max(6, Math.sqrt(Math.max(0, square / n - (sum / n) ** 2)));
}

/** Meldet, solange das Bild von Aufnahme zu Aufnahme schärfer wird. */
export class Focus {
  #seen = []; #usual = []; #now = null;
  reset() { this.#seen = []; }
  /** Die Karte wurde sicher gelesen, also war das Bild scharf genug. */
  good() { if (this.#now != null) this.#usual = [...this.#usual, this.#now].slice(-9); }
  /** Viel unschärfer als die letzten gelesenen Karten: Das iPhone stellt noch scharf. Web-Apps können den Fokus nicht selbst verstellen, nur abwarten. */
  blurred() { const u = [...this.#usual].sort((a, b) => a - b); return u.length >= 3 && this.#now < 0.4 * u[u.length >> 1]; }
  rising(time, value) {
    this.#now = value; this.#seen = [...this.#seen.filter(s => time - s.time < 0.3), { time, value }];
    return this.#seen.length > 1 && value > this.#seen[0].value * 1.12;
  }
}

/** Merkt sich, wie die letzten sicher erkannten Karten im Rahmen lagen. Erst wenn zwei hintereinander gleich weit danebenliegen, wird nachgestellt. Eine einzelne schiefe Karte ändert nichts, das Bild springt also nicht. Nur die allererste Karte zählt sofort: Vorher weiß die App noch nicht, wo das Fach liegt. */
export class Framing {
  #off = null; known = false;
  reset() { this.#off = null; this.known = false; }
  /** quad: Kartenecken im Kamerabild; frame: { x, y, w } Mitte und Breite des Rahmens im Kamerabild. @returns null oder { x, y, w }: Mitte und Breite der Karte, auf die der Rahmen gehört */
  add(quad, frame) {
    const wide = (Math.hypot(quad[1][0] - quad[0][0], quad[1][1] - quad[0][1]) + Math.hypot(quad[2][0] - quad[3][0], quad[2][1] - quad[3][1])) / 2, x = quad.reduce((s, p) => s + p[0], 0) / 4, y = quad.reduce((s, p) => s + p[1], 0) / 4;
    const off = { x: (x - frame.x) / frame.w, y: (y - frame.y) / frame.w, size: wide / frame.w / FILL }, last = this.#off, first = !this.known; this.known = true;
    if (Math.abs(off.x) < 0.08 && Math.abs(off.y) < 0.08 && off.size > 0.8 && off.size < 1.14) { this.#off = null; return null; }
    this.#off = off;
    if (first) { this.#off = null; return { x, y, w: wide }; }
    if (!last || Math.abs(off.x - last.x) > 0.05 || Math.abs(off.y - last.y) > 0.05 || Math.abs(off.size / last.size - 1) > 0.07) return null;
    this.#off = null; return { x, y, w: wide };
  }
}
/** Wann wieder neben dem Rahmen gesucht wird. Solange die App noch nicht weiß, wo das Fach liegt, immer wieder mit wachsenden Pausen.
 *  Liegt das Fach schon fest, erst nach zwei leeren Blicken hintereinander: Ein leeres Fach ist meist nur leer. */
export class Patience {
  #next = -Infinity; #tries = 0; #empty = 0;
  /** Eine Karte wurde gelesen oder die Kamera neu gestartet. */
  reset() { this.#next = -Infinity; this.#tries = this.#empty = 0; }
  due(time, known) { this.#empty++; return time >= this.#next && (!known || this.#empty >= 2); }
  /** Die gezählte Karte passt im Ausschnitt nicht zum Katalogbild: Der Rahmen liegt daneben, auch wenn die Schrift noch lesbar war. */
  doubt() { this.#empty = 9; }
  /** Nach einer Suche ohne Fund. @returns true, wenn die gründliche Suche nach Text an der Reihe ist */
  missed(time) { this.#next = time + Math.min(15, 3 * 1.5 ** this.#tries++); return this.#tries % 3 === 0; }
}
/** Ist das Handy nur verrutscht, liegt die Karte noch nah am alten Platz. Weiter weg ist es wohl der Stapel daneben, und der darf nicht noch einmal zählen. */
export const isSlip = (quad, frame) => Math.hypot(quad.reduce((s, p) => s + p[0], 0) / 4 - frame.x, quad.reduce((s, p) => s + p[1], 0) / 4 - frame.y) < 0.55 * frame.w;
/** Die Karte füllt den Rahmen zu 86 %. */
export const FILL = 0.86;

/** Gelesen wird abwechselnd frei nach Text und genau an der Kartenkante. Hat eine Art die Basis-Energie schon gezeigt, bleibt es bei dieser: Mehr als Kopfzeile und Jahr steht auf ihr nicht, ein Wechsel kostet nur Aufnahmen.
 * @param energyBy auf welche Art die Energie zuletzt lesbar war: true frei, false an der Kante, null noch gar nicht */
export const readFreely = (attempt, found, energyBy = null) => energyBy ?? attempt % 2 === (found ? 1 : 0);
