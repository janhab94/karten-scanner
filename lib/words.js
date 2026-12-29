// Attacken, Fähigkeiten und Kartentext als Merkmal: Welche gelesenen Wörter stehen auf welcher Karte? Daten aus data/words.bin (tools/build-words.mjs).

/** Wörter ab vier Buchstaben ohne Akzente; bei japanischer Schrift je zwei benachbarte Zeichen. */
export function wordsOf(text) {
  const found = new Set();
  for (const w of text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().match(/[a-z]{4,}/g) ?? []) found.add(w);
  for (const run of text.normalize("NFC").match(/[\u3041-\u30fa\u30fc\u4e00-\u9fff]+/g) ?? []) for (let i = 0; i + 1 < run.length; i++) found.add(run.slice(i, i + 2));
  return found;
}

export class Words {
  /** @param cards Karten in der Reihenfolge des Katalogs */
  constructor(buffer, cards) {
    this.place = new Map(cards.map((c, i) => [c, i])); this.has = new Uint8Array(cards.length);
    const size = new DataView(buffer).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, size))); let at = 4 + size;
    this.languages = head.map(({ l: name, cards, words, bytes }) => {
      const data = new Uint8Array(buffer, at, bytes), index = new Map(); at += bytes; let p = 0;
      const next = () => { let v = 0, s = 0, b; do { b = data[p++]; v |= (b & 127) << s; s += 7; } while (b > 127); return v; };
      for (const w of words.split(" ")) { const start = p, n = next(); index.set(w, [start, n]); for (let i = 0; i < n; i++) while (data[p++] > 127); }
      return { name, cards, data, index };
    });
    this.languages.forEach((l, i) => { for (const hit of l.index.values()) for (const c of this.#cards(l, hit)) this.has[c] |= 1 << i; });
  }
  /** Karten (Platz im Katalog) mit diesem Wort */
  #cards(l, [start]) { const { data } = l; let p = start; const next = () => { let v = 0, s = 0, b; do { b = data[p++]; v |= (b & 127) << s; s += 7; } while (b > 127); return v; }; const n = next(), out = new Uint32Array(n); for (let i = 0, v = 0; i < n; i++) out[i] = v += next(); return out; }
  /** Wie gut passt der gelesene Text zu jeder Karte? Seltene Wörter zählen mehr. @returns null ohne brauchbaren Text, sonst { total, score, share(Karte) } mit share zwischen 0 und 1 */
  weigh(words) {
    const best = new Map(); let total = 0; const value = new Map();
    // Ein Wort ist so viel wert wie in der Sprache, in der es am häufigsten ist. Sonst gewänne ein englisches Wort auf einer einzelnen deutschen Karte.
    for (const w of words) { let v = Infinity; for (const l of this.languages) { const hit = l.index.get(w); if (hit) v = Math.min(v, Math.log(l.cards / hit[1])); } if (v >= 0.5 && v < Infinity) { value.set(w, v); total += v; } }
    if (total < 4) return null;
    for (const l of this.languages) {
      const score = new Map();
      for (const [w, v] of value) { const hit = l.index.get(w); if (hit) for (const c of this.#cards(l, hit)) score.set(c, (score.get(c) ?? 0) + v); }
      for (const [c, v] of score) if (v > (best.get(c) ?? 0)) best.set(c, v);
    }
    const top = Math.max(0, ...best.values());
    // Fehlt in der Datenbank der Text in der gelesenen Sprache, obwohl es die Karte so gibt, darf sie dadurch weder gewinnen noch verlieren.
    const known = this.languages.map(l => [...value.keys()].filter(w => l.index.has(w)).length), main = known.indexOf(Math.max(...known)), { name } = this.languages[main];
    const missing = (card, c) => !this.has[c] || !(this.has[c] & 1 << main) && !!card.names?.[name];
    return { total, score: best, share: card => { const c = this.place.get(card), own = best.get(c) ?? 0; return (missing(card, c) ? Math.max(own, top * 0.7) : own) / total; } };
  }
}
