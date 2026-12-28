// Anlernen: sammelt echte Vergleichsbilder für den Glanz. Alles bleibt im Arbeitsspeicher, bis es geteilt wird.
import { homography, warp } from "./lib/vision.js";

export const FINISHES = { normal: "Normal", holo: "Holo", reverse: "Reverse Holo" };
const W = 480, H = 672, TOP = 40, LIMIT = 60, PACK = 20, AROUND = [-0.1, -0.1, 1.1, 1.1]; // etwas Rand, falls statt der Karte die Hülle erkannt wurde
const pause = ms => new Promise(r => setTimeout(r, ms));
const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };

export class Training {
  /** shots: noch nicht geteilt, last: zuletzt geteiltes Paket, sent: Anzahl je Ausführung */
  active = null; shots = []; last = []; sent = {};
  start(finish) { this.active = { finish }; }
  stop() { this.active = null; }
  get isFull() { return this.shots.length >= LIMIT; }
  counts() { const n = { ...this.sent }; for (const s of this.shots) n[s.finish] = (n[s.finish] ?? 0) + 1; return n; }

  /** Vier Bilder der Karte, eins davon zusätzlich groß. Ohne Licht: Der Lichtfleck der Lampe sieht auch auf normalen Karten wie Glanz aus.
   *  @param look liefert { image, quad } der aktuellen Kameraaufnahme @param sure Karte sicher erkannt? @param note kurze Angabe zu Kamera und Fassung */
  async capture(id, look, sure, note) {
    const sheet = canvas(4 * W, 2 * H + TOP), x = sheet.getContext("2d"), kind = this.active;
    let sharp = null;
    x.fillStyle = "#fff"; x.fillRect(0, 0, sheet.width, sheet.height);
    for (let i = 0; i < 4; i++) {
      if (i) await pause(150);
      const shot = look();
      if (i === 1) sharp = shot;
      this.#put(x, shot, 2 * W + i % 2 * W, TOP + (i >> 1) * H, W, H);
    }
    this.#put(x, sharp, 0, TOP, 2 * W, 2 * H);
    x.fillStyle = "#000"; x.font = "26px sans-serif";
    x.fillText(`${id}${sure ? "" : " (unsicher)"} | ${FINISHES[kind.finish]} | ${note}`, 8, 29);
    const blob = await new Promise(r => sheet.toBlob(r, "image/jpeg", 0.88));
    if (!blob) return false;
    this.shots.push({ id, ...kind, blob });
    return true;
  }
  #put(x, { image, quad }, left, top, w, h) { x.putImageData(new ImageData(warp(image, homography(quad), AROUND, w, h).data, w, h), left, top); }

  /** Höchstens 20 Bilder auf einmal, mehr nimmt kaum eine App an. */
  get pack() { return this.shots.slice(0, PACK); }
  files(shots = this.pack) { return shots.map((s, i) => new File([s.blob], `anlernen-${String(i + 1).padStart(2, "0")}-${s.finish}-${s.id}.jpg`, { type: "image/jpeg" })); }
  done(pack) { for (const s of pack) this.sent[s.finish] = (this.sent[s.finish] ?? 0) + 1; this.shots = this.shots.filter(s => !pack.includes(s)); this.last = pack; }
}
