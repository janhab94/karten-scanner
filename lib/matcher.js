// Ordnet gelesene Merkmale offline einer Katalogkarte zu. Übertragen aus der iPhone-App (CardMatcher).
import { key, number, similarity } from "./text.js";

const minimumName = 0.72, minimumMargin = 0.12;

/** Bitmaske vorkommender Zeichen, verteilt auf zwei 32-Bit-Zahlen. */
function mask(s) { let a = 0, b = 0; for (const c of s) { const v = c.codePointAt(0) % 64; if (v < 32) a |= 1 << v; else b |= 1 << (v - 32); } return [a, b]; }
function bits(v) { v -= (v >>> 1) & 0x55555555; v = (v & 0x33333333) + ((v >>> 2) & 0x33333333); return Math.imul((v + (v >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24; }
const missing = (m, n) => bits(m[0] & ~n[0]) + bits(m[1] & ~n[1]);

export function nameSimilarity(read, name) {
  const direct = similarity(read, name);
  return direct < 0.95 && name.length >= 4 && read.includes(name) ? Math.max(direct, 0.9) : direct;
}

export class Matcher {
  constructor({ sets, cards }) {
    this.sets = sets.map(([id, name, region, serie, official, abbreviation, year]) => ({ id, name, region, serie, official, abbreviation: abbreviation?.toUpperCase(), year }));
    this.byNumber = new Map(); this.byName = new Map(); this.byID = new Map();
    const push = (map, k, v) => { const l = map.get(k); if (l) l.push(v); else map.set(k, [v]); };
    this.cards = cards.map(([s, local, hp, names, energy]) => {
      const set = this.sets[s], card = { id: `${set.id}-${local}`, set, local, hp, number: number(local), names: {}, keys: [], energy: !!energy };
      for (const [name, languages] of Object.entries(names)) {
        const k = key(name), list = languages.split(",");
        for (const l of list) card.names[l] = name;
        card.keys.push({ key: k, languages: list });
      }
      card.name = card.names.de ?? card.names.en ?? Object.values(card.names)[0];
      push(this.byNumber, card.number, card);
      for (const k of new Set(card.keys.map(n => n.key))) push(this.byName, k, card);
      this.byID.set(card.id, card);
      return card;
    });
    this.nameIndex = [...this.byName.keys()].map(k => ({ key: k, length: [...k].length, mask: mask(k) }));
    this.codes = new Set(this.sets.map(s => s.abbreviation).filter(Boolean));
  }

  /** @returns {{kind:"confident"|"ambiguous"|"none", matches:object[], reason?:string}} */
  recognize(e) {
    if (!e.numbers.length && !e.names.length && !e.energy) return { kind: "none", matches: [], reason: "Kein lesbarer Text" };
    const names = e.names.map(key).filter(Boolean);
    const codes = new Set(e.codes.map(c => c.toUpperCase()).filter(c => this.codes.has(c)));
    const pool = new Set();
    for (const n of e.numbers) for (const c of this.byNumber.get(n.number) ?? []) pool.add(c);
    const numbered = pool.size > 0;
    for (const n of names) for (const c of this.byName.get(n) ?? []) pool.add(c);
    let matches = [...pool].map(c => this.score(c, e, names, codes));
    // Kein brauchbarer Treffer: Namen unscharf über den gesamten Katalog suchen.
    if (names.length && !matches.some(m => m.nameSimilarity >= minimumName)) {
      const extra = new Set();
      for (const [k] of this.fuzzyNames(names).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, 12))
        for (const c of this.byName.get(k)) if (!pool.has(c)) extra.add(c);
      for (const c of extra) matches.push(this.score(c, e, names, codes));
    }
    matches = matches.filter(m => m.score > 0.2).sort((a, b) => b.score - a.score || (a.card.id < b.card.id ? -1 : 1)).slice(0, 8);
    const best = matches[0];
    if (!best) return { kind: "none", matches, reason: numbered ? "Nummer bekannt, aber kein passender Name" : "Keine passende Karte im Katalog" };
    const margin = matches.length > 1 ? best.score - matches[1].score : 1;
    const reason = !best.numberMatches ? "Kartennummer nicht lesbar" : !best.setConfirmed ? "Set nicht eindeutig"
      : best.nameSimilarity < minimumName ? "Name weicht ab" : margin < minimumMargin ? "Mehrere sehr ähnliche Karten" : null;
    return reason ? { kind: "ambiguous", matches, reason } : { kind: "confident", matches, margin };
  }

  /** Freie Suche nach Name und/oder Nummer für die Handauswahl. */
  search(text, limit = 40) {
    const words = text.trim().split(/\s+/), numbers = words.filter(w => /[0-9]/.test(w)).map(w => number(w.split("/")[0]));
    const name = key(words.filter(w => !/[0-9]/.test(w)).join(""));
    if (!name && !numbers.length) return [];
    const pool = numbers.length ? this.byNumber.get(numbers[0]) ?? [] : this.cards;
    const hits = pool.filter(c => !name || c.keys.some(k => k.key.includes(name)));
    const rank = c => (c.set.region === "asia" ? 2 : 0) + (c.keys.some(k => k.key === name) ? 0 : 1);
    return hits.sort((a, b) => rank(a) - rank(b) || (b.set.year ?? 0) - (a.set.year ?? 0)).slice(0, limit);
  }

  /** Namen mit mindestens 60 % Ähnlichkeit. Länge und fehlende Zeichen schließen die meisten ohne Rechnung aus. */
  fuzzyNames(names) {
    const read = names.map(n => ({ name: n, length: [...n].length, mask: mask(n) })), result = [];
    for (const entry of this.nameIndex) {
      let best = 0;
      for (const r of read) {
        const allowed = Math.max(r.length, entry.length) * 0.4, extra = missing(entry.mask, r.mask);
        const mayContain = entry.length >= 4 && r.length > entry.length && extra === 0;
        if (mayContain || (Math.abs(r.length - entry.length) <= allowed && Math.max(missing(r.mask, entry.mask), extra) <= allowed))
          best = Math.max(best, nameSimilarity(r.name, entry.key));
      }
      if (best >= 0.6) result.push([entry.key, best]);
    }
    return result;
  }

  score(card, e, names, codes) {
    const set = card.set;
    let score = 0, numberMatches = false, setConfirmed = false;
    const position = e.numbers.findIndex(n => n.number === card.number);
    if (position >= 0) {
      const total = e.numbers[position].total;
      numberMatches = true;
      score += position === 0 ? 0.35 : 0.28;
      const prefix = card.number.match(/^[A-Z]*/)[0];
      if (total != null) {
        // „TG01/TG30“: eigene Zählung innerhalb des Sets, deshalb zählt das gemeinsame Präfix.
        setConfirmed = prefix ? total.startsWith(prefix) : +total === set.official && set.official > 0;
        score += setConfirmed ? 0.2 : -0.15;
      } else if (prefix) { score += 0.2; setConfirmed = true; } // Promos wie SWSH156
    }
    if (codes.size && set.abbreviation) {
      setConfirmed = codes.has(set.abbreviation);
      score += setConfirmed ? 0.15 : -0.2;
    }
    let best = 0, languages = [];
    for (const k of card.keys) {
      const s = Math.max(0, ...names.map(n => nameSimilarity(n, k.key)));
      if (s > best + 0.0001) { best = s; languages = [...k.languages]; } else if (s > 0 && Math.abs(s - best) <= 0.0001) languages.push(...k.languages);
    }
    // Unter 0,9, damit bei Energien immer zwei Aufnahmen übereinstimmen müssen: Der Name kann die Nummer hier nicht bestätigen.
    if (e.energy && card.energy && numberMatches && setConfirmed && best < 0.85) { best = 0.85; languages = Object.keys(card.names); }
    score += 0.3 * best;
    if (e.hp && card.hp) score += e.hp === card.hp ? 0.05 : -0.05;
    if (e.year && set.year && Math.abs(e.year - set.year) > 2) score -= 0.05;
    return { card, score: Math.max(0, Math.min(1, score)), numberMatches, setConfirmed, nameSimilarity: best, language: language(e, languages, card) };
  }
}

/** Aufgedruckter Code, sonst eindeutiger Name, sonst Textmerkmale. Andernfalls null statt einer Vermutung. */
function language(e, bestNames, card) {
  if (e.languageCode && card.names[e.languageCode]) return e.languageCode;
  if (bestNames.length === 1) return bestNames[0];
  const hinted = bestNames.filter(l => e.languageHints.includes(l));
  return hinted.length === 1 ? hinted[0] : null;
}
