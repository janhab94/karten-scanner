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
  on = false; #dark = null; #glare = null; #active = 0; #blocked = -Infinity;
  reset(time = 0) { this.on = false; this.#dark = this.#glare = null; this.#active = time; this.#blocked = -Infinity; }
  /** Die Kartennummer war mehrmals nicht lesbar: Dann hilft Licht schon, bevor es richtig dunkel ist. */
  help(time, { top }) {
    if (this.on || top >= DIM || top < COVERED || time - this.#blocked < PAUSE) return false;
    this.#active = time; this.#dark = this.#glare = null; return this.on = true;
  }
  /** @param card liegt etwas im Rahmen, das gemessen werden kann? @param moving bewegt sich gerade etwas? @returns null oder "an", "ruhe" (aus, weil nichts passiert), "spiegelt" (aus) */
  update(time, { top, glare }, card, moving) {
    if (moving) this.#active = time;
    if (this.on) {
      this.#glare = card && glare > GLARE ? this.#glare ?? time : null;
      if (this.#glare != null && time - this.#glare >= WAIT) { this.on = false; this.#glare = null; this.#blocked = time; return "spiegelt"; }
      if (time - this.#active > IDLE) { this.on = false; return "ruhe"; }
      return null;
    }
    this.#dark = card && top < DARK && top >= COVERED ? this.#dark ?? time : null;
    if (this.#dark == null || time - this.#dark < WAIT || time - this.#blocked < PAUSE || time - this.#active > IDLE) return null;
    this.on = true; this.#dark = null; return "an";
  }
}
