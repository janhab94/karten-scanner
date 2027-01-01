// Live-Ansicht: zeigt am Notebook, was der Scanner gerade tut. Aus, solange der Nutzer sie nicht einschaltet.
// Am schnellsten geht es direkt im WLAN. Bis die Verbindung steht, oder wenn das WLAN sie nicht zulässt, liegt der neueste Stand alle 15 s im privaten Speicher, auf einem eigenen Zweig.
const CARDS = 6, LINES = 60, SLOW = 15000, FAST = 400, LOOK = 3000; // GitHub erlaubt etwa 500 Schreibvorgänge in der Stunde, und die Sicherung der Sammlung braucht auch welche
const SILENT = new Set(["Stand", "Bewegung", "Ablauf"]);

/** Was bei einer Karte verglichen wurde, so wie die Live-Ansicht es zeigt. */
export function steps(outcome, top = []) {
  const e = outcome.evidence, pair = m => ({ id: m.card.id, name: m.card.name, set: m.card.set.name, local: m.card.local, official: m.card.set.official || null, score: m.score ?? null, sameName: m.nameSimilarity ?? null, sameNumber: !!m.numberMatches, sameSet: !!m.setConfirmed, looks: m.looks ?? null });
  return {
    read: { names: e.names.slice(0, 5), numbers: e.numbers.slice(0, 4).map(n => `${n.number}${n.total ? `/${n.total}` : ""}`), sets: [...e.codes ?? []].slice(0, 3), hp: e.hp ?? null, year: e.year ?? null },
    looks: top.slice(0, 3).map(m => ({ id: m.card.id, name: m.card.name, set: m.card.set.name, local: m.card.local, score: +m.score.toFixed(2) })), matches: outcome.matches.slice(0, 4).map(pair), type: outcome.type, reason: outcome.reason ?? null, attempts: outcome.attempts,
  };
}

export class Live {
  state = "bereit"; error = null; at = null; direct = false;
  #cards = []; #lines = []; #sent = new Map(); #timer = null; #looking = null; #busy = null; #again = false; #last = -Infinity; #peer = null; #offer = null; #round = 0;
  /** @param store { put(text), answer(), remove() } der private Speicher @param connect baut das Angebot für die direkte Verbindung @param ready() eingeschaltet und verbunden?
   *  @param status() Zustand des Scanners @param update(card) frischt Ausführung, Preis usw. auf, false = Scan gibt es nicht mehr */
  constructor({ store, connect = null, ready, status = () => ({}), update = () => true, changed = () => {}, slow = SLOW, fast = FAST, look = LOOK, now = () => Date.now() }) { Object.assign(this, { store, connect, ready, status, update, changed, slow, fast, look, now }); }
  line(kind, text) { if (!this.ready()) return; if (!SILENT.has(kind)) { this.#lines.push([this.now(), kind, String(text).slice(0, 400)]); if (this.#lines.length > LINES) this.#lines.shift(); } if (this.direct || !SILENT.has(kind)) this.touch(); }
  card(card) { if (!this.ready()) return; this.#cards.unshift(card); this.#cards.length = Math.min(this.#cards.length, CARDS); this.touch(); }
  find(id) { return this.#cards.find(c => c.id === id); }
  touch() {
    if (!this.ready()) return; if (!this.#offer && this.connect) this.#invite();
    if (this.#busy) { this.#again = true; return; }
    this.#timer ??= setTimeout(() => { this.#timer = null; this.push(); }, Math.max(this.direct ? 50 : 300, (this.direct ? this.fast : this.slow) - (this.now() - this.#last)));
  }
  /** @param direct direkt gehen nur neue Bilder mit, über den Speicher nur die der beiden neuesten Karten */
  text(direct = false) {
    this.#cards = this.#cards.filter(c => this.update(c) !== false);
    const cards = this.#cards.map((c, i) => { const { photo, ...rest } = c; if (direct ? this.#sent.get(c.id) === photo : i > 1) return rest; if (direct) this.#sent.set(c.id, photo); return c; });
    return JSON.stringify({ format: 1, at: this.now(), direct, offer: direct ? null : this.#offer, status: this.status(), cards, lines: this.#lines });
  }
  async push() {
    if (this.#busy || !this.ready()) return; this.#again = false; this.#last = this.now();
    if (this.direct) { if (this.#peer.full) { this.touch(); return; } try { this.#peer.send(this.text(true)); this.at = this.now(); } catch { this.#lost(); } return; }
    this.#busy = this.store.put(this.text()).then(() => { this.state = "gut"; this.error = null; this.at = this.now(); }, e => { this.state = e.kind === "offline" ? "offline" : "fehler"; this.error = e.message; this.#last = this.now() + (e.kind === "offline" ? this.slow : 20 * this.slow); this.#again = e.kind !== "schluessel"; }); // nach einer Sperre erst nach Minuten wieder
    await this.#busy; this.#busy = null; this.changed(); if (this.#again && this.ready()) this.touch();
  }
  async #invite() {
    const round = ++this.#round; this.#offer = { id: null };
    try {
      const peer = await this.connect({ opened: () => { if (round !== this.#round) return; this.direct = true; clearTimeout(this.#looking); clearTimeout(this.#timer); this.#timer = null; this.#sent.clear(); this.state = "gut"; this.at = this.now(); this.#last = -Infinity; this.changed(); this.touch(); }, closed: () => { if (round === this.#round) this.#lost(); } });
      if (round !== this.#round) { peer.close(); return; }
      this.#peer = peer; this.#offer = { id: `${this.now()}-${round}`, sdp: peer.sdp }; this.touch(); this.#await(round);
    } catch { /* ohne direkte Verbindung bleibt der Weg über den Speicher */ }
  }
  /** Hat das Notebook geantwortet? */
  #await(round, last = null) {
    clearTimeout(this.#looking); this.#looking = setTimeout(async () => {
      if (round !== this.#round || this.direct || !this.ready()) return; let taken = last;
      if (this.state === "gut") try { const a = await this.store.answer(); if (round !== this.#round) return; if (a?.to === this.#offer.id && a.sdp !== last) { taken = a.sdp; await this.#peer.accept(a.sdp); } } catch { /* noch keine Antwort */ }
      this.#await(round, taken);
    }, this.look);
  }
  #lost() { this.#round++; this.direct = false; this.#peer?.close(); this.#peer = null; this.#offer = null; clearTimeout(this.#looking); this.changed(); if (this.ready()) this.touch(); }
  /** Ausgeschaltet: nichts bleibt liegen, auch nicht im Speicher */
  async stop() {
    clearTimeout(this.#timer); clearTimeout(this.#looking); this.#timer = null; this.#round++; this.direct = false; this.#peer?.close(); this.#peer = null; this.#offer = null; this.#cards = []; this.#lines = []; this.#sent.clear(); this.state = "bereit"; this.#last = -Infinity;
    await this.#busy; if (!this.ready()) await this.store.remove().catch(() => {});
  }
}
