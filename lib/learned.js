// Lernt aus den Bestätigungen und Korrekturen des Nutzers, nur auf diesem Gerät.
// 1. Verwechslungen: Hat der Nutzer Karte A in B berichtigt, zählt A erst wieder ungefragt, wenn der Nutzer sie zweimal bestätigt hat.
// 2. Eigene Vergleichsbilder: Karten ohne Katalogbild bekommen das gemittelte Aussehen ihrer Aufnahmen (als 96 Zahlen, kein Foto).
//    Das geht auch von selbst (auto), wenn Name und Nummer sicher gelesen sind. Eine Korrektur des Nutzers ersetzt es.
const MOST = 600, TRUST = 2, OWN = 3;

/** Aussehen als kurzer Text zum Speichern, auf ganze Zahlen bis 127 gebracht */
export function pack(v) { if (!v) return null; let top = 0; for (const x of v) top = Math.max(top, Math.abs(x)); return btoa(String.fromCharCode(...new Uint8Array(Int8Array.from(v, x => Math.round(x / (top || 1) * 127)).buffer))); }
const unpack = s => Int8Array.from(atob(s), c => c.charCodeAt(0));

/** Energie ohne Kartennummer. Ihr Motiv wechselt fast jedes Jahr, ein gemitteltes Bild davon sähe auch nummerierten Energien ähnlich; und verwechselt wird sie nur, wenn die Nummer übersehen wurde. Zu lernen gibt es an ihr also nichts. */
const plain = id => id?.startsWith("energie-");

export class Learned {
  /** @param store { get(), set(v) } @param pictured(id) gibt es ein Katalogbild? */
  constructor(store, pictured = () => true) {
    this.store = store; this.pictured = pictured; const list = store.get();
    this.list = Array.isArray(list) ? list.filter(e => e && typeof e.id === "string" && typeof e.card === "string" && !plain(e.card)) : [];
  }
  /** Der Nutzer sagt, welche Karte es war. Ein zweites Urteil zum selben Scan ersetzt das erste. @param wrong was die App gezählt hatte, falls falsch @returns hat sich etwas geändert? */
  teach({ id, card, wrong = null, mark = null, auto = false }) {
    if (auto && (!card || this.pictured(card) || !mark || this.list.filter(e => e.auto && e.card === card).length >= OWN)) return false;
    const had = this.list.some(e => e.id === id); this.list = this.list.filter(e => e.id !== id);
    if (plain(card)) { if (had) this.#save(); return had; }
    const keep = card && !this.pictured(card) && mark, pair = card && wrong && wrong !== card, vouch = card && !auto && !pair && this.#pairs(card).length;
    if (!keep && !pair && !vouch) { if (had) this.#save(); return had; }
    this.list.push({ id, card, ...(auto ? { auto } : {}), ...(pair ? { wrong } : {}), ...(keep ? { mark: typeof mark === "string" ? mark : pack(mark) } : {}) });
    // Voll: zuerst selbst Gelerntes vergessen, Verwechslungen zuletzt
    while (this.list.length > MOST) { const own = this.list.findIndex(e => e.auto); this.list.splice(own >= 0 ? own : Math.max(0, this.list.findIndex(e => !e.wrong)), 1); }
    this.#save(); return true;
  }
  #save() { this.store.set(this.list); }
  #pairs(card) { return this.list.filter(e => e.wrong === card); }
  /** Karten, mit denen diese schon verwechselt wurde und die seitdem nicht oft genug bestätigt ist. */
  doubts(card) {
    let last = -1; this.list.forEach((e, i) => { if (e.wrong === card) last = i; });
    if (last < 0 || this.list.slice(last + 1).filter(e => e.card === card && !e.wrong && !e.auto).length >= TRUST) return [];
    return [...new Set(this.#pairs(card).map(e => e.card))];
  }
  /** Gemitteltes Aussehen je Karte ohne Katalogbild */
  pictures() {
    const by = new Map();
    for (const e of this.list) if (e.mark && !this.pictured(e.card)) {
      const v = unpack(e.mark); let l = 0; for (const x of v) l += x * x; l = Math.sqrt(l) || 1;
      const sum = by.get(e.card) ?? new Float32Array(v.length); if (sum.length === v.length) v.forEach((x, i) => { sum[i] += x / l; }); by.set(e.card, sum);
    }
    return [...by].map(([card, sum]) => { const top = Math.max(...sum.map(Math.abs)) || 1; return { card, features: Int8Array.from(sum, x => Math.round(x / top * 127)) }; });
  }
  get counts() { return { pictures: new Set(this.list.filter(e => e.mark && !this.pictured(e.card)).map(e => e.card)).size, pairs: new Set(this.list.filter(e => e.wrong).map(e => `${e.wrong}>${e.card}`)).size }; }
  /** Stand von vorher, wenn der Nutzer eine Korrektur zurücknimmt */
  reset(list) { this.list = [...list]; this.#save(); }
  clear() { this.list = []; this.#save(); }
}
