// Entscheidet, ob die Taschenlampe gebraucht wird. Ohne Kamera, damit es sich prüfen lässt.

/** Helligkeit der hellsten 5 % und Anteil überstrahlter Punkte im Rechteck. Jede Karte hat helle Stellen (Rand, Textfeld), auch bei dunklem Bild. */
export function brightness({ data, width }, { x, y, w, h }) {
  const bins = new Uint32Array(256); let n = 0;
  for (let b = Math.max(0, y | 0); b < y + h; b += 2) for (let a = Math.max(0, x | 0); a < x + w; a += 2) { const p = (b * width + a) * 4; if (p + 2 < data.length) { bins[Math.round(data[p] * 0.299 + data[p + 1] * 0.587 + data[p + 2] * 0.114)]++; n++; } }
  let left = n * 0.05, top = 255; while (top > 0 && (left -= bins[top]) > 0) top--;
  let glare = 0; for (let i = 250; i < 256; i++) glare += bins[i];
  return { top, glare: n ? glare / n : 0 };
}

/** Gemessen an Fotos des Nutzers: gute Aufnahmen ab 134, zu dunkler Kartenständer 109. Mit Lampe spiegeln die Karten, deshalb erst angehen, wenn es nötig ist. */
/** Fast schwarz ist kein dunkler Raum, sondern ein verdecktes Objektiv, etwa beim Umsetzen in den Kartenständer. */
const COVERED = 15;
const DARK = 110, DIM = 150, GLARE = 0.06, WAIT = 1.2, IDLE = 45, PAUSE = 120;
export class Light {
  on = false; #wanted = false; #looks = []; #dark = null; #glare = null; #active = 0; #blocked = -Infinity;
  /** @param keep Die Kamera startet nur neu: Braucht der Stapel Licht, gilt das weiter. @returns soll es gleich wieder an? */
  reset(time = 0, keep = false) { this.on = this.#wanted = keep && this.#wanted; this.#looks = []; this.#dark = this.#glare = null; this.#active = time; this.#blocked = -Infinity; return this.on; }
  /** Die Kartennummer war mehrmals nicht lesbar: Dann hilft Licht schon, bevor es richtig dunkel ist. */
  help(time, { top }) {
    if (this.on || top >= DIM || top < COVERED || time - this.#blocked < PAUSE) return false;
    this.#active = time; this.#dark = this.#glare = null; return this.on = true;
  }
  /** Erster Blick auf eine neue Karte: War ihre Nummer lesbar? @returns true, wenn das bei vier der letzten sechs nicht so war */
  look(read) { this.#looks = [...this.#looks, !read].slice(-6); return this.#looks.filter(Boolean).length >= 4; }
  /** Mehrere Karten hintereinander waren nicht auf den ersten Blick lesbar. Mit mehr Licht stellt das iPhone sicherer scharf: In 400 Scans brauchten ohne Lampe 82 % der Karten einen zweiten Blick, mit Lampe 20 %. Sie bleibt deshalb für den ganzen Stapel. */
  need(time, { top }) {
    if (this.on || top < COVERED || time - this.#blocked < PAUSE) return false;
    this.#active = time; this.#dark = this.#glare = null; this.#looks = []; return this.on = this.#wanted = true;
  }
  /** @param card liegt etwas im Rahmen, das gemessen werden kann? @param moving bewegt sich gerade etwas? @returns null oder "an", "ruhe" (aus, weil nichts passiert), "spiegelt" (aus) */
  update(time, { top, glare }, card, moving) {
    if (moving) this.#active = time;
    if (this.on) {
      this.#glare = card && glare > GLARE ? this.#glare ?? time : null;
      if (this.#glare != null && time - this.#glare >= WAIT) { this.on = this.#wanted = false; this.#glare = null; this.#blocked = time; return "spiegelt"; }
      if (time - this.#active > IDLE) { this.on = false; return "ruhe"; }
      return null;
    }
    if (this.#wanted && moving) return (this.on = true, "an");
    this.#dark = card && top < DARK && top >= COVERED ? this.#dark ?? time : null;
    if (this.#dark == null || time - this.#dark < WAIT || time - this.#blocked < PAUSE || time - this.#active > IDLE) return null;
    this.on = true; this.#dark = null; return "an";
  }
}

/** Misst Karte und Umgebung getrennt. Ein weißer Kartenständer ist viel heller als die Karte: Die Kamera richtet sich nach ihm und nimmt die Karte zu dunkel auf.
 *  @param quad Ecken der Karte @returns hellste Stellen der Karte (`card`) und der Fläche daneben (`around`), 0 bis 255, oder null */
export function meter({ data, width, height }, quad) {
  const xs = quad.map(p => p[0]), ys = quad.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), w = x1 - x0, h = y1 - y0;
  const inside = new Uint32Array(256), outside = new Uint32Array(256), step = Math.max(1, Math.round(w / 150)); let a = 0, b = 0;
  for (let y = 0; y < height; y += step) for (let x = 0; x < width; x += step) {
    const p = (y * width + x) * 4, v = Math.max(data[p], data[p + 1], data[p + 2]);
    if (x > x0 + w * 0.06 && x < x1 - w * 0.06 && y > y0 + h * 0.06 && y < y1 - h * 0.06) { inside[v]++; a++; } else if (x < x0 - w * 0.03 || x > x1 + w * 0.03 || y < y0 - h * 0.03 || y > y1 + h * 0.03) { outside[v]++; b++; }
  }
  const high = (bins, n) => { let left = n * 0.03, v = 255; while (v > 0 && (left -= bins[v]) > 0) v--; return v; };
  return a > 200 ? { card: high(inside, a), around: b > 200 ? high(outside, b) : null } : null;
}
/** Neue Belichtungskorrektur in Blendenstufen, wenn das Handy sie steuern lässt. null = so lassen */
export function exposureFor(card, now, { min, max }) {
  const want = Math.log2(200 / Math.max(20, card)); if (Math.abs(want) < 0.4) return null;
  const next = Math.min(max, Math.max(min, now + Math.max(-1, Math.min(1, want)))); return Math.abs(next - now) < 0.2 ? null : next;
}
