// Kartenfotos: von jedem Scan ein komprimiertes Foto ohne und eines mit Licht, abgelegt im privaten Speicherort auf GitHub (Zweig „fotos“).
// Damit lassen sich Karten später neu auswerten, ohne sie noch einmal zu scannen. Auf dem Gerät liegt ein Foto nur, bis es angekommen ist.
// Der Dateiname ist der Zeitpunkt des Scans. Er steht auch beim Exemplar in der Sammlung und bleibt gleich, wenn die Karte berichtigt wird.

const wait = r => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
/** @param at Zeitpunkt des Scans @param lit mit Licht aufgenommen? */
export const photoName = (at, lit) => `${at.toString(36)}-${lit ? "licht" : "ohne"}.jpg`;
export const photoTime = name => { const m = /^([0-9a-z]{6,9})-(?:licht|ohne)\.jpg$/.exec(name); return m ? parseInt(m[1], 36) : null; };

/** Rand um die Karte auf dem Foto, im Verhältnis zur Karte */
export const AROUND = 0.03;
const BATCH = 20, PAUSE = 12000, QUICK = 3000, FIRST = 150, HOUR = 3600000, DAY = 86400000; // GitHub erlaubt 500 Schreibvorgänge je Stunde. Die Sammlung soll davon immer genug haben: erst 150 Fotos zügig, danach langsam.
export class Archive {
  state = "bereit"; error = null; waiting = 0; #timer = null; #running = null; #done = []; #sent = []; #cleaned = 0;
  /** @param base Zwischenspeicher mit set(name, blob), names(), get(name), remove(name) @param cloud { blob(blob), photos(add, remove), photoNames() }
   *  @param ready darf gesendet werden? @param busy gerade nicht stören @param scans Zeitpunkte aller Scans der Sammlung als Set, null = unbekannt */
  constructor({ base = browser(), cloud, ready, busy = () => false, scans = () => null, changed = () => {}, pause = null, now = Date.now, memo = null }) { Object.assign(this, { base, cloud, ready, busy, scans, changed, pause, now, memo }); const m = memo?.get(); if (m) { this.#done = m.done ?? []; this.#sent = m.sent ?? []; } }
  /** Was schon bei GitHub liegt, aber noch nicht eingetragen ist. Wird die App geschlossen, geht es dort weiter statt von vorn. */
  #keep() { this.memo?.set({ done: this.#done, sent: this.#sent }); }
  get #pace() { this.#sent = this.#sent.filter(t => this.now() - t < HOUR); return this.pause ?? (this.#sent.length < FIRST ? QUICK : PAUSE); }

  async start() { try { this.waiting = (await this.base.names()).length; } catch { return; /* ohne Zwischenspeicher keine Fotos */ } this.changed(); this.#later(); }
  async add(name, blob) {
    try { await this.base.set(name, blob); } catch { this.state = "voll"; this.changed(); return false; }
    this.waiting = (await this.base.names()).length; this.changed(); this.#later(); return true;
  }
  /** Die Fotos eines Scans, erst vom Gerät, sonst aus dem Speicherort. @returns [{ blob, lit }] */
  async of(at) {
    const names = await this.base.names().catch(() => []), from = async get => { const found = []; for (const lit of [true, false]) { const blob = await get(photoName(at, lit)); if (blob) found.push({ blob, lit }); } return found; };
    const here = await from(n => names.includes(n) ? this.base.get(n) : null); return here.length ? here : from(n => this.cloud.photo(n)); // noch nicht hochgeladen? Dann geht es auch ohne Netz
  }
  stop() { clearTimeout(this.#timer); this.#timer = null; }
  #later(time = this.#pace) { if (this.ready()) this.#timer ??= setTimeout(() => { this.#timer = null; this.send(); }, time); }
  /** Schickt das nächste Foto. Eingetragen werden sie zu mehreren, damit nicht jedes einen eigenen Eintrag im Verlauf bekommt. */
  send() { return this.#running ??= this.#step().finally(() => { this.#running = null; }); }
  async #step() {
    if (!this.ready()) return;
    if (this.busy()) return this.#later();
    let next;
    try {
      const names = (await this.base.names()).filter(n => !this.#done.some(d => d.name === n)), name = names[0];
      if (name) { this.#done.push({ name, sha: await this.cloud.blob(await this.base.get(name)) }); this.#sent.push(this.now()); this.#keep(); }
      if (this.#done.length >= BATCH || names.length <= 1 && this.#done.length) {
        const batch = [...this.#done]; await this.cloud.photos(batch, []); this.#done = []; this.#keep();
        for (const d of batch) await this.base.remove(d.name);
      }
      this.waiting = (await this.base.names()).length; this.state = "gut"; this.error = null;
      if (!this.waiting) { if (this.now() - this.#cleaned > DAY) { this.#cleaned = this.now(); await this.clean(); } this.changed(); return; }
    } catch (e) { this.state = e.kind === "offline" ? "offline" : "fehler"; this.error = e.message; next = e.kind === "offline" ? 300000 : 900000; if (e.kind !== "offline") { this.#done = []; this.#keep(); } }
    this.changed(); this.#later(next);
  }
  /** Fotos von Karten, die nicht mehr in der Sammlung sind, kommen weg. Erst nach einem Tag, damit sich ein Löschen zurücknehmen lässt. */
  async clean() {
    const scans = this.scans(); if (!scans?.size) return 0;
    const gone = (await this.cloud.photoNames()).filter(n => { const t = photoTime(n); return t != null && !scans.has(t) && this.now() - t > DAY; });
    if (gone.length) await this.cloud.photos([], gone); return gone.length;
  }
}
/** Eigene Datenbank: Scheitert sie, bleiben Sammlung und kleine Bilder unberührt. */
function browser() {
  const base = new Promise((resolve, reject) => { const r = indexedDB.open("kartenfotos", 1); r.onupgradeneeded = () => r.result.createObjectStore("fotos"); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
  base.catch(() => {}); const store = async mode => (await base).transaction("fotos", mode).objectStore("fotos");
  return { set: async (n, blob) => wait((await store("readwrite")).put(await blob.arrayBuffer(), n)), names: async () => wait((await store("readonly")).getAllKeys()),
    get: async n => new Blob([await wait((await store("readonly")).get(n))], { type: "image/jpeg" }), remove: async n => wait((await store("readwrite")).delete(n)) };
}
