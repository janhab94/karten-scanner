// Ablauf des Massenscans, ohne Kamera und Oberfläche. Übertragen aus der iPhone-App (MassScanEngine).
import { number } from "./text.js";

const changedBits = 14, movement = 0.02, SLIDE = 0.68, PEAK = 0.62, BACK = 0.35;
export function distance(a, b) { let n = 0; for (let i = 0; i < 2; i++) for (let v = a[i] ^ b[i]; v; v &= v - 1) n++; return n; }

/** Unterschied zweier Bilder, unabhängig von Helligkeit und Kontrast: Handzittern bleibt meist unter 0,4, andere Karten liegen meist über 0,5. */
export function apart(a, b) { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; }
const changed = (card, reference) => card.cells && reference.cells ? apart(card.cells, reference.cells) > 0.42 : distance(card.hash, reference.hash) >= changedBits;
/** Vergleichsbild wandert langsam mit, damit eine zitternde Hand nicht als Kartenwechsel gilt. */
const follow = (card, reference) => { if (card.cells && reference.cells) reference.cells = reference.cells.map((v, i) => v + 0.06 * (card.cells[i] - v)); };

export class Accumulator {
  frames = 0; #copyright = 0; #others = 0; #looks = null; #types = null; #mark = null; #words = null; #signs = null; #signed = 0; #said = new Set(); #proof = new Map(); #jubilee = { looked: 0, seen: 0, without: 0, 25: 0, 30: 0 };
  #count = { numbers: new Map(), names: new Map(), codes: new Map(), language: new Map(), hints: new Map(), hp: new Map(), year: new Map(), energy: new Map(), modern: new Map(), rough: new Map() };
  add(e) {
    this.frames++;
    if (e.copyright) this.#copyright++;
    if (!e.energy && (e.hp || e.names.length)) this.#others++;
    if (e.looks) { if (!this.#looks) this.#looks = e.looks.slice(); else e.looks.forEach((v, i) => { if (v > this.#looks[i]) this.#looks[i] = v; }); }
    if (e.words) { this.#words ??= new Set(); for (const w of e.words) this.#words.add(w); }
    for (const w of e.said ?? []) this.#said.add(w);
    // Mit Zeichen mindestens 0,79, ohne höchstens 0,65 (gemessen an 750 Bildern). Fehlt es, zählt das nur bei sicherer Lage der Karte.
    if (e.jubilee) this.#jubilee.looked++;
    if (e.jubilee?.score >= 0.75) { this.#jubilee.seen++; if (e.jubilee.kind) this.#jubilee[e.jubilee.kind]++; } else if (e.jubilee?.sure && e.jubilee.score < 0.65) this.#jubilee.without++;
    if (e.signs) { this.#signs ??= new Float32Array(e.signs.length); e.signs.forEach((v, i) => { this.#signs[i] += v; }); this.#signed++; }
    e.proof?.texts.forEach((t, i) => { const v = Math.max(-20, e.proof.scores[i]), p = this.#proof.get(t) ?? { sum: 0, best: -99, seen: 0 }; this.#proof.set(t, { sum: p.sum + v, best: Math.max(p.best, v), seen: p.seen + 1 }); });
    if (e.mark) { let l = 0; for (const v of e.mark) l += v * v; l = Math.sqrt(l) || 1; this.#mark ??= new Float32Array(e.mark.length); e.mark.forEach((v, i) => { this.#mark[i] += v / l; }); }
    if (e.types) { this.#types ??= new Float32Array(e.types.length); e.types.forEach((v, i) => { this.#types[i] += v; }); }
    const plus = (m, k) => { if (k != null) m.set(k, (m.get(k) ?? 0) + 1); }, c = this.#count;
    e.numbers.forEach(n => plus(c.numbers, `${n.number}/${n.total ?? ""}`));
    e.names.forEach(n => plus(c.names, n)); e.codes.forEach(n => plus(c.codes, n)); e.languageHints.forEach(n => plus(c.hints, n));
    plus(c.language, e.languageCode); plus(c.hp, e.hp); plus(c.year, e.year); plus(c.energy, e.energy || null); plus(c.modern, e.modern || null); e.rough?.forEach(n => plus(c.rough, n));
  }
  support(n) { let s = 0; for (const [k, v] of this.#count.numbers) if (k.split("/")[0] === n) s += v; return s; }
  get bottomSeen() { return this.#copyright > 0; }
  get merged() {
    const c = this.#count, top = (m, limit) => [...m].sort((a, b) => b[1] - a[1] || (`${a[0]}` < `${b[0]}` ? -1 : 1)).slice(0, limit).map(x => x[0]);
    const mostCodes = Math.max(0, ...c.codes.values()), mostHints = Math.max(0, ...c.hints.values());
    return {
      numbers: top(c.numbers, 3).map(k => { const [n, t] = k.split("/"); return { number: n, total: t || null, seen: c.numbers.get(k) }; }), names: top(c.names, 8),
      codes: top(new Map([...c.codes].filter(x => x[1] * 2 >= mostCodes)), 4), languageCode: top(c.language, 1)[0] ?? null,
      languageHints: [...c.hints].filter(x => x[1] === mostHints).map(x => x[0]), hp: top(c.hp, 1)[0] ?? null, year: top(c.year, 1)[0] ?? null, energy: (c.energy.get(true) ?? 0) > this.#others || c.modern.has(true) && [...c.codes.keys()].some(k => /^(SVE|MEE)$/.test(k)) && [...c.numbers.keys()].every(k => k.endsWith("/")), // misslungene Aufnahmen ohne Namen zählen nicht dagegen
      modern: c.modern.has(true), rough: [...c.rough].map(([text, seen]) => ({ text, seen })), looks: this.#looks, types: this.#types?.map(v => v / this.frames), mark: this.#mark, words: this.#words, said: this.#said, signs: this.#signs?.map(v => v / this.#signed), signed: this.#signed, proof: this.#proof, jubilee: this.#jubilee, frames: this.frames, yearSeen: Math.max(0, ...c.year.values()), copyrightSeen: this.#copyright, years: [...c.year.keys()],
    };
  }
}

/** Karte suchen → ruhig liegen lassen → lesen → Ergebnis → auf Entnahme oder nächste Karte warten. */
export class ScanEngine {
  phase = "searching";
  /** Bisher Gelesenes der liegenden Karte. */
  get evidence() { return this.#accumulator.frames ? this.#accumulator.merged : null; }
  /** stand: Karten rutschen im Kartenständer übereinander, keine Hand kommt ins Bild. */
  options = { stand: false, settleTime: 0.25, removalTime: 0.18, requiredAgreement: 2, maximumAttempts: 5, fastAccept: true };
  #settledSince = 0; #reference = null; #absentSince = null; #accumulator = new Accumulator();
  #peak = 0; #fresh = false; #last = null; #removed = true; #reading = false; #generation = 0; #cut = null; #cuts = []; #held = false; #readingGeneration = 0; #emptySince = 0; #slid = 0; #empties = 0; #time = 0; #extra = 0; #pausedUntil = 0; #stirred = 0; #verify = false;
  constructor(matcher, options = {}) { this.matcher = matcher; Object.assign(this.options, options); }

  /** Kurzer Blick während einer Bewegung: Wie sehr unterscheidet sich das Bild gerade von der letzten Karte? Läuft auch zwischen den Durchgängen, denn eine Karte rutscht in etwa 0,3 Sekunden durch. */
  glance(cells) {
    if (!this.options.stand || !cells || !this.#last?.cells || this.#time < this.#pausedUntil) return;
    const d = apart(cells, this.#last.cells); if (d > SLIDE) this.#slid++; this.#peak = Math.max(this.#peak, d);
    if (this.#cut?.cells) this.#cut.peak = Math.max(this.#cut.peak, apart(cells, this.#cut.cells));
  }
  /** @param card {{x,y,area,hash:[number,number]}|null} @returns true, wenn jetzt Text gelesen werden soll */
  observe(time, card) {
    this.#time = time; if (time < this.#pausedUntil) return false;
    if (!card) {
      this.#absentSince ??= time;
      if (time - this.#absentSince >= this.options.removalTime) {
        this.#removed = true; this.phase = "searching"; this.#reference = null; this.#accumulator = new Accumulator();
      }
      return false;
    }
    this.#absentSince = null;
    // Schiebt sich eine Karte über die letzte, sieht das Bild kurz ganz anders aus. Das unterscheidet ein zweites gleiches Exemplar von der liegen gebliebenen Karte.
    if (card.moving) this.glance(card.cells);
    switch (this.phase) {
      case "searching": this.#settle(card, time); break;
      case "settling":
        if (card.moving || this.#moved(card)) this.#settle(card, time);
        // Stellt das iPhone gerade noch scharf, lohnt sich kurzes Warten.
        else if (time - this.#settledSince >= this.options.settleTime + (card.focusing ? 0.8 : 0)) { this.phase = "reading"; this.#fresh = this.#removed || this.#slid > 0 || this.#passed(); return this.#request(); } // hier festgehalten, damit die Bewegung, die sie später wegschiebt, nicht mitzählt
        break;
      case "reading":
        if (this.#moved(card)) { if (this.options.stand) { if (this.#cut?.all.frames) this.#cuts = [...this.#cuts, this.#ended(this.#cut)].slice(-4); this.#cut = { cells: this.#reference.cells, peak: 0, fresh: this.#fresh, all: this.#accumulator, open: this.#reading, tag: this.#cut?.tag ?? null, generation: this.#generation }; } this.#settle(card, time); } else { follow(card, this.#reference); return this.#request(); }
        break;
      case "empty":
        // Auch ohne große Änderung bald noch einmal nachsehen: Vielleicht wurde die Karte nur zurechtgerückt.
        if (changed(card, this.#reference)) { this.#empties = 0; this.#settle(card, time); }
        else if (time - this.#emptySince >= Math.min(5, 1.2 * 2 ** (this.#empties - 1))) this.#settle(card, time);
        break;
      case "waiting": // Nächste Karte direkt auf die vorherige gelegt
        if (this.#last && changed(card, this.#last)) { this.#verify = false; this.blind = 0; this.#settle(card, time); break; }
        if (this.#last) follow(card, this.#last);
        // Ist der Ausschnitt schlecht eingestellt, ändert ein Kartenwechsel das Bild nur wenig. Hat sich etwas bewegt, wird deshalb einmal nachgelesen.
        if (this.options.stand && card.moving) this.#stirred = time;
        else if (this.#stirred && time - this.#stirred >= this.options.settleTime) { this.#verify = true; this.#settle(card, time); }
    }
    return false;
  }

  /** Kleinerer Ausschlag, etwa bei dunklen Karten oder weitem Ausschnitt: Zählt nur, wenn das Bild danach wieder aussieht wie vorher. So rutscht eine gleiche Karte nach; eine verrutschte bliebe verändert. */
  #passed(now = this.#reference?.cells) { return this.#peak > PEAK && !!now && !!this.#last?.cells && this.#peak - apart(now, this.#last.cells) > BACK; }
  #request() { if (this.#reading) return false; this.#reading = true; this.#readingGeneration = this.#generation; return true; }
  #settle(card, time) { this.phase = "settling"; this.#generation++; this.#reference = card; this.#settledSince = time; this.#accumulator = new Accumulator(); this.#extra = 0; }
  #moved(c) {
    const r = this.#reference;
    return !r || Math.abs(c.x - r.x) > movement || Math.abs(c.y - r.y) > movement || Math.abs(c.area - r.area) > r.area * 0.15 || changed(c, r);
  }

  /** Hier liegt keine Karte (kein Text). Wartet, bis sich das Bild ändert, und zählt danach auch ein gleiches Exemplar neu. */
  markEmpty() {
    this.#reading = false;
    if (this.phase !== "reading" || this.#readingGeneration !== this.#generation) return false;
    this.phase = "empty"; this.#emptySince = this.#time; this.#empties++;
    // Nur wenn es wirklich anders aussieht als die letzte Karte; sonst war sie bloß kurz unlesbar und würde doppelt gezählt.
    if (!this.#last?.cells || !this.#reference.cells || apart(this.#reference.cells, this.#last.cells) > 0.55) this.#removed = true; this.#accumulator = new Accumulator();
    return true;
  }
  /** Übernimmt ein von Hand ausgelöstes Ergebnis. `false`, wenn genau diese liegende Karte schon gezählt ist. */
  adopt(identity, hash, cells) {
    const isNew = this.#removed || this.#last?.identity !== identity || this.#slid > 0; this.#slid = this.#peak = 0;
    this.#generation++; this.#last = { identity, hash, cells }; this.#removed = false; this.phase = "waiting"; this.#accumulator = new Accumulator();
    return isNew;
  }
  /** Ausschnitt oder Größe wurden verstellt: Die Karte sieht dadurch anders aus, ist aber noch dieselbe. */
  hold() { this.blind = 0; if (this.#last && !this.#removed) this.#held = true; this.#slid = this.#peak = 0; }
  /** Der Ausschnitt stellt sich nach, während eine Karte gerade zur Ruhe gekommen ist: `before` und `after` sind ihr Aussehen vorher und nachher. Was bis dahin zu sehen war, bleibt gültig. */
  reframe(before, after) { if (this.#passed(before)) this.#slid++; this.#peak = this.blind = 0; if (this.#last) this.#last.cells = after; }
  /** Die Kamera wurde neu gestartet und liefert erst einmal schwarze Bilder: Bis dahin zählt eine liegende Karte nicht als entfernt. */
  pause(until) { this.#pausedUntil = until; this.#absentSince = null; }
  /** Karten, die weitergeschoben wurden, bevor sie fertig gelesen waren, auch mehrere hintereinander. Abholen, bis keine mehr kommt, nachdem die nächste gezählt ist. */
  takeMissed() { return this.#missed.shift() ?? null; }
  /** So oft hintereinander fiel ein Kartenwechsel erst beim Nachlesen auf. Ab zwei ist der Ausschnitt wohl schlecht eingestellt. */
  blind = 0;
  #missed = [];
  /** Kam nach der weitergeschobenen Karte eine gleiche? Dann war das Bild zwischendurch ganz anders und sieht jetzt wieder so aus wie bei ihr. */
  #ended(cut) { const now = this.#reference?.cells; if (cut) cut.twin = !!cut.cells && !!now && cut.peak > SLIDE && cut.peak - apart(now, cut.cells) > BACK; return cut; }
  #rescue(next, before) {
    const cuts = [...this.#cuts, this.#ended(this.#cut)], known = [next, before]; this.#cut = null; this.#cuts = []; this.#missed = [];
    for (const cut of cuts) if (cut?.all.frames) this.#rescueOne(cut, known);
  }
  #rescueOne(cut, known) {
    const evidence = cut.all.merged, result = this.matcher.recognize(evidence), best = result.matches[0];
    // Dieselbe Karte, nur verrutscht, oder noch die davor? Dann fehlt nichts.
    // Gleich wie die davor: zählt, wenn sie nachgerutscht ist. Gleich wie die danach: wenn die danach nachgerutscht ist.
    const twin = m => m.card.id === best.card.id && (m === known[0] ? cut.twin : m === known[1] ? cut.fresh : m.twin);
    if (!best || best.nameSimilarity < 0.9 || known.some(m => m && !twin(m) && (m.card.id === best.card.id || m.card.name === best.card.name || m.card.keys.some(k => best.card.keys.some(b => b.key === k.key))))) return;
    const unread = best.card.id === known[1]?.card.id && !evidence.energy && !cut.all.support(number(best.card.local)); // vielleicht nur die davor, halb verdeckt
    const sure = !unread && result.kind === "confident" && (best.nameSimilarity >= 0.9 && result.margin >= 0.2 || result.settled);
    const repeats = known.some(m => m?.card.id === best.card.id); // gleich wie eine daneben: Doppel-Ton
    known.push({ ...best, twin: cut.twin }); this.#missed.push({ outcome: { type: sure ? "accepted" : "review", matches: result.matches, reason: sure ? undefined : result.ask ? result.reason : "Zu schnell durchgeschoben", evidence, repeats, attempts: cut.all.frames }, tag: cut.tag });
  }
  /** Das Licht wurde für diese Karte eingeschaltet, sie bekommt dafür weitere Aufnahmen. */
  more(n) { this.#extra = n; }
  get attempts() { return this.#accumulator.frames; }
  /** Gelesen wird noch die vorige Karte, obwohl die nächste schon ruhig liegt. */
  get overtaken() { return this.phase === "reading" && this.#reading && this.#readingGeneration !== this.#generation; }
  /** Die kleine Zeile ganz unten war lesbar, die Karte liegt also vollständig im gelesenen Bereich. */
  get bottomSeen() { return this.#accumulator.bottomSeen; }

  /** Eine frühere Aufnahme zeigte Name und Nummer oder KP oder eine Basis-Energie (die hat bis 2022 keine Nummer). Dann ist das Fach nicht leer, nur weil eine Aufnahme unlesbar war. */
  get sawCard() { const e = this.#accumulator.merged; return e.energy || e.names.length > 0 && (e.numbers.length > 0 || !!e.hp); }

  /** Lesen fehlgeschlagen, z. B. weil der Hintergrundprozess neu startet. */
  abortReading() { this.#reading = false; }

  /** @returns {null|{type:"accepted"|"review"|"same", matches, reason?, evidence, repeats}} null heißt weiterlesen */
  finishedReading(evidence, tag = null) {
    this.#reading = false;
    if (this.#cut?.open && this.#readingGeneration === this.#cut.generation && this.#readingGeneration !== this.#generation) { this.#cut.all.add(evidence); this.#cut.open = false; this.#cut.tag = tag; }
    // Karte wurde während der Erkennung bewegt oder getauscht: Ergebnis gehört nicht mehr sicher zu ihr.
    if (this.phase !== "reading" || this.#readingGeneration !== this.#generation) return null;
    this.#accumulator.add(evidence);
    const merged = this.#accumulator.merged, result = this.matcher.recognize(merged), exhausted = this.#accumulator.frames >= this.options.maximumAttempts + this.#extra;
    if (result.kind === "confident") {
      const m = result.matches[0];
      // Bleibt die nächste Karte auf halber Höhe hängen, schaut oben noch der Name der letzten hervor. Ein zweites Exemplar zählt deshalb nur mit gelesener Nummer von selbst.
      if (!this.#removed && !merged.energy && this.#last?.identity === m.card.id && (this.#slid > 0 || this.#passed()) && !this.#accumulator.support(number(m.card.local)))
        return exhausted ? this.#conclude("review", merged, { ...result, reason: "Zweites Exemplar? Nummer nicht lesbar" }) : null;
      // Eine wertvolle Karte zählt nach einem Blick nur, wenn Name, Nummer und Bild jedes für sich sie nennen. Sonst sieht die App noch einmal hin.
      // Immer zweimal hinzusehen kostete beim Stapeln ganze Karten. Rutscht sie vorher weg, gilt, was bis dahin gelesen ist.
      if (this.matcher.valuable?.has(m.card.id) && this.#accumulator.frames < 2 && !exhausted && !this.matcher.threefold(merged, m)) return null;
      // Name (fast) fehlerfrei, Nummer und Set passen, nichts Ähnliches in der Nähe: eine Aufnahme genügt.
      const clear = this.options.fastAccept && m.nameSimilarity >= 0.9 && result.margin >= 0.2;
      if (clear || result.settled || this.#accumulator.support(number(m.card.local)) >= this.options.requiredAgreement) return this.#conclude("accepted", merged, result);
      if (exhausted) return this.#conclude("review", merged, { ...result, reason: "Nummer nur einmal lesbar" });
      return null;
    }
    return exhausted || result.ask && this.#accumulator.frames >= 2 ? this.#conclude("review", merged, result) : null;
  }

  /** Schließt die Karte ab. „same“, wenn sie identisch ist und seit dem letzten Ergebnis nie entfernt wurde (z. B. nur Lichtreflex). */
  #conclude(type, evidence, { matches, reason }) {
    const identity = matches[0]?.card.id ?? "?", repeats = this.#last?.identity === identity, isNew = !(this.#held && repeats) && (this.#removed || !repeats || this.#slid > 0 || this.#passed());
    // Beim Nachlesen unsicher, und die schon gezählte Karte ist unter den Vorschlägen: Dann liegt sie wohl noch da.
    if (this.#verify && !this.#removed && !this.#slid && type === "review" && matches.some(m => m.card.id === this.#last?.identity)) { matches = [this.#last.match]; return this.#conclude("same", evidence, { matches, reason }); }
    this.#rescue(matches[0], this.#last?.match); if (this.#verify && !repeats) this.blind++; this.#held = this.#verify = false; this.#stirred = 0;
    this.#last = { identity, match: matches[0], hash: this.#reference.hash, cells: this.#reference.cells }; this.#slid = this.#peak = 0;
    this.#removed = false; this.phase = "waiting"; this.#empties = 0; this.#extra = 0;
    const attempts = this.#accumulator.frames;
    this.#accumulator = new Accumulator();
    return { type: isNew ? type : "same", matches, reason, evidence, repeats, attempts };
  }
}
