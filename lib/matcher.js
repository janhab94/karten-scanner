// Ordnet gelesene Merkmale offline einer Katalogkarte zu. Übertragen aus der iPhone-App (CardMatcher).
import { ENERGY, energyType } from "./looks.js";
import { key, number, similarity } from "./text.js";
import { judge, near, twin, witnesses } from "./fusion.js";
import { tongue, voices } from "./tongue.js";

const minimumName = 0.72, minimumMargin = 0.12;
/** Nachdrucke alter Karten mit denselben Bildern, die es nur auf Englisch gab: Base Set 2 und Legendary Collection. */
const englishOnly = new Set(["base4", "lc", "clv", "clc", "clb"]);

/** Bitmaske vorkommender Zeichen, verteilt auf zwei 32-Bit-Zahlen. */
function mask(s) { let a = 0, b = 0; for (const c of s) { const v = c.codePointAt(0) % 64; if (v < 32) a |= 1 << v; else b |= 1 << (v - 32); } return [a, b]; }
function bits(v) { v -= (v >>> 1) & 0x55555555; v = (v & 0x33333333) + ((v >>> 2) & 0x33333333); return Math.imul((v + (v >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24; }
const missing = (m, n) => bits(m[0] & ~n[0]) + bits(m[1] & ~n[1]);

export function nameSimilarity(read, name) {
  const direct = similarity(read, name);
  return direct < 0.95 && name.length >= 4 && read.includes(name) ? Math.max(direct, 0.9) : direct;
}

/** Alte Karten, die in Base Set 2 und Legendary Collection mit demselben Motiv nachgedruckt wurden. */
const originals = c => ["base1", "base2", "base3", "base5", "base4", "lc"].includes(c.set.id);

const SIDEWAYS = /(?: BREAK| LEGEND|V-UNION)$/;
const JUBILEE = ["cel25cc", "30th-c"];
/** Die Originale der Jubiläums-Nachdrucke, in der Reihenfolge der Nachdrucke. Diese tragen Name, KP und Nummer des Originals, oft auch nur dessen Jahr. */
const HIDDEN = new Set(["30th-c-009", "30th-c-019", "30th-c-020"]);
const REPRINTS = new Map();
"base1-2 base1-4 base1-15 base1-73 base5-8 base5-15 gym2-15 basep-24 neo1-20 neo3-66 ex4-9 ex7-86 ex12-88 ex15-93 pop5-17 dp4-15 pl2-109 pl3-145 hgss1-107 bw1-113 bw1-114 bw4-54 xy1-97 xy6-76 sm2-60".split(" ").forEach((id, i) => REPRINTS.set(id, [`cel25cc-CC${String(i + 1).padStart(3, "0")}`]));
"base1-4 ex1-5 ex11-11 bw10-11 gym1-18 ex7-19 neo1-25 sm9-33 xy9-41 dp6-43 pl1-47 swsh4-50 sm4-57 base1-58 gym2-69 bw6-85 sm1-89 hgss4-94 hgss4-99 hgss4-100 bw3-101 dp4-106 xy5-106 neo4-106 ex10-108 swsh8-114 swsh9-123 swsh1-138 ecard2-149 sv02-203".split(" ").forEach((id, i) => REPRINTS.set(id, [...REPRINTS.get(id) ?? [], `30th-c-${String(i + 1).padStart(3, "0")}`]));

export class Matcher {
  /** @type {import("./looks.js").Looks|null} Katalogbilder; ohne sie zählt nur der Text */
  looks = null;
  constructor({ sets, cards }) {
    this.sets = sets.map(([id, name, region, serie, official, abbreviation, year]) => ({ id, name: region === "asia" ? `${id.replace(/^ja-/, "")} (Asien)` : name, region, serie, official, abbreviation: abbreviation?.toUpperCase(), year }));
    this.byNumber = new Map(); this.byName = new Map(); this.byID = new Map();
    // Manche japanischen Sets kennt die Datenbank nur mit chinesischen Namen. Andere Karten nennen beide, daraus ergibt sich der japanische.
    const bridge = new Map(), byLanguage = names => Object.entries(names).flatMap(([name, l]) => l.split(",").map(x => [x, name]));
    for (const [, , , names] of cards) {
      const all = byLanguage(names), ja = all.find(n => n[0] === "ja")?.[1];
      if (ja) for (const [l, name] of all) if (l === "zh-tw") bridge.set(name, bridge.has(name) && bridge.get(name) !== ja ? null : ja);
    }
    const japanese = (set, names) => {
      if (set.region !== "asia" || /^(SC|CS)/i.test(set.id)) return names; // rein chinesische Sets
      const all = byLanguage(names), ja = !all.some(n => n[0] === "ja") && bridge.get(all.find(n => n[0] === "zh-tw")?.[1]);
      return ja && !(ja in names) ? { ...names, [ja]: "ja" } : names;
    };
    const push = (map, k, v) => { const l = map.get(k); if (l) l.push(v); else map.set(k, [v]); };
    this.cards = cards.map(([s, local, hp, names, energy]) => {
      const set = this.sets[s], card = { id: `${set.id}-${local}`, set, local, hp, number: number(local), names: {}, keys: [], energy: !!energy };
      for (const [name, languages] of Object.entries(japanese(set, names))) {
        const k = key(name), list = languages.split(",");
        for (const l of list) card.names[l] = name;
        card.keys.push({ key: k, languages: list });
      }
      card.name = card.names.de ?? card.names.en ?? card.names.ja ?? Object.values(card.names)[0];
      push(this.byNumber, card.number, card);
      for (const k of new Set(card.keys.map(n => n.key))) push(this.byName, k, card);
      this.byID.set(card.id, card);
      return card;
    });
    // Doppelt geführte Karten: gleiche Sondernummer („AR8“), Name, KP und Serie, aber in zwei Sets mit verschiedenen Sprachen. Es zählt der Eintrag mit den meisten Sprachen.
    this.doubles = new Map(); const kinds = new Map();
    for (const c of this.cards) if (c.set.region === "intl" && /^[A-Z]/.test(c.number)) push(kinds, [c.number, c.hp, c.set.serie, c.keys[0]?.key].join("|"), c);
    for (const list of kinds.values()) for (const c of list) {
      const main = list.find(o => o !== c && Object.keys(o.names).length > Object.keys(c.names).length && !Object.keys(c.names).some(l => o.names[l]));
      if (main) this.doubles.set(c, main);
    }
    for (const [c, main] of this.doubles) main.names = { ...c.names, ...main.names };
    // Viele Basis-Energien tragen gar keine Nummer und fehlen deshalb im Katalog. Sie bekommen je Art einen eigenen Eintrag.
    const loose = { id: "energie", name: "Basis-Energie ohne Kartennummer", region: "intl", serie: "", official: 0, abbreviation: null, year: null };
    this.plainEnergies = ENERGY.map(({ id, name }) => ({ id: `energie-${id}`, set: loose, local: "ohne Nummer", hp: null, number: "", names: { de: name }, keys: [], energy: true, name }));
    for (const c of this.plainEnergies) this.byID.set(c.id, c);
    this.nameIndex = [...this.byName.keys()].map(k => ({ key: k, length: [...k].length, mask: mask(k) }));
    this.codes = new Set(this.sets.map(s => s.abbreviation).filter(Boolean));
  }

  /** Basis-Energien, deren Nummer irgendwo auf der Karte gelesen wurde. */
  numberedEnergies(texts) {
    const read = new Set(texts.flatMap(t => [...t.matchAll(/(\d{1,3})\s?\/\s?(\d{2,3})/g)].map(m => `${+m[1]}/${+m[2]}`)));
    return read.size ? this.cards.filter(c => this.isBasic(c) && c.set.region === "intl" && read.has(`${+c.number}/${c.set.official}`)) : [];
  }
  /** Basis-Energie (Pflanze, Feuer …) im Unterschied zu einer Spezial-Energie mit eigenem Namen. */
  isBasic(card) { return card.energy && (card.basic ??= energyType(Object.values(card.names)) >= 0); }

  /** Lesbar war nur das Wort „Energie“, das Bild gehört aber zu einer Spezial-Energie und das Symbol zu keiner Basis-Energie. */
  #special(e) { const top = this.looks.top(e.looks, 1)[0]; return !!top && top.score >= 0.6 && top.card.energy && !this.isBasic(top.card) && this.typeOf(e) < 0; }

  /** Entscheidet nach Text und, falls vorhanden, nach dem Aussehen der ganzen Karte.
   *  @returns {{kind:"confident"|"ambiguous"|"none", matches:object[], reason?:string, settled?:boolean}} settled: mehrere unabhängige Merkmale stimmen überein */
  recognize(e) {
    const result = this.#remember(this.#guessEnergy(this.#basicEnergy(this.#letter(this.#reprint(this.#against(this.#written(this.#proven(this.#together(this.#recognize(e), e), e), e), e), e)), e), e)), said = voices(e.said ?? []);
    this.#contradicted(result, e);
    if (result.matches.some(m => this.doubles.has(m.card))) result.matches = [...new Map(result.matches.map(m => ({ ...m, card: this.doubles.get(m.card) ?? m.card })).map(m => [m.card.id, m])).values()];
    return { ...result, matches: result.matches.map(m => ({ ...m, ...this.tongue(e, m.card, said) })) };
  }

  /** @type {() => Object<string, number>} Sprache → Zahl der sicher gelesenen Karten in der Sammlung */
  habit = () => ({});
  /** Sprache der Karte und ob sie nur angenommen ist. Ohne Gelesenes (von Hand gewählt) zählt allein die Gewohnheit. */
  tongue(e, card, said) { return tongue(e ?? { names: [], codes: [] }, card, this.habit(), nameSimilarity, said); }

  /** Steht auf der Karte klar der Text einer anderen, wird nicht gezählt, sondern gefragt. */
  #against(result, e) {
    if (result.kind !== "confident" || !this.words || !e.words?.size || e.energy) return result;
    const text = this.words.weigh(e.words), m = result.matches[0]; if (!text || text.total < 15 || text.share(m.card) >= 0.3) return result;
    // Bild und Name nennen dieselbe Karte, und keine andere sieht ihr ähnlich: Dann ist eher der hinterlegte Text ein anderer (Flegmon δ).
    if (this.looks && e.looks && e.names.some(n => Object.values(m.card.names).some(x => key(x) === key(n)))) { const [a, b] = this.looks.top(e.looks, 2); if (a?.card === m.card && a.score >= 0.9 && a.score - b.score >= 0.25) return result;
      // Ist auch die Nummer samt Gesamtzahl gelesen, sprechen drei Merkmale gegen den einen Text (Holon-Forscher).
      if (a?.card === m.card && m.numberMatches && m.setConfirmed && m.nameSimilarity >= 0.95 && a.score >= 0.75 && a.score - b.score >= 0.2) return result; }
    const others = [...text.score].filter(([, v]) => v >= text.total * 0.7).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([c]) => this.cards[c]);
    if (!others.length) return result;
    return { ...result, kind: "ambiguous", settled: false, reason: "Kartentext passt zu einer anderen Karte", matches: [m, ...others.filter(c => c !== m.card).map(card => ({ ...this.score(card, e, e.names.map(key).filter(Boolean), new Set()), looks: null })), ...result.matches.slice(1)].slice(0, 8) };
  }

  /** Nennen Name, Nummer und Bild unabhängig voneinander dieselbe Karte? */
  threefold(e, m) { const top = this.looks && e.looks ? this.looks.top(e.looks, 1)[0] : null; return !!(m.numberMatches && m.nameSimilarity >= 0.9 && top?.card === m.card && top.score >= 0.75); }

  /** Passt das Bild deutlich besser zu einer anderen Karte, und trägt die dieselbe gelesene Nummer, dann hilft kein Aufdruck mehr weiter: fragen statt zählen. */
  #contradicted(result, e) {
    const m = result.matches[0]; if (result.kind !== "confident" || !this.looks || !e.looks || e.energy) return;
    const like = c => e.looks[this.looks.row.get(c.id)] ?? 0, own = like(m.card);
    // Gleicher Name, gleiches Set, aber das Bild zeigt klar eine andere Nummer: Dann ist die Ziffer verlesen (Pikachu 045 statt 046).
    const twin = this.looks.pictured?.(m.card.id) && this.looks.top(e.looks, 3).find(t => t.card !== m.card && t.card.set === m.card.set && t.score >= 0.6 && t.score >= own + 0.15 && t.card.keys.some(k => m.card.keys.some(o => o.key === k.key)));
    if (twin) {
      // Die 30 Pikachu der 30-Jahre-Serie tragen eine zweite Nummer: 24/30 ist 046/128. Nennt sie dieselbe Karte wie das Bild, ist alles klar.
      const second = m.card.set.id === "30th" && e.numbers.some(n => +n.total === 30 && +n.number + 22 === +twin.card.number), right = { ...m, card: twin.card, looks: twin.score }, rest = result.matches.slice(1).filter(x => x.card !== twin.card);
      Object.assign(result, second ? { matches: [right, m, ...rest].slice(0, 8) } : { kind: "ambiguous", settled: false, reason: "Bild zeigt eine andere Karte aus diesem Set", matches: [m, right, ...rest].slice(0, 8) }); return;
    }
    if (e.jubilee?.seen) return;
    const other = this.looks.top(e.looks, 3).find(t => t.card !== m.card && t.score >= 0.75 && t.score >= own + 0.15 && e.numbers.some(n => n.total && number(n.number) === t.card.number && +n.total === +t.card.set.official)); if (!other || this.doubles.get(other.card) === m.card) return;
    Object.assign(result, { kind: "ambiguous", settled: false, reason: "Bild passt besser zu einer anderen Karte mit dieser Nummer", matches: [m, { ...m, card: other.card, looks: other.score }, ...result.matches.slice(1).filter(x => x.card !== other.card)].slice(0, 8) });
  }

  /** Hat der Nutzer diese Karte schon einmal berichtigt, wird beim nächsten Mal gefragt statt gezählt. */
  #remember(result) {
    const m = result.matches[0], doubts = result.kind === "confident" ? this.learned?.doubts(m.card.id) ?? [] : [];
    if (!doubts.length) return result;
    const others = doubts.map(id => this.byID.get(id)).filter(Boolean).map(card => ({ ...m, card, looks: null }));
    return { ...result, kind: "ambiguous", settled: false, ask: true, reason: "Wurde schon einmal verwechselt", matches: [m, ...others, ...result.matches.slice(1).filter(x => !doubts.includes(x.card.id))].slice(0, 8) };
  }

  /** Basis-Energie: Symbolnetz und Kartenbild nennen dieselbe Art. Dieselbe Art sieht in vielen Sets fast gleich aus, die Ausgabe tragen deshalb nur Nummer oder Set-Symbol bei.
   *  Ist beides nicht lesbar, bleibt es bei der Prüfung. */
  #basicEnergy(result, e) {
    if (result.kind === "confident" && result.settled || !this.looks || !e.looks || !(e.types?.length >= 3 * ENERGY.length) || e.hp) return result;
    const net = [...e.types].slice(2 * ENERGY.length), type = net.indexOf(Math.max(...net)), top = this.looks.top(e.looks, 1)[0], typeOf = c => energyType(Object.values(c.names)), said = this.typeOf(e);
    if (net[type] < 0.6 || said >= 0 && said !== type || !top || top.score < 0.6 || !top.card.energy || typeOf(top.card) !== type) return result;
    this.basics ??= this.cards.filter(c => this.isBasic(c));
    // Die ersten japanischen Sets trugen gar keine Kartennummern: „98/102“ steht nur auf der westlichen Ausgabe.
    const same = this.basics.filter(c => typeOf(c) === type && !(/^(PMCG|ja-neo)/.test(c.set.id) && e.numbers.some(n => n.total != null))), alike = same.filter(c => (this.looks.of(e.looks, c.id) ?? 0) >= top.score - 0.05), codes = new Set(e.codes.map(c => c.toUpperCase()));
    const order = e.signs && this.signs ? [...this.signs].map(([id, i]) => [id, e.signs[i]]).sort((a, b) => b[1] - a[1]) : [], sign = (e.signed ?? 0) >= 2 && order[0]?.[1] >= -0.3 ? order[0][0] : null;
    const read = (c, n) => n.total != null ? +n.total === c.set.official : codes.has(c.set.abbreviation), most = Math.max(0, ...e.numbers.map(n => n.seen ?? 1));
    // Nummer samt Gesamtzahl oder Setkürzel. Eine verlesene Ziffer führt im selben Set zu einer anderen Art, das verrät das Symbol. Gibt es eine ähnlich aussehende derselben Art nur eine Ziffer daneben, genügt eine Lesung nicht.
    const hits = e.numbers.flatMap(n => same.filter(c => c.number === n.number && read(c, n)).map(c => ({ c, n }))), hit = hits.length === 1 && alike.includes(hits[0].c) ? hits[0] : null;
    const close = (a, b) => a === b || near(a.padStart(3, "0"), b.padStart(3, "0")), rival = hit && same.some(c => c !== hit.c && (this.looks.of(e.looks, c.id) ?? 1) >= this.looks.of(e.looks, hit.c.id) - 0.1 && close(c.number, hit.n.number) && (hit.n.total != null ? close(String(c.set.official), hit.n.total) : c.set === hit.c.set));
    // Set-Symbol, in zwei Aufnahmen eindeutig, und weder die Nummer einer anderen ähnlichen Energie noch mehrfach die Gesamtzahl eines anderen Sets gelesen
    const signed = sign ? alike.filter(c => c.set.id === sign) : [], against = signed.length === 1 && e.numbers.some(n => n.number !== signed[0].number && alike.some(c => c.number === n.number) || (n.seen ?? 1) >= 2 && n.total != null && +n.total !== signed[0].set.official && alike.some(c => c.set.official === +n.total));
    const card = hit && (!rival || (hit.n.seen ?? 1) >= 2) && (hit.n.seen ?? 1) >= most && (!sign || !this.signs.has(hit.c.set.id) || sign === hit.c.set.id) ? hit.c : signed.length === 1 && !against && !hits.some(h => h.c !== signed[0]) ? signed[0] : null;
    if (!card || result.kind === "confident" && result.matches[0].card !== card) return result;
    const names = e.names.map(key).filter(Boolean);
    return { kind: "confident", margin: 1, settled: true, matches: [{ ...this.score(card, e, names, codes), looks: this.looks.of(e.looks, card.id) }, ...result.matches.filter(m => m.card !== card)].slice(0, 8) };
  }

  /** Basis-Energie ohne lesbare Schrift, etwa abgeschnitten: Sind sich Symbol und Kartenbild einig, steht die richtige Energie beim Prüfen ganz oben. Gezählt wird sie so nicht, die Ausgabe trägt erst die Nummer bei. */
  #guessEnergy(result, e) {
    if (result.kind === "confident" || !this.looks || !e.looks || !e.types || e.types.length < 27 || e.hp) return result;
    const net = [...e.types].slice(18), type = net.indexOf(Math.max(...net));
    if (net[type] < 0.6) return result;
    const best = this.looks.top(e.looks, 1)[0];
    if (!best || best.score < 0.6 || energyType(Object.values(best.card.names)) !== type) return result;
    const first = result.matches[0]?.card; // schon die richtige Art mit Ausgabe: dabei bleibt es
    // „Zenit der Könige“ druckt das Motiv der gewöhnlichen Energien als seltenes Holo mit Nummer. Ohne gelesene Nummer oder mit älterem Jahr steht die gewöhnliche vorn.
    if (this.plainEnergies[type] === first && !e.numbers.length && (best.card.set.id === "swsh12.5" || e.year && e.year < (best.card.set.year ?? 0))) return { ...result, matches: [result.matches[0], { ...this.score(best.card, e, [], new Set()), looks: best.score }, ...result.matches.slice(1).filter(m => m.card !== best.card)].slice(0, 8) };
    if (first === best.card || first && !this.plainEnergies.includes(first) && energyType(Object.values(first.names)) === type) return result;
    return { ...result, kind: "ambiguous", reason: "Nummer nicht lesbar", matches: [{ ...this.score(best.card, e, [], new Set()), looks: best.score }, ...result.matches.filter(m => m.card !== best.card)].slice(0, 8) };
  }

  /** „28“ und „28a“ zeigen dasselbe Bild. Der winzige Buchstabe wird auch mehrmals gleich verlesen, deshalb entscheidet hier immer der Mensch (rund 40 Karten im Katalog). */
  #letter(result) {
    const m = result.matches[0], card = m?.card, plain = card?.number.match(/^([A-Z]*[0-9]+)[A-Z]$/)?.[1];
    const other = result.kind === "confident" && plain && (this.byNumber.get(plain) ?? []).find(c => c.set === card.set);
    return other ? { ...result, kind: "ambiguous", reason: "Zwei gleiche Karten, nur der Buchstabe trennt sie", matches: [{ ...m, card: other }, ...result.matches.filter(x => x.card !== other)] } : result;
  }

  /** Die Jubiläums-Nachdrucke von 2021 und 2026 zeigen die alten Karten, zum Teil samt alter Nummer. Nur das Copyright-Jahr und das Zeichen mit dem Pikachu-Kopf trennen sie vom Original. */
  #reprint(result, e) {
    const m = result.matches[0], card = m?.card, mark = e.jubilee, of = c => c.set.id === "cel25cc" ? 25 : 30;
    if (mark?.seen && result.kind !== "confident") { // Zeichen, aufgedruckte Nummer des Originals und dazu Name oder Bild: Das gilt auch für Trainer, die keine KP haben (N)
      const top = this.looks && e.looks ? this.looks.top(e.looks, 1)[0] : null, names = new Set(e.names.map(key)), read = e.numbers.filter(n => n.total).flatMap(n => (this.byNumber.get(number(String(n.number))) ?? []).filter(c => +c.set.official === +n.total));
      const fits = [...new Set(read.flatMap(c => REPRINTS.get(c.id) ?? []))].map(id => this.byID.get(id)).filter(c => c && (mark[25] === mark[30] || mark[of(c)] > mark[55 - of(c)]) && (top?.card === c && top.score >= 0.6 || Object.values(c.names).some(n => names.has(key(n)))));
      if (fits.length === 1) { const c = fits[0]; return { kind: "confident", margin: 1, settled: true, matches: [{ ...this.score(c, e, [...names].filter(Boolean), new Set()), looks: null }, ...result.matches.filter(x => x.card !== c)].slice(0, 8) }; }
    }
    if (mark?.seen && result.kind !== "confident" && e.hp) { // Zeichen, Name und KP nennen zusammen dieselbe Karte, auch ohne lesbare Nummer
      const named = [...new Set(e.names.map(key).filter(n => n.length >= 3).flatMap(n => this.byName.get(n) ?? []))].filter(c => /^(cel25|30th)/.test(c.set.id) && c.hp === e.hp && (mark[25] === mark[30] || (c.set.id.startsWith("cel") ? mark[25] > mark[30] : mark[30] > mark[25])));
      if (named.length === 1 && JUBILEE.includes(named[0].set.id)) { const codes = new Set(e.codes.map(c => c.toUpperCase()).filter(c => this.codes.has(c))); return { kind: "confident", margin: 1, settled: true, matches: [{ ...this.score(named[0], e, e.names.map(key).filter(Boolean), codes), looks: null }, ...result.matches.filter(x => x.card !== named[0])].slice(0, 8) }; }
    }
    const same = result.kind === "confident" ? (REPRINTS.get(card.id) ?? []).map(id => this.byID.get(id)).filter(c => c && (!m.language || !Object.keys(c.names).length || c.names[m.language])) : [];
    if (!same.length) return result;
    const marked = mark?.seen ? same.filter(c => mark[25] === mark[30] || (mark[of(c)] > mark[55 - of(c)])) : [], like = c => e.looks?.[this.looks?.row.get(c.id)] ?? 0;
    // Zeichen und Goldrand machen auch das ganze Bild dem Nachdruck ähnlicher: Iksbat G 0,86 gegen 0,55 beim Original.
    const nearer = same.filter(c => like(c) >= 0.75 && like(c) >= like(card) + 0.15 && same.every(o => o === c || like(c) >= like(o) + 0.15));
    // Auf drei Nachdrucken sitzt das Zeichen quer oder auf unruhigem Grund. Dass es nicht zu finden ist, beweist dort nichts, es zählt das Bild.
    const hidden = same.some(c => HIDDEN.has(c.id)), without = hidden ? 0 : mark?.without ?? 0;
    if (hidden && !marked.length && mark?.looked && same.every(c => like(card) >= 0.75 && like(card) >= like(c) + 0.15)) return result;
    const hit = marked.length ? marked : nearer.length && !without ? nearer : same.filter(c => e.year === c.set.year);
    if (hit.length) return { kind: hit.length === 1 ? "confident" : "ambiguous", reason: "Mehrere sehr ähnliche Karten", margin: 1, settled: true, matches: [...hit.map(c => ({ ...m, card: c, looks: null })), ...result.matches.filter(x => !hit.includes(x.card))] };
    if (without >= 2 && !mark.seen && !nearer.length) return result; // zweimal genau hingesehen: kein Zeichen
    if (e.year && !mark?.looked) return result; // Aufnahme ohne Suche nach dem Zeichen: dann zählt das Jahr
    return { kind: "ambiguous", reason: "Original oder Nachdruck? Das Zeichen mit dem Pikachu-Kopf ist nicht sicher zu sehen", matches: [m, ...same.map(c => ({ ...m, card: c, looks: null })), ...result.matches.filter(x => x !== m && !same.includes(x.card))] };
  }

  /** Reicht keine einzelne Regel, entscheiden alle Merkmale gemeinsam. Gezählt wird nur, wenn eine Karte weit vorn liegt und mindestens zwei unabhängige Merkmale für sie sprechen. */
  #together(result, e) {
    if (result.kind === "confident" || !this.looks || !e.looks || e.energy && !this.#special(e)) return result;
    const names = e.names.map(key).filter(Boolean), codes = new Set(e.codes.map(c => c.toUpperCase()).filter(c => this.codes.has(c)));
    const list = judge(this, e, names, codes, nameSimilarity), best = list[0];
    if (!best) return result;
    const match = m => ({ ...this.score(m.card, e, names, codes), looks: m.image, p: m.p });
    const once = (e.frames ?? 1) < 2; // eine einzige Aufnahme: nur mit lesbarer Nummer und drei Merkmalen
    // Gleicher Kartentext, etwa ein Nachdruck oder die schillernde Fassung: Passt das Bild nur schwach (oft verdeckt), genügt auch ein größerer Abstand nicht.
    const lone = !twin(list, (a, b) => this.reprints(a).includes(b) || this.reprints(b).includes(a) || originals(a) && originals(b) || list[0].f[0] < 0.65 && a.hp === b.hp && !!this.words?.alike(a, b));
    const sure = lone && best.image != null && (best.p >= (once ? 0.998 : 0.97) && best.image >= 0.4 && witnesses(best) >= (once ? 3 : 2) && (!once || best.f[3] > 0)
      || (e.frames ?? 1) >= 3 && best.p >= 0.95 && best.image >= 0.6); // nach drei Aufnahmen auch bei abgeschnittener Nummer; an 2.000 nachgestellten Karten ohne Fehler. Schon p >= 0.9 verwechselt Rayquaza-EX mit Rayquaza
    // Spiegelt der Name, bleibt manchmal nur das Bild. Es genügt allein, wenn es in drei Aufnahmen unverwechselbar ist: sehr ähnlich, und keine andere Karte kommt auch nur in die Nähe.
    const next = Math.max(0, ...list.filter(m => m !== best).map(m => m.f[0])), alone = (e.frames ?? 1) >= 3 && best.image >= 0.88 && best.image - next >= 0.2 && !best.f[11] && !best.f[9];
    // Auf der Karte steht ein ganz anderes Jahr, und weder Nummer noch Gesamtzahl sprechen für diese Karte: Dann ist es wohl eine andere, deren Bild gerade nicht passt, etwa weil sie abgeschnitten ist.
    const clash = best.f[13] && !best.f[3] && !best.f[5];
    if ((sure || alone) && !clash) return { kind: "confident", margin: 1, settled: true, together: true, matches: [match(best)] };
    // Zum Prüfen: die wahrscheinlichsten zuerst.
    const likely = list.filter(m => m.p >= 0.02).slice(0, 4).map(match), have = new Set(likely.map(m => m.card.id));
    return { ...result, kind: "ambiguous", reason: result.reason && result.kind !== "none" ? result.reason : "Nicht sicher erkennbar", matches: [...likely, ...result.matches.filter(m => !have.has(m.card.id))].slice(0, 8) };
  }

  #ranked = null;
  /** Rangliste für die nächste Aufnahme; dasselbe Gelesene wird nur einmal bewertet. */
  #rank(e) {
    if (!this.looks || !e?.looks || e.energy) return [];
    if (this.#ranked?.e !== e) this.#ranked = { e, list: judge(this, e, e.names.map(key).filter(Boolean), new Set(e.codes.map(c => c.toUpperCase()).filter(c => this.codes.has(c))), nameSimilarity) };
    return this.#ranked.list;
  }

  /** Bildzeilen der wahrscheinlichsten Karten, damit die nächste Aufnahme sie genau vergleicht. */
  candidateRows(e, count = 12) { return this.#rank(e).filter(m => m.image != null).slice(0, count).map(m => this.looks.row.get(m.card.id)); }

  /** Auf welcher Seite unten steht die Nummer? Bis 2016 rechts, ab Sonne & Mond links. null, solange die Generation nicht klar ist. */
  numberSide(e) {
    let left = 0, right = 0;
    for (const { card: { set }, p } of this.#rank(e)) if (set.year >= 2017) left += p; else if (set.year && set.region === "intl") right += p;
    return left >= 0.8 ? "left" : right >= 0.8 ? "right" : null;
  }

  /** Kartennummer, wie sie gedruckt ist: „058/131“, bis 2019 ohne Nullen „71/168“, „TG05/TG30“, japanische Promos „217/SV-P“. Leer, wenn sie anders oder an anderer Stelle steht. */
  printed({ set, local }) {
    const prefix = local.match(/^(TG|GG|RC|SV)[0-9]+$/)?.[1];
    if (prefix) { this.#most ??= new Map(); const id = set.id + prefix; if (!this.#most.has(id)) this.#most.set(id, this.cards.filter(c => c.set === set && c.local.startsWith(prefix)).map(c => c.local).sort((a, b) => a.length - b.length || (a < b ? -1 : 1)).at(-1)); return [`${local}/${this.#most.get(id)}`]; }
    if (/^(SWSH|SM|XY|BW|HGSS|DP)[0-9]+$/.test(local)) return [local];
    if (!/^[0-9]+$/.test(local) || /^(svp|mep)$/.test(set.id)) return [];
    if (set.region === "asia" && /^(M|SV|S|SM|XY|BW)-P$/.test(set.id)) return [`${local}/${set.id}`];
    if (!set.official) return [];
    const long = `${local.padStart(3, "0")}/${String(set.official).padStart(3, "0")}`, short = `${+local}/${set.official}`;
    return set.serie === "mc" && set.year >= 2020 ? [long, short] : set.region === "asia" || set.year >= 2020 ? [long] : [short];
  }
  #most = null;
  /** Nummern der Karten, die noch infrage kommen. Die nächste Aufnahme prüft, welche davon dasteht. */
  printedNumbers(e) { return [...new Set(this.#rank(e).slice(0, 40).filter((m, i) => i < 12 || m.p > 1e-4).flatMap(m => this.printed(m.card)))]; }

  /** Der Name ist verdeckt, etwa von einem Aufkleber. Nennen Nummer samt Gesamtzahl und der Kartentext dieselbe eine Karte, genügt das.
   *  Ebenso, wenn die Nummer in zwei Aufnahmen gleich dastand, der Rest des Namens nur zu dieser Karte passt und die KP stimmen. */
  #written(result, e) {
    if (result.kind === "confident" || e.energy) return result;
    const names = e.names.map(key), text = e.words?.size ? this.words?.weigh(e.words) : null, same = n => (this.byNumber.get(n.number) ?? []).filter(c => c.set.official === +n.total);
    const denied = c => names.some(n => n.length >= 4 && this.byName.has(n) && !c.keys.some(k => k.key === n));
    const numbers = e.numbers.filter(n => n.total), pool = [...new Set(numbers.flatMap(same))].sort((a, b) => (text?.share(b) ?? 0) - (text?.share(a) ?? 0)), [first, next] = pool;
    let card = text?.total >= 15 && first && text.own(first) >= 0.7 && !(next && text.share(next) > text.share(first) * 0.75) ? first : null;
    if (!card && e.hp) {
      const parts = e.names.flatMap(n => n.split(/[^\p{L}]+/u)).map(key).filter(p => p.length >= 3), fits = c => c.keys.some(k => parts.some(p => k.key !== p && (k.key.endsWith(p) || k.key.startsWith(p))));
      const sure = [...new Set(numbers.filter(n => (n.seen ?? 1) >= 2).flatMap(same))].filter(c => c.hp === e.hp && fits(c)); if (sure.length === 1 && pool.filter(fits).length === 1) card = sure[0];
    }
    if (!card || denied(card)) return result;
    const codes = new Set(e.codes.map(c => c.toUpperCase()).filter(c => this.codes.has(c)));
    return { kind: "confident", margin: 1, settled: true, matches: [{ ...this.score(card, e, names.filter(Boolean), codes), looks: null }, ...result.matches.filter(m => m.card !== card)].slice(0, 8) };
  }

  /** Die gezielte Prüfung der Nummer entscheidet zwischen Karten, die sonst gleich gut passen. */
  #proven(result, e) {
    if (!e.proof?.size || e.energy || !this.looks || !e.looks) return result;
    const most = Math.max(...[...e.proof.values()].map(p => p.seen)), of = c => this.printed(c).map(t => e.proof.get(t)).filter(p => p?.seen === most).sort((a, b) => b.sum - a.sum)[0] ?? null;
    const list = this.#rank(e).filter(m => m.p >= 1e-4).map(m => ({ ...m, proof: of(m.card), all: m.score + (of(m.card)?.sum ?? 0) })).sort((a, b) => b.all - a.all), best = list[0];
    if (!best) return result;
    if (result.kind === "confident") return result;
    if (!best.proof || best.proof.best < -6 || best.image == null || best.image < 0.5 || witnesses(best) < 1) return result;
    if (list.some(m => m !== best && (!m.proof || best.proof.sum - m.proof.sum < 5 || best.all - m.all < 5))) return result;
    const names = e.names.map(key).filter(Boolean), codes = new Set(e.codes.map(c => c.toUpperCase()).filter(c => this.codes.has(c)));
    return { kind: "confident", margin: 1, settled: true, proven: true, matches: [{ ...this.score(best.card, e, names, codes), looks: best.image, p: best.p }, ...result.matches.filter(m => m.card !== best.card)].slice(0, 8) };
  }

  #recognize(e) {
    const read = this.recognizeText(e);
    return this.looks && e.looks ? this.withLooks(read, e) : read;
  }

  withLooks(read, e) {
    const looks = this.looks, of = c => looks.of(e.looks, c.id);
    const top = looks.top(e.looks, 4), type = this.typeOf(e), typeOf = c => energyType(Object.values(c.names));
    const names = e.names.map(key).filter(Boolean), codes = new Set(e.codes.map(c => c.toUpperCase()).filter(c => this.codes.has(c)));
    const asMatch = c => { const plain = this.plainEnergies.includes(c); return { ...(plain ? { score: 0.9, numberMatches: false, setConfirmed: false, nameSimilarity: 1, language: e.languageCode ?? e.languageHints[0] ?? null } : this.score(c, e, names, codes)), card: c, looks: of(c) }; };
    const review = (reason, cards) => ({ kind: "ambiguous", reason, matches: [...new Map([...cards.map(asMatch), ...read.matches.map(m => ({ ...m, looks: of(m.card) }))].map(m => [m.card.id, m])).values()].slice(0, 8) });
    // Basis-Energie ab 2023: die passende Ausgabe zuerst vorschlagen. Setkürzel, Nummer und Symbol sind unabhängig, deshalb genügt die Nummer einmal.
    if (e.energy && e.modern && e.types && !e.numbers.some(n => n.total != null)) {
      const code = codes.has("MEE") ? "MEE" : "SVE", series = this.cards.filter(c => c.energy && c.set.region === "intl" && c.set.abbreviation === code);
      // Symbol und Nummer müssen dieselbe Energieart nennen. Ist sich der Bildvergleich uneins, genügt das Symbolnetz, wenn die Nummer zweimal gelesen wurde.
      const net = e.types.length >= 3 * ENERGY.length ? [...e.types].slice(2 * ENERGY.length) : [], sees = net.length && Math.max(...net) >= 0.45 ? net.indexOf(Math.max(...net)) : -1;
      const hit = codes.has(code) && series.filter(c => e.numbers.some(n => n.number === c.number && (typeOf(c) === type || typeOf(c) === sees && (n.seen ?? 1) >= 2)));
      if (hit && hit.length === 1) return { kind: "confident", margin: 1, settled: true, matches: [asMatch(hit[0])] };
      // Eine Ziffer verlesen („093“ statt „003“): Zwei Lesungen führen zur selben Karte dieser Art, und keine andere derselben Art liegt nur eine Ziffer entfernt.
      const fits = type < 0 || !codes.has(code) || e.numbers.length ? [] : (e.rough ?? []).map(r => ({ seen: r.seen, list: series.filter(c => typeOf(c) === type && near(c.number.padStart(3, "0"), r.text)) }));
      if (fits.length && fits.every(f => f.list.length === 1 && f.list[0] === fits[0].list[0]) && fits.reduce((s, f) => s + f.seen, 0) >= 2) return { kind: "confident", margin: 1, settled: true, matches: [asMatch(fits[0].list[0])] };
      const half = e.types.length > ENERGY.length ? ENERGY.length : 0, value = c => typeOf(c) < 0 ? -1 : e.types[half + typeOf(c)];
      const list = series.filter(c => +c.number <= 8).sort((x, y) => value(y) - value(x)), gold = top[0].card.energy && top[0].score >= 0.9 ? [top[0].card] : [];
      // Die winzige Nummer bleibt auch nach vier Aufnahmen unlesbar, Symbol, Netz und Kartenbild nennen aber dieselbe Art: dann die gewöhnliche Ausgabe (001 bis 008). Die Nachdrucke ab 009 sehen gleich aus und kosten dasselbe.
      if (code === "SVE" && (e.frames ?? 1) >= 4 && !e.numbers.length && type >= 0 && net[type] >= 0.75 && top[0].score >= 0.6 && top[0].card.set.abbreviation === "SVE" && typeOf(top[0].card) === type && (!e.year || e.year >= 2023 && e.year <= 2025)) {
        const usual = list.find(c => typeOf(c) === type); if (usual) return { kind: "confident", margin: 1, settled: true, matches: [asMatch(usual)] };
      }
      const said = read.kind === "confident" ? read.matches[0].card : null;
      // Die winzige Nummer allein genügt nie („008“ wurde schon als „005“ gelesen): Ohne erkanntes Symbol wird nicht gezählt.
      if (said?.energy && type < 0) return review("Symbol nicht sicher erkennbar", [said]);
      if (said?.energy && type >= 0 && typeOf(said) >= 0 && typeOf(said) !== type) return review("Symbol passt nicht zur Nummer", [...list.slice(0, 1), said]);
      if (list.length && read.kind !== "confident") return review(type < 0 ? "Energieart nicht sicher erkennbar" : "Nummer nicht lesbar", [...list.slice(0, 5), ...gold]);
    }
    if (read.kind === "confident") {
      const card = read.matches[0].card, own = of(card);
      if (card.energy && own != null && type >= 0 && typeOf(card) >= 0 && typeOf(card) !== type) return review("Symbol passt nicht zur Nummer", []);
      if (own != null && own < 0.4 && top[0].score > 0.85 && top[0].card.name !== card.name) return review("Bild passt nicht zum Text", [top[0].card]);
      // Eine verlesene Ziffer kann zu einer anderen Karte mit demselben Namen führen. Sieht eine davon deutlich ähnlicher aus, lieber nachfragen.
      const self = own == null ? null : Math.max(own, ...this.reprints(card).map(c => of(c) ?? 0)), other = self == null ? null : card.keys.flatMap(k => this.byName.get(k.key) ?? []).filter(c => c !== card && c.set.region === card.set.region && (of(c) ?? 0) >= 0.7 && of(c) - self >= 0.2).sort((x, y) => of(y) - of(x))[0];
      if (other && !card.energy) return review("Bild passt nicht zum Text", [other, card]);
      return own != null && own > 0.8 && own > top[0].score - 0.04 ? { ...read, settled: true } : read;
    }
    // 1. Gelesene Nummer + passendes Bild. Beides ist unabhängig voneinander, deshalb genügt das auch bei verdecktem Namen.
    const numbered = [];
    for (const n of e.numbers) for (const c of this.byNumber.get(n.number) ?? []) {
      const v = of(c);
      if (v == null || (n.total != null && /^[0-9]+$/.test(n.total) && +n.total !== c.set.official) || (type >= 0 && c.energy && typeOf(c) >= 0 && typeOf(c) !== type)) continue;
      if (!numbered.some(m => m.card === c)) numbered.push({ card: c, v });
    }
    numbered.sort((a, b) => b.v - a.v);
    // Gleiche Nummer, fast gleiches Bild (Trainer-Kits): Dann entscheidet das mehrfach gelesene Copyright-Jahr.
    if (numbered[1] && numbered[0].v - numbered[1].v < 0.08 && e.year && (e.yearSeen ?? 1) >= 2) {
      const fitting = numbered.filter(m => m.v >= numbered[0].v - 0.08 && m.card.set.year && Math.abs(m.card.set.year - e.year) <= 1);
      if (fitting.length === 1) numbered.splice(0, numbered.length, fitting[0]);
    }
    const first = numbered[0];
    if (first && first.v >= 0.75 && first.v >= top[0].score - 0.04 && first.v - (numbered[1]?.v ?? 0) >= 0.08) return { kind: "confident", margin: 1, settled: true, matches: [asMatch(first.card)] };
    // Spiegelung auf Name und Bild: Die mehrfach gelesene Nummer samt Gesamtzahl führt zu genau der Karte, die auch im ganzen Katalog am ähnlichsten aussieht.
    const seen = first && e.numbers.find(n => n.number === first.card.number && n.total != null);
    if (seen && (seen.seen ?? 1) >= 2 && first.card === top[0].card && first.v >= 0.6 && first.v - (numbered[1]?.v ?? 0) >= 0.2 && this.score(first.card, e, names, codes).nameSimilarity >= 0.45) return { kind: "confident", margin: 1, settled: true, matches: [asMatch(first.card)] };
    // Spiegelung mitten auf dem Namen: Dieselbe vollständige Nummer in drei Aufnahmen, nur eine Karte passt dazu, dazu der Anfang des Namens, das Jahr und ein ähnliches Bild.
    if (seen && (seen.seen ?? 1) >= 3 && first.v >= 0.6 && first.v >= top[0].score - 0.08 && first.v - (numbered[1]?.v ?? 0) >= 0.2 && !first.card.energy && e.year && Math.abs((first.card.set.year ?? 0) - e.year) <= 1
      && this.byNumber.get(seen.number).filter(c => c.set.official === +seen.total && c.set.region === first.card.set.region).length === 1 && names.some(n => n.length >= 5 && first.card.keys.some(k => k.key.startsWith(n)))) return { kind: "confident", margin: 1, settled: true, matches: [asMatch(first.card)] };
    // Name, Set-Kürzel und Bild passen zu genau einer Karte: Dann war nur die winzige Nummer verlesen.
    if (!e.energy && codes.size === 1 && (e.frames ?? 1) >= 2) {
      const same = [...new Set(names.flatMap(n => this.byName.get(n) ?? []))].filter(c => codes.has(c.set.abbreviation)), v = same.length === 1 ? of(same[0]) : null;
      if (v != null && v >= 0.8 && v >= top[0].score - 0.02) return { kind: "confident", margin: 1, settled: true, matches: [asMatch(same[0])] };
    }
    // 2. Basis-Energien
    if (e.energy && !e.numbers.length) {
      if (type < 0) return review("Energieart nicht sicher erkennbar", top.filter(m => m.card.energy).map(m => m.card));
      // Seit 2023 trägt jede Basis-Energie eine Nummer; dann war sie nur nicht lesbar.
      if (e.year && e.years?.every(y => y < 2023) && e.yearSeen >= 2 && e.copyrightSeen >= 3 && !codes.size) return { kind: "confident", margin: 1, settled: true, matches: [asMatch(this.plainEnergies[type])] };
      const recent = this.cards.filter(c => c.energy && c.set.region === "intl" && typeOf(c) === type && (!e.year || Math.abs((c.set.year ?? 0) - e.year) <= 1) && (!codes.size || codes.has(c.set.abbreviation)));
      return review("Nummer nicht lesbar", e.year >= 2023 ? recent.slice(0, 6) : [this.plainEnergies[type]]);
    }
    // Eine Ziffer der Gesamtzahl verlesen („003/157“ statt „003/167“): Name und Nummer stimmen genau, und nur eine Karte liegt so dicht daran.
    if (!e.energy && (e.frames ?? 1) >= 2) for (const n of e.numbers) {
      if (n.total == null || e.numbers.reduce((t, x) => t + (x.number === n.number ? x.seen ?? 1 : 0), 0) < 2) continue;
      const near = c => { const t = String(c.set.official); return t.length === n.total.length && t.length === 3 && [...t].filter((d, i) => d !== n.total[i]).length; };
      const same = [...new Set(names.flatMap(x => this.byName.get(x) ?? []))].filter(c => c.number === n.number), exact = same.some(c => near(c) === 0), close = same.filter(c => near(c) === 1);
      const v = !exact && close.length === 1 ? of(close[0]) : null, rival = same.some(c => c !== close[0] && (of(c) ?? 0) >= (v ?? 0) - 0.05);
      if (v != null && v >= 0.45 && v >= top[0].score - 0.15 && !rival && (!e.hp || !close[0].hp || e.hp === close[0].hp)) return { kind: "confident", margin: 1, settled: true, matches: [asMatch(close[0])] };
    }
    // 3. Name + Bild, wenn es keinen zweiten Druck gibt, der genauso aussieht oder dessen Bild fehlt.
    // Im Halbdunkel entstehen Bruchstücke wie „427/2“ oder „0/111“. Führt keine gelesene Nummer zu einer Karte mit diesem Namen, zählen sie nicht.
    const own = c => this.score(c, e, names, codes).nameSimilarity >= minimumName;
    const usable = e.numbers.some(n => ((n.seen ?? 1) >= 2 && +n.total >= 25 && +n.number > 0 && this.sets.some(s => s.official === +n.total)) || (this.byNumber.get(n.number) ?? []).some(c => (n.total == null || +n.total === c.set.official) && own(c)));
    // Nummer richtig, Gesamtzahl abgeschnitten („80/11“ statt „80/111“): Name, KP und Bild müssen dieselbe Karte nennen.
    const best = top[0].card, cutTotal = e.numbers.some(n => n.number === best.number && n.total && n.total !== String(best.set.official) && String(best.set.official).startsWith(n.total));
    if (cutTotal && (e.frames ?? 1) >= 2 && !e.energy && e.hp && best.hp === e.hp && top[0].score >= 0.7) {
      const m = asMatch(best), others = [...new Set(best.keys.flatMap(k => this.byName.get(k.key) ?? []))].filter(c => c !== best && c.set.region === best.set.region).map(c => of(c) ?? (c.number === best.number ? 1 : 0)); // ohne Bild zählt nur, wer dieselbe Nummer trägt
      if (m.nameSimilarity >= 0.95 && top[0].score - Math.max(0, ...others) >= 0.1) return { kind: "confident", margin: 1, settled: true, matches: [m] };
    }
    if (!usable && (e.frames ?? 1) >= 2 && !e.energy) {
      const german = (e.languageHints.length === 1 && e.languageHints[0] === "de") || read.matches.some(m => m.nameSimilarity >= 0.95 && m.card.names.en && m.card.names.de && m.language === "de");
      const foreign = c => german && englishOnly.has(c.set.id);
      const same = read.matches.filter(m => m.nameSimilarity >= 0.9), named = new Set(same.flatMap(m => m.card.keys.map(k => k.key)));
      // Der englische Nachdruck zeigt dasselbe Motiv, oft in einem besseren Katalogbild. Es zählt für das Original mit; auf Englisch bleiben beide dadurch gleichauf.
      const value = c => { const v = of(c), twins = this.reprints(c).map(of); return v == null ? null : Math.max(v, ...twins); };
      let pool = [...new Set([...named].flatMap(k => this.byName.get(k) ?? []))].filter(c => c.set.region === "intl" && !foreign(c));
      // Andere KP als aufgedruckt: scheidet aus, wenn es den Namen auch mit den gelesenen KP gibt.
      const fits = !!e.hp && pool.some(c => c.hp === e.hp);
      if (fits) pool = pool.filter(c => !c.hp || c.hp === e.hp);
      const rated = pool.map(card => ({ card, v: value(card) })).sort((a, b) => (b.v ?? 2) - (a.v ?? 2)), seen = rated[0];
      if (seen?.v != null && seen.v >= (fits ? 0.8 : 0.85) && seen.v >= top[0].score - 0.04 && seen.v - (rated[1]?.v ?? 0) >= 0.12) return { kind: "confident", margin: 1, settled: true, matches: [{ ...asMatch(seen.card), looks: seen.v }] };
    }
    // 4. Quer bedruckte Karten (TURBO, LEGENDE, V-UNION): Der Text steht auf der Seite und ist nicht lesbar, das Bild ist dafür unverwechselbar.
    const side = top[0].card;
    if (!e.numbers.length && (e.frames ?? 1) >= 2 && !e.energy && SIDEWAYS.test(side.names.en ?? "") && top[0].score >= 0.8 && top[0].score - top[1].score >= 0.12
      && !this.byName.get(key(side.names.en)).some(c => c !== side && !looks.has(c.id))) return { kind: "confident", margin: 1, settled: true, matches: [asMatch(side)] };
    if (first && first.v >= 0.6) return review(read.reason, numbered.slice(0, 4).map(m => m.card));
    // Vorschläge zum Prüfen: zuerst die Karten mit dem gelesenen Namen, die am ähnlichsten aussehen.
    const alike = [...new Set(read.matches.filter(m => m.nameSimilarity >= 0.9).flatMap(m => m.card.keys.flatMap(k => this.byName.get(k.key) ?? [])))].map(card => ({ card, v: of(card) ?? 0 })).filter(m => m.v >= 0.6).sort((a, b) => b.v - a.v).slice(0, 3);
    return review(read.reason, [...alike, ...top.filter(m => m.score >= 0.7)].map(m => m.card));
  }

  /** Rein englische Nachdrucke dieser Karte. Nur, wenn Name und KP unter den nachgedruckten Sets eindeutig sind (Pikachu gibt es zweimal). */
  reprints(card) {
    const originals = ["base1", "base2", "base3", "base5"], en = card.names.en && key(card.names.en), same = en && originals.includes(card.set.id) ? (this.byName.get(en) ?? []).filter(c => c.hp === card.hp) : [];
    return same.filter(c => originals.includes(c.set.id)).length === 1 ? same.filter(c => englishOnly.has(c.set.id)) : [];
  }

  /** Energieart: Bildvergleich und das gelernte Symbolnetz müssen zusammenpassen. −1, wenn sie sich widersprechen oder unsicher sind. */
  typeOf(e) {
    const type = this.#typeByLooks(e), net = e.types?.length >= 3 * ENERGY.length ? [...e.types].slice(2 * ENERGY.length) : null;
    if (!e.energy || !net) return type;
    const [a, b] = [...net.keys()].sort((x, y) => net[y] - net[x]);
    // Blasse Motive wie Metall verwechselt der Bildvergleich des Symbols. Ist sich das Netz sicher und nennt das ähnlichste Kartenbild dieselbe Art, gilt sie.
    if (net[a] >= 0.72 && net[a] - net[b] >= 0.55 && e.looks) { const top = this.looks.top(e.looks, 1)[0]; if (top?.score >= 0.65 && top.card.energy && energyType(Object.values(top.card.names)) === a) return a; }
    if (type >= 0) return type === a || net[a] < 0.6 ? type : -1;
    if (net[a] < 0.6 || net[a] - net[b] < 0.35) return -1;
    // Der Bildvergleich war unentschieden: Er muss die Art wenigstens unter seinen besten drei haben.
    const half = e.modern ? ENERGY.length : 0, v = [...e.types].slice(half, half + ENERGY.length);
    return v.filter(x => x > v[a]).length <= 2 ? a : -1;
  }
  /** Symbol in der Mitte und Aussehen der ganzen Karte zusammen. −1, wenn zwei Arten zu dicht beieinander liegen. */
  #typeByLooks(e) {
    if (!e.energy || !e.types) return -1;
    const count = ENERGY.length;
    if (e.modern && e.types.length > count) { // Zu diesem Motiv gibt es keine Vergleichsbilder: Symbol und Farbe entscheiden
      const v = [...e.types].slice(count, count + 8), [a, b] = [...v.keys()].sort((x, y) => v[y] - v[x]);
      return v[a] >= 0.65 && v[a] - v[b] >= 0.05 ? a : -1;
    }
    this.energyRows ??= [...this.looks.row].map(([id, row]) => [row, energyType(Object.values(this.byID.get(id).names))]).filter(r => r[1] >= 0);
    const whole = new Float32Array(ENERGY.length).fill(-1);
    for (const [row, type] of this.energyRows) whole[type] = Math.max(whole[type], e.looks[row]);
    const types = [...e.types].slice(0, count), both = types.map((v, i) => (v + whole[i]) / 2), [a, b] = [...both.keys()].sort((x, y) => both[y] - both[x]), gap = both[a] - both[b];
    const agree = types[a] >= Math.max(...types) && whole[a] >= Math.max(...whole);
    // Das große Symbol trennt ähnliche Farben (Kampf/Feuer) besser als die ganze Karte. Diese darf dann fast gleichauf liegen, aber nicht widersprechen.
    const s = [...types.keys()].sort((x, y) => e.types[y] - e.types[x]);
    if (types[s[0]] >= 0.9 && types[s[0]] - types[s[1]] >= 0.022 && whole[s[0]] >= 0.9 && whole[s[0]] >= Math.max(...whole) - 0.01) return s[0];
    // Im Halbdunkel sinken beide Werte. Führt das Symbol deutlich, darf die ganze Karte etwas zurückliegen, weil sie sich mit schiefem Ausschnitt leichter irrt.
    if (types[s[0]] >= 0.85 && types[s[0]] - types[s[1]] >= 0.035 && whole[s[0]] >= 0.8 && whole[s[0]] >= Math.max(...whole) - 0.05) return s[0];
    if (Math.max(...whole) - whole[a] > 0.12) return -1; // Das Kartenbild sagt klar eine andere Art
    return (agree && both[a] >= 0.9 && gap >= 0.025) || (both[a] >= 0.65 && gap >= 0.07) ? a : -1;
  }

  recognizeText(e) {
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
    if (!best && e.energy) return { kind: "ambiguous", matches: [], reason: "Nummer nicht lesbar" };
    if (!best) return { kind: "none", matches, reason: numbered ? "Nummer bekannt, aber kein passender Name" : "Keine passende Karte im Katalog" };
    // Gleicher Name, gleiche Nummer, gleiche Gesamtzahl (Machomei 46/111 gibt es zweimal): Copyright-Jahr und, falls gelesen, KP entscheiden, wenn sie nur zu einer passen.
    if (e.year && best.numberMatches) {
      const close = matches.filter(m => m.numberMatches && m.setConfirmed && m.nameSimilarity >= minimumName), away = m => m.card.set.year ? Math.abs(m.card.set.year - e.year) : null, other = m => e.hp && m.card.hp && m.card.hp !== e.hp;
      const fit = close.filter(m => away(m) != null && away(m) <= 1 && !other(m));
      if (close.length > 1 && fit.length === 1 && close.every(m => m === fit[0] || other(m) || away(m) >= 3)) {
        // Sieht sie auch deutlich ähnlicher aus als die anderen, genügt eine Aufnahme.
        const look = m => e.looks && this.looks ? this.looks.of(e.looks, m.card.id) : null, own = look(fit[0]), settled = own != null && own >= 0.55 && close.every(m => m === fit[0] || (look(m) != null && own - look(m) >= 0.2));
        return { kind: "confident", matches: [fit[0], ...matches.filter(m => m !== fit[0])], margin: minimumMargin, settled };
      }
    }
    // Im Stapel schaut oft die Nummer der Karte darunter hervor. Stimmt bei der besten alles, zählt eine Karte mit ganz anderem Namen nicht als Verwechslung.
    const complete = best.numberMatches && best.setConfirmed && best.nameSimilarity >= 0.95 && e.hp && best.card.hp === e.hp;
    const second = matches.find((m, i) => i && !(complete && m.nameSimilarity < 0.5)), margin = second ? best.score - second.score : 1;
    const reason = e.energy && !e.numbers.length ? "Nummer nicht lesbar" : !best.numberMatches ? "Kartennummer nicht lesbar" : !best.setConfirmed ? "Set nicht eindeutig"
      : best.nameSimilarity < minimumName ? "Name weicht ab" : margin < minimumMargin ? "Mehrere sehr ähnliche Karten" : null;
    return reason ? { kind: "ambiguous", matches, reason } : { kind: "confident", matches, margin };
  }

  /** Bilder aller Karten, deren Name gelesen wurde. */
  rowsByName(e) {
    const keys = new Set(this.recognizeText(e).matches.filter(m => m.nameSimilarity >= 0.85).flatMap(m => m.card.keys.map(k => k.key)));
    return [...new Set([...keys].flatMap(k => this.byName.get(k) ?? []).map(c => this.looks.row.get(c.id)).filter(r => r != null))];
  }

  /** Freie Suche nach Name und/oder Nummer für die Handauswahl. */
  search(text, limit = 40) {
    const words = text.trim().split(/\s+/), numbers = words.filter(w => /[0-9]/.test(w)).map(w => number(w.split("/")[0]));
    const name = key(words.filter(w => !/[0-9]/.test(w)).join(""));
    if (!name && !numbers.length) return [];
    const pool = numbers.length ? this.byNumber.get(numbers[0]) ?? [] : this.cards;
    const hits = pool.filter(c => !name || c.keys.some(k => k.key.includes(name)));
    const rank = c => (c.set.region === "asia" ? 2 : 0) + (c.keys.some(k => k.key === name) ? 0 : 1);
    const plain = !numbers.length && name.length > 2 ? this.plainEnergies.filter(c => key(c.name).includes(name)) : [];
    return [...plain, ...hits.sort((a, b) => rank(a) - rank(b) || (b.set.year ?? 0) - (a.set.year ?? 0))].slice(0, limit);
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

  /** Beginnt im selben Set noch eine anders benannte Karte so? Passen die gelesenen KP nur zu einer von beiden, ist es keine Verwechslung. */
  #rival(card, start, hp) { return this.cards.some(c => c.set === card.set && c.name !== card.name && !(hp && hp === card.hp && c.hp !== hp) && c.keys.some(k => k.key.startsWith(start))); }

  score(card, e, names, codes) {
    const set = card.set;
    let score = 0, numberMatches = false, setConfirmed = false;
    // Dieselbe Nummer mit zwei Gesamtzahlen gelesen: Es zählt die, die zum Set passt.
    const exact = e.numbers.findIndex(n => n.number === card.number && n.total != null && +n.total === set.official), position = exact >= 0 ? exact : e.numbers.findIndex(n => n.number === card.number);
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
    // Spiegelung über dem Namen: Der Anfang genügt, wenn Nummer, Gesamtzahl und Set-Kürzel dieselbe Karte nennen und im Set nur sie so beginnt.
    // Unter 0,9, damit die Nummer in zwei Aufnahmen gelesen sein muss.
    if (best < minimumName && numberMatches && codes.size === 1 && codes.has(set.abbreviation) && +e.numbers[position].total === set.official && set.official > 0) {
      const own = card.keys.filter(k => names.some(n => [...n].length >= 3 && k.key.startsWith(n) && !this.#rival(card, n, e.hp)));
      if (own.length) { score += 0.3 * (0.8 - best); best = 0.8; languages = own.flatMap(k => k.languages); }
    }
    if (e.hp && card.hp) score += e.hp === card.hp ? 0.05 : -0.05;
    if (e.year && set.year && Math.abs(e.year - set.year) > 2) score -= 0.05;
    return { card, score: Math.max(0, Math.min(1, score)), numberMatches, setConfirmed, nameSimilarity: best, language: language(e, languages, card, best) };
  }
}

/** Nur für das Erkennen der Karte; welche Sprache eingetragen wird, entscheidet lib/tongue.js. Aufgedruckter Code, sonst eindeutiger Name, sonst Textmerkmale. Andernfalls null statt einer Vermutung. */
function language(e, bestNames, card, similarity) {
  if (e.modern && card.energy && card.names.de) return "de"; // „Basis-…-Energie“ heißt es nur auf Deutsch
  // Das winzige Kürzel wird im Halbdunkel verlesen („ES“ statt „DE“). Ein klar gelesener Name, den es in dieser Sprache nicht gibt, widerlegt es.
  if (e.languageCode && card.names[e.languageCode] && (similarity < 0.95 || bestNames.includes(e.languageCode))) return e.languageCode;
  if (bestNames.length === 1) return bestNames[0];
  const hinted = bestNames.filter(l => e.languageHints.includes(l));
  if (hinted.length === 1) return hinted[0];
  // Manche japanischen Sets kennt die Datenbank nur mit chinesischen Namen. Die Silbenschrift ist trotzdem eindeutig.
  return card.set.region === "asia" && e.languageHints.length === 1 && e.languageHints[0] === "ja" ? "ja" : null;
}
