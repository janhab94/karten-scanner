// Live-Ansicht: schickt den Stand des Scanners laufend in den privaten Speicher, damit man am Notebook zusehen kann. Aus, solange der Nutzer sie nicht einschaltet.
// Dort liegt immer nur der neueste Stand, auf einem eigenen Zweig. Die Sammlung und ihr Verlauf bleiben unberührt.
const CARDS = 6, LINES = 80, GAP = 4500; // GitHub erlaubt 5.000 Abrufe in der Stunde, gesendet wird mit je drei

/** Was bei einer Karte verglichen wurde, so wie die Live-Ansicht es zeigt. */
export function steps(outcome, top = []) {
  const e = outcome.evidence, pair = m => ({ id: m.card.id, name: m.card.name, set: m.card.set.name, local: m.card.local, official: m.card.set.official || null, score: m.score ?? null, sameName: m.nameSimilarity ?? null, sameNumber: !!m.numberMatches, sameSet: !!m.setConfirmed, looks: m.looks ?? null });
  return {
    read: { names: e.names.slice(0, 5), numbers: e.numbers.slice(0, 4).map(n => `${n.number}${n.total ? `/${n.total}` : ""}`), sets: [...e.codes ?? []].slice(0, 3), hp: e.hp ?? null, year: e.year ?? null },
    looks: top.slice(0, 3).map(m => ({ id: m.card.id, name: m.card.name, score: +m.score.toFixed(2) })), matches: outcome.matches.slice(0, 4).map(pair), type: outcome.type, reason: outcome.reason ?? null, attempts: outcome.attempts,
  };
}

export class Live {
  state = "bereit"; error = null; at = null; #cards = []; #lines = []; #timer = null; #busy = false; #again = false; #last = -Infinity;
  /** @param send(text) legt den Stand ab @param ready() eingeschaltet und verbunden? @param status() Zustand des Scanners @param update(card) frischt Ausführung, Preis usw. auf */
  constructor({ send, ready, status = () => ({}), update = () => {}, changed = () => {}, gap = GAP, now = () => Date.now() }) { Object.assign(this, { send, ready, status, update, changed, gap, now }); }
  line(kind, text) { if (!this.ready()) return; this.#lines.push([this.now(), kind, String(text).slice(0, 400)]); if (this.#lines.length > LINES) this.#lines.shift(); this.touch(); }
  card(card) { if (!this.ready()) return; this.#cards.unshift(card); this.#cards.length = Math.min(this.#cards.length, CARDS); this.touch(); }
  find(id) { return this.#cards.find(c => c.id === id); }
  touch() { if (!this.ready()) return; if (this.#busy) { this.#again = true; return; } this.#timer ??= setTimeout(() => { this.#timer = null; this.push(); }, Math.max(300, this.gap - (this.now() - this.#last))); }
  text() { for (const c of this.#cards) this.update(c); return JSON.stringify({ format: 1, at: this.now(), status: this.status(), cards: this.#cards, lines: this.#lines }); }
  async push() {
    if (this.#busy || !this.ready()) return; this.#busy = true; this.#again = false; this.#last = this.now();
    try { await this.send(this.text()); this.state = "gut"; this.error = null; this.at = this.now(); } catch (e) { this.state = e.kind === "offline" ? "offline" : "fehler"; this.error = e.message; this.#last = this.now() + 15000; } // erst nach einer Pause erneut
    this.#busy = false; this.changed(); if (this.#again) this.touch();
  }
  /** Ausgeschaltet: nichts bleibt liegen */
  stop() { clearTimeout(this.#timer); this.#timer = null; this.#cards = []; this.#lines = []; this.state = "bereit"; }
}
