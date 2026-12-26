// Ablauf des Massenscans, ohne Kamera und Oberfläche. Übertragen aus der iPhone-App (MassScanEngine).
import { number } from "./text.js";

const changedBits = 14, movement = 0.02;
export function distance(a, b) { let n = 0; for (let i = 0; i < 2; i++) for (let v = a[i] ^ b[i]; v; v &= v - 1) n++; return n; }

export class Accumulator {
  frames = 0; #copyright = 0; #looks = null; #types = null;
  #count = { numbers: new Map(), names: new Map(), codes: new Map(), language: new Map(), hints: new Map(), hp: new Map(), year: new Map(), energy: new Map() };
  add(e) {
    this.frames++;
    if (e.copyright) this.#copyright++;
    if (e.looks) { if (!this.#looks) this.#looks = e.looks.slice(); else e.looks.forEach((v, i) => { if (v > this.#looks[i]) this.#looks[i] = v; }); }
    if (e.types) { this.#types ??= new Float32Array(e.types.length); e.types.forEach((v, i) => { this.#types[i] += v; }); }
    const plus = (m, k) => { if (k != null) m.set(k, (m.get(k) ?? 0) + 1); }, c = this.#count;
    e.numbers.forEach(n => plus(c.numbers, `${n.number}/${n.total ?? ""}`));
    e.names.forEach(n => plus(c.names, n)); e.codes.forEach(n => plus(c.codes, n)); e.languageHints.forEach(n => plus(c.hints, n));
    plus(c.language, e.languageCode); plus(c.hp, e.hp); plus(c.year, e.year); plus(c.energy, e.energy || null);
  }
  support(n) { let s = 0; for (const [k, v] of this.#count.numbers) if (k.split("/")[0] === n) s += v; return s; }
  get merged() {
    const c = this.#count, top = (m, limit) => [...m].sort((a, b) => b[1] - a[1] || (`${a[0]}` < `${b[0]}` ? -1 : 1)).slice(0, limit).map(x => x[0]);
    const mostCodes = Math.max(0, ...c.codes.values()), mostHints = Math.max(0, ...c.hints.values());
    return {
      numbers: top(c.numbers, 3).map(k => { const [n, t] = k.split("/"); return { number: n, total: t || null }; }), names: top(c.names, 8),
      codes: top(new Map([...c.codes].filter(x => x[1] * 2 >= mostCodes)), 4), languageCode: top(c.language, 1)[0] ?? null,
      languageHints: [...c.hints].filter(x => x[1] === mostHints).map(x => x[0]), hp: top(c.hp, 1)[0] ?? null, year: top(c.year, 1)[0] ?? null, energy: (c.energy.get(true) ?? 0) * 2 >= this.frames,
      looks: this.#looks, types: this.#types?.map(v => v / this.frames), frames: this.frames, yearSeen: Math.max(0, ...c.year.values()), copyrightSeen: this.#copyright, years: [...c.year.keys()],
    };
  }
}

/** Karte suchen → ruhig liegen lassen → lesen → Ergebnis → auf Entnahme oder nächste Karte warten. */
export class ScanEngine {
  phase = "searching";
  options = { settleTime: 0.25, removalTime: 0.18, requiredAgreement: 2, maximumAttempts: 5, fastAccept: true };
  #settledSince = 0; #reference = null; #absentSince = null; #accumulator = new Accumulator();
  #last = null; #removed = true; #reading = false; #generation = 0; #readingGeneration = 0;
  constructor(matcher, options = {}) { this.matcher = matcher; Object.assign(this.options, options); }

  /** @param card {{x,y,area,hash:[number,number]}|null} @returns true, wenn jetzt Text gelesen werden soll */
  observe(time, card) {
    if (!card) {
      this.#absentSince ??= time;
      if (time - this.#absentSince >= this.options.removalTime) {
        this.#removed = true; this.phase = "searching"; this.#reference = null; this.#accumulator = new Accumulator();
      }
      return false;
    }
    this.#absentSince = null;
    switch (this.phase) {
      case "searching": this.#settle(card, time); break;
      case "settling":
        if (this.#moved(card)) this.#settle(card, time);
        else if (time - this.#settledSince >= this.options.settleTime) { this.phase = "reading"; return this.#request(); }
        break;
      case "reading":
        if (this.#moved(card)) this.#settle(card, time); else return this.#request();
        break;
      case "empty":
        if (distance(card.hash, this.#reference.hash) >= changedBits) this.#settle(card, time);
        break;
      case "waiting": // Nächste Karte direkt auf die vorherige gelegt
        if (this.#last && distance(card.hash, this.#last.hash) >= changedBits) this.#settle(card, time);
    }
    return false;
  }

  #request() { if (this.#reading) return false; this.#reading = true; this.#readingGeneration = this.#generation; return true; }
  #settle(card, time) { this.phase = "settling"; this.#generation++; this.#reference = card; this.#settledSince = time; this.#accumulator = new Accumulator(); }
  #moved(c) {
    const r = this.#reference;
    return !r || c.moving || Math.abs(c.x - r.x) > movement || Math.abs(c.y - r.y) > movement || Math.abs(c.area - r.area) > r.area * 0.15 || distance(c.hash, r.hash) >= changedBits;
  }

  /** Hier liegt keine Karte (kein Text). Wartet, bis sich das Bild ändert, und zählt danach auch ein gleiches Exemplar neu. */
  markEmpty() {
    this.#reading = false;
    if (this.phase !== "reading" || this.#readingGeneration !== this.#generation) return false;
    this.phase = "empty"; this.#removed = true; this.#accumulator = new Accumulator();
    return true;
  }
  /** Übernimmt ein von Hand ausgelöstes Ergebnis. `false`, wenn genau diese liegende Karte schon gezählt ist. */
  adopt(identity, hash) {
    const isNew = this.#removed || this.#last?.identity !== identity;
    this.#generation++; this.#last = { identity, hash }; this.#removed = false; this.phase = "waiting"; this.#accumulator = new Accumulator();
    return isNew;
  }
  get attempts() { return this.#accumulator.frames; }

  /** Lesen fehlgeschlagen, z. B. weil der Hintergrundprozess neu startet. */
  abortReading() { this.#reading = false; }

  /** @returns {null|{type:"accepted"|"review"|"same", matches, reason?, evidence, repeats}} null heißt weiterlesen */
  finishedReading(evidence) {
    this.#reading = false;
    // Karte wurde während der Erkennung bewegt oder getauscht: Ergebnis gehört nicht mehr sicher zu ihr.
    if (this.phase !== "reading" || this.#readingGeneration !== this.#generation) return null;
    this.#accumulator.add(evidence);
    const merged = this.#accumulator.merged, result = this.matcher.recognize(merged), exhausted = this.#accumulator.frames >= this.options.maximumAttempts;
    if (result.kind === "confident") {
      const m = result.matches[0];
      // Name (fast) fehlerfrei, Nummer und Set passen, nichts Ähnliches in der Nähe: eine Aufnahme genügt.
      const clear = this.options.fastAccept && m.nameSimilarity >= 0.9 && result.margin >= 0.2;
      if (clear || result.settled || this.#accumulator.support(number(m.card.local)) >= this.options.requiredAgreement) return this.#conclude("accepted", merged, result);
      if (exhausted) return this.#conclude("review", merged, { ...result, reason: "Nummer nur einmal lesbar" });
      return null;
    }
    return exhausted ? this.#conclude("review", merged, result) : null;
  }

  /** Schließt die Karte ab. „same“, wenn sie identisch ist und seit dem letzten Ergebnis nie entfernt wurde (z. B. nur Lichtreflex). */
  #conclude(type, evidence, { matches, reason }) {
    const identity = matches[0]?.card.id ?? "?", repeats = this.#last?.identity === identity, isNew = this.#removed || !repeats;
    this.#last = { identity, hash: this.#reference.hash };
    this.#removed = false; this.phase = "waiting";
    const attempts = this.#accumulator.frames;
    this.#accumulator = new Accumulator();
    return { type: isNew ? type : "same", matches, reason, evidence, repeats, attempts };
  }
}
