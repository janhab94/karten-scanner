// Anlernen: sammelt echte Vergleichsbilder für Glanz und Zustand. Alles bleibt im Arbeitsspeicher, bis es geteilt wird.
import { homography, warp } from "./lib/vision.js";

export const FINISHES = { normal: "Normal", holo: "Holo", reverse: "Reverse Holo" }, WEAR = { neu: "wie neu", benutzt: "benutzt" };
const W = 480, H = 672, TOP = 40, LIMIT = 20, AROUND = [-0.1, -0.1, 1.1, 1.1]; // etwas Rand, falls statt der Karte die Hülle erkannt wurde
const pause = ms => new Promise(r => setTimeout(r, ms));
const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };

export class Training {
  active = null; shots = [];
  start(finish, wear) { this.active = { finish, wear }; }
  stop() { this.active = null; }
  get isFull() { return this.shots.length >= LIMIT; }
  counts() { const n = {}; for (const s of this.shots) n[s.finish] = (n[s.finish] ?? 0) + 1; return n; }

  /** Vier Bilder der ausgerichteten Karte, die letzten zwei mit Licht, wenn das Gerät es erlaubt. Eins davon zusätzlich groß für Kanten und Ecken.
   *  @param look liefert { image, quad } der aktuellen Kameraaufnahme oder null, wenn gerade keine Karte sicher zu sehen ist */
  async capture(id, look, torch) {
    const sheet = canvas(4 * W, 2 * H + TOP), x = sheet.getContext("2d"), kind = this.active;
    let lit = false, sharp = null;
    x.fillStyle = "#fff"; x.fillRect(0, 0, sheet.width, sheet.height);
    try {
      for (let i = 0; i < 4; i++) {
        if (i === 2 && torch) { lit = await torch(true); await pause(450); } else if (i) await pause(220);
        let shot = null;
        for (let n = 0; n < 12 && !(shot = look()); n++) await pause(80);
        if (!shot) return false;
        if (i === 1) sharp = shot;
        this.#put(x, shot, 2 * W + i % 2 * W, TOP + (i >> 1) * H, W, H);
      }
    } finally { if (lit) await torch(false); }
    this.#put(x, sharp, 0, TOP, 2 * W, 2 * H);
    x.fillStyle = "#000"; x.font = "26px sans-serif";
    x.fillText(`${id} | ${FINISHES[kind.finish]} | ${WEAR[kind.wear]} | Licht ${lit ? "Bild 3+4" : "nein"} | Breite ${Math.round(Math.hypot(sharp.quad[1][0] - sharp.quad[0][0], sharp.quad[1][1] - sharp.quad[0][1]))}`, 8, 29);
    const blob = await new Promise(r => sheet.toBlob(r, "image/jpeg", 0.88));
    if (!blob) return false;
    this.shots.push({ id, ...kind, blob });
    return true;
  }
  #put(x, { image, quad }, left, top, w, h) { x.putImageData(new ImageData(warp(image, homography(quad), AROUND, w, h).data, w, h), left, top); }

  files() { return this.shots.map((s, i) => new File([s.blob], `anlernen-${String(i + 1).padStart(2, "0")}-${s.finish}.jpg`, { type: "image/jpeg" })); }
}
