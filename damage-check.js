// Sucht nach dem Zählen im Hintergrund nach Schäden. Wartet, bis gerade keine Karte gelesen wird, und bewahrt Bilder mit Fundstellen nur auf diesem Gerät auf.
const KEEP = 12, IDLE = 20000; // so viele Karten warten höchstens; danach wird der Hintergrundprozess beendet

const database = () => new Promise((resolve, reject) => { const r = indexedDB.open("schaeden", 1); r.onupgradeneeded = () => r.result.createObjectStore("bilder"); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
const store = async (mode, work) => { const db = await database(); try { return await new Promise((resolve, reject) => { const r = work(db.transaction("bilder", mode).objectStore("bilder")); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); }); } finally { db.close(); } };
/** Kamerabild zu einem Fund, oder null, zum Beispiel auf einem anderen Gerät */
export const pictureOf = key => store("readonly", s => s.get(key)).catch(() => null);
const keep = (key, blob) => store("readwrite", s => s.put(blob, key)).catch(() => {}); // voller Speicher: dann ohne Bild
/** Löscht Bilder, zu denen es keinen Eintrag mehr gibt. */
export async function tidy(used) { try { for (const key of await store("readonly", s => s.getAllKeys())) if (!used.has(key)) await store("readwrite", s => s.delete(key)); } catch { /* beim nächsten Start */ } }

export class DamageCheck {
  #queue = []; #worker = null; #running = false; #end = null; #failed = 0;
  /** @param busy liest der Scanner gerade? */
  constructor(busy) { this.busy = busy; }
  /** @param job.crop Kartenbild mit Rand @param job.original lädt das Originalbild @param job.done(damage|null) */
  add(job) { if (this.#failed > 2) return; this.#queue.push(job); if (this.#queue.length > KEEP) this.#queue.shift(); this.#run(); }
  async #run() {
    if (this.#running) return; this.#running = true; clearTimeout(this.#end);
    for (let job; (job = this.#queue.shift());) {
      while (this.busy()) await new Promise(r => setTimeout(r, 250));
      try { await this.#one(job); this.#failed = 0; } catch { if (++this.#failed > 2) this.#queue.length = 0; this.#stop(); }
    }
    this.#running = false; this.#end = setTimeout(() => this.#stop(), IDLE);
  }
  #stop() { this.#worker?.terminate(); this.#worker = null; }
  async #one({ crop, original, done }) {
    const o = await original().catch(() => null); if (!o) return; // ohne Internet oder ohne Bild lässt sich nichts vergleichen
    this.#worker ??= new Worker("./damage-worker.js", { type: "module" });
    const r = await new Promise((resolve, reject) => { const w = this.#worker, t = setTimeout(() => reject(new Error("keine Antwort")), 30000); w.onmessage = ({ data }) => { clearTimeout(t); data.error ? reject(new Error(data.error)) : resolve(data); }; w.onerror = e => { clearTimeout(t); reject(new Error(e.message)); }; w.postMessage({ crop, reference: o.picture }); });
    if (!r.found?.places.length) return done(null, r.found);
    const { view } = r, c = document.createElement("canvas"); c.width = view.width; c.height = view.height; c.getContext("2d").putImageData(new ImageData(view.data, view.width, view.height), 0, 0);
    const blob = await new Promise(f => c.toBlob(f, "image/jpeg", 0.8)); c.width = 0;
    const key = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`; if (blob) await keep(key, blob);
    done({ ...r.found, key, at: Date.now() }, r.found);
  }
}
