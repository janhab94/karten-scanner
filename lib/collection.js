// Regeln der Sammlung: Exemplare zählen, Ausführung bestimmen, Preis zuordnen. Ohne Oberfläche und Netz, damit alles prüfbar ist.
import { checked as damageOf } from "./damage.js";
import { valid } from "./proof.js";
import { boxHolo, corrected } from "./variant-rules.js";
import { extraPrint, missingMarket, revision, rightMarket } from "./extra-prints.js";
import { foilName, logoReverse, shinesInPicture, stampName, subtypeName } from "./variant-signs.js";

export const CONDITIONS = [["", "Nicht angegeben"], ["NM", "Near Mint (fast neu)"], ["MT", "Mint (perfekt)"], ["EX", "Excellent (leichte Spuren)"], ["GD", "Good (deutliche Spuren)"], ["LP", "Light Played (bespielt)"], ["PL", "Played (stark bespielt)"], ["PO", "Poor (beschädigt)"]];

/** Geschätzter Anteil am Marktpreis je Zustand in Prozent. Grobe Startwerte, in den Einstellungen änderbar. Mint und Near Mint gelten als voller Preis. */
export const SHARES = { EX: 80, GD: 60, LP: 45, PL: 30, PO: 15 };
/** Einen Anteil ändern. Die anderen rücken nach, damit ein schlechterer Zustand nie mehr wert ist. Unbrauchbare Eingaben ändern nichts. */
export function withShare(shares, name, value) {
  const names = Object.keys(SHARES), now = { ...SHARES, ...shares }, at = names.indexOf(name); if (at < 0 || !(value >= 0 && value <= 100)) return now;
  return Object.fromEntries(names.map((n, i) => [n, i === at ? value : i < at ? Math.max(now[n], value) : Math.min(now[n], value)]));
}
/** Wert eines Exemplars nach seinem eingetragenen Zustand. Ein Verdacht der Kamera zählt nicht. */
export const worthOf = (price, entry, shares = SHARES) => price == null ? null : price * (Object.hasOwn(SHARES, entry.condition ?? "") ? shares[entry.condition] ?? SHARES[entry.condition] : 100) / 100;
/** Zeichen für die Übersicht: "?" bei einem noch nicht angeschauten Verdacht, das Kürzel bei eingetragenen Spuren, sonst null */
export const wearOf = e => e.damage && !e.damage.seen ? "?" : Object.hasOwn(SHARES, e.condition ?? "") ? e.condition : null;

const typeNames = { normal: "Normal", holo: "Holo", reverse: "Reverse Holo", firstedition: "1. Auflage", wpromo: "W-Promo", metal: "Metall", metall: "Metall", lenticular: "Wackelbild" };
/** Kein Sonderdruck: Alte Karten gab es ganz regulär auch als erste Auflage. Ohne Prüfung des Stempels bleibt die Ausführung deshalb offen. */
const firstEdition = /^(1st[- ]edition|1\. ?auflage)$/i;
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;

let listed = new WeakMap(), priced = revision; // Kartendaten werden nach dem Laden nur noch ersetzt, nicht geändert
/** Alle Ausführungen, die es von einer Karte laut Datenbank gibt. */
export function variants(info) {
  if (!info) return [];
  if (priced !== revision) { listed = new WeakMap(); priced = revision; } // neue Preise für Sonderauflagen
  let list = listed.get(info); if (!list) listed.set(info, list = withExtra(listVariants(info), extraPrint(info.id), boxHolo(String(info.id ?? "").replace(/-[^-]*$/, ""))));
  return list;
}
/** Karten, die es im Set nur als Normal und Reverse gibt, liegen in manchen Kollektionen und Boxen als Holo bei (etwa Krokel 036/198). Die Datenbank kennt viele davon nicht.
 *  Deshalb kann man sie von Hand wählen. Von selbst trägt die App sie nie ein. Einen Preis gibt es nur, wenn die Ausgabe in extra-prints.js steht. */
export const EXTRA = "sonderauflage-holo";
function withExtra(list, known, seen) {
  if (!list.length || !known && !seen || list.some(v => v.first || v.inPicture || !["normal", "reverse"].includes(v.type) && !v.special || v.type === "holo" && v.size === "standard")) return list;
  return [...list, { id: EXTRA, type: "holo", inPicture: false, name: `Holo · ${known?.name ?? "Sonderauflage"}`, subtype: null, stamps: [], size: "standard", first: false, foil: null, special: true, extra: true, market: known?.market ?? null, us: null }];
}
function listVariants(info) {
  let list = info.variants_detailed;
  if (!list?.length) list = Object.entries(info.variants ?? {}).filter(([, v]) => v).map(([type]) => ({ type, variantId: type }));
  // Ohne echte Angaben trägt die Datenbank „nur Normal“ ein, bei rund 4000 Karten von 2013 bis 2019. Die Preise des US-Markts nennen dann die wirklichen Ausführungen.
  if (list.length === 1 && String(list[0].type).toLowerCase() === "normal" && ["generated", "normal"].includes(list[0].variantId)) {
    const sold = Object.keys(info.pricing?.tcgplayer ?? {}), real = [["normal", /^(normal|unlimited)$/], ["holo", /^(unlimited-)?holofoil$/], ["reverse", /^reverse-holofoil$/]].filter(([, r]) => sold.some(k => r.test(k))).map(([type]) => type);
    // Die erste behält ihre Kennung, damit schon gespeicherte Karten zugeordnet bleiben.
    if (real.length) list = real.map((type, i) => ({ ...list[0], type, variantId: i ? `${list[0].variantId}-${type}` : list[0].variantId }));
    // Pokémon-V, -GX und -ex sowie geheime Karten gibt es nur glänzend.
    else if (/^(V|VMAX|VSTAR|V-UNION|GX|EX|TAG TEAM-GX)$/i.test(info.suffix ?? "") || /^(ultra selten|ultra rare|versteckt selten|secret rare|geheim selten)$/i.test(info.rarity ?? "")) list = [{ ...list[0], type: "holo" }];
  }
  // „30 Jahre“ gibt es nur glänzend, auch die häufigen Karten und die Energien; eine Reverse Holo gibt es nicht. Die Datenbank nennt 86 davon „Normal“.
  list = list.map(v => v.type && /^normal$/i.test(v.type) && v.stamp?.includes("30th-anniversary") ? { ...v, type: "holo" } : v);
  list = corrected(info.id, list);
  const own = v => v.pricing?.cardmarket ?? null, anyOwn = list.some(own), whole = info.pricing?.cardmarket ?? null, missing = anyOwn || whole ? null : missingMarket(info.id), seen = new Set();
  // Ein Aufdruck, den jede Ausführung der Karte trägt, gehört einfach dazu: das Jubiläumslogo der 30er-Karten, das Set-Logo mancher Promos.
  const usual = list.filter(v => /^standard$/i.test(v.size ?? "standard")), shared = new Set((usual[0]?.stamp ?? []).filter(s => usual.every(v => v.stamp?.includes(s))));
  return marketFill(list.map((v, i) => {
    const logo = logoReverse(info, v), inPicture = shinesInPicture(info, v), type = inPicture ? "reverse" : String(v.type ?? "").toLowerCase(), stamps = v.stamp ?? [], size = String(v.size ?? "standard").toLowerCase();
    let id = v.variantId ?? `${type}-${i}`;
    if (seen.has(id)) id = `${id}-${i}`;
    seen.add(id);
    const name = [inPicture ? typeNames.holo : typeNames[type] ?? cap(v.type ?? "Unbekannt"), foilName(v.foil), v.subtype && (/^unlimited$/i.test(v.subtype) && list.length < 2 ? null : subtypeName(v.subtype)), ...stamps.filter(s => !shared.has(s)).map(stampName), size !== "standard" && cap(v.size)].filter(Boolean).join(" · ");
    // Preise an der Ausführung haben Vorrang. Der Preis der Karte gilt nur, wenn die Datenbank gar nicht nach Ausführungen trennt.
    const special = !logo && stamps.some(s => !firstEdition.test(s) && !shared.has(s)) || size !== "standard";
    return { id, type, inPicture, name, subtype: v.subtype ?? null, stamps, size, first: stamps.some(s => firstEdition.test(s)), foil: v.foil ?? null, special, market: rightMarket(info.id, own(v) ?? (anyOwn ? null : whole)) ?? (special ? null : missing), us: v.pricing?.tcgplayer ?? (anyOwn ? null : info.pricing?.tcgplayer ?? null) };
  }));
}
/** Nennt die Datenbank ein Cardmarket-Produkt nur bei einer Auflage, gilt es für alle Auflagen derselben Karte: Cardmarket trennt sie nicht. Bei mehreren Produkten bleibt der Preis leer.
 *  Das Meisterball-Muster ist das seltenere. Ist Pokéball mindestens doppelt so teuer, hat die Datenbank beide vertauscht. */
function marketFill(list) {
  const plain = list.filter(v => !v.special && !v.foil), sold = plain.filter(v => v.market), one = new Set(sold.map(v => v.market.idProduct)).size === 1 ? sold[0] : null;
  if (one) for (const v of plain) if (!v.market && v.type === one.type && (v.first !== one.first || v.subtype !== one.subtype)) v.market = one.market;
  const open = plain.find(v => !v.first && v.market && /^un(limited|begrenzt)$/i.test(v.subtype ?? "")); if (open) for (const v of plain) if (!v.market && !v.first && v.type === open.type && /copyright 1999/i.test(v.subtype ?? "")) v.market = open.market; // späte Drucke der unbegrenzten Auflage
  const ball = n => list.find(v => v.foil && foilName(v.foil) === n), poke = ball("Pokéball-Muster"), master = ball("Meisterball-Muster"), worth = v => v?.market?.trend ?? v?.market?.["trend-holo"] ?? 0;
  if (worth(master) > 0 && worth(poke) >= 1 && worth(poke) >= 2 * worth(master)) [poke.market, master.market] = [master.market, poke.market];
  return list;
}

/** Ausführung, die ohne Nachfrage feststeht. „glanz“/„normal“: So hat der Nutzer den Stapel vorher eingeordnet.
 *  „stempel“/„ohne“: Die Kamera hat den Stempel der 1. Auflage gefunden oder sicher nicht gefunden.
 *  „reverse“/„flach“ (nicht Reverse): So hat es die Kamera gemessen. Seltene Sonderdrucke mit eigenem Muster (Kosmos) erkennt sie nicht. Sonst null. */
export function settledVariant(info, finish = "", language = null, wheel = false) {
  if (finish === "stempel" || finish === "ohne") {
    // Grundset: „Schattenlos“ gibt es nur auf Englisch, und nur dafür gelten diese Preise. Auf Englisch ist der fehlende Schatten nicht geprüft.
    const base = info?.set?.id === "base1", list = variants(info).filter(v => !v.special && v.first === (finish === "stempel") && !(info?.set?.id === "base3" && /copyright/i.test(v.subtype ?? "")) && (!base || (finish === "stempel" ? language === "en" : language !== "en" && language && /^un(limited|begrenzt)$/i.test(v.subtype ?? ""))));
    return list.length === 1 ? list[0].id : null;
  }
  const fits = variants(info).filter(v => !v.special && (finish === "glanz" ? v.type !== "normal" : finish === "normal" ? v.type === "normal" : finish === "reverse" ? v.type === "reverse" : finish === "flach" || finish === "annahme" ? v.type !== "reverse" && !v.foil : true));
  // Liegt das Zahnrad auf der Karte, ist es die gewöhnliche Reverse Holo und keine mit Pokéball- oder Meisterball-Muster.
  const plain = wheel && finish === "reverse" ? fits.filter(v => !v.foil) : fits;
  return plain.length === 1 ? plain[0].id : null;
}

/** Ohne Vergleichsbild lässt sich Glanz nicht messen. Normal wird dann angenommen, wenn ein Irrtum höchstens so viel Euro ausmacht. Sonst null und die Ausführung bleibt offen. */
export const GUESS_LIMIT = 3;
export function assumed(info, language = null) {
  const id = settledVariant(info, "annahme", language); if (!id) return null;
  const all = variants(info).filter(v => !v.special), own = priceOf(info, id)?.trend, rest = all.filter(v => v.id !== id).map(v => priceOf(info, v.id)?.trend);
  // Basis-Energien mit Muster liegen nur in Sonderprodukten, deshalb stört dort ein fehlender Preis nicht.
  if (/^(Energie|Energy)$/i.test(info.category ?? "")) return rest.every(p => p == null || p - (own ?? 0) <= GUESS_LIMIT) ? id : null;
  return own != null && rest.every(p => p != null && p - own <= GUESS_LIMIT) ? id : null;
}

/** In diesen Sets schimmert ein Reverse Holo glatt, ohne aufgedrucktes Muster. „Kein Muster gefunden“ schließt es dort nicht aus. */
const SMOOTH = /^(ecard[1-3]|dp[1-7]|bw1|me0\d(\.5)?)$/;
export const smoothReverse = card => SMOOTH.test(String(card).replace(/-[^-]*$/, ""));
/** Könnte eine deutlich teurere Ausführung vorliegen, die die Kamera nicht ausgeschlossen hat? Dann lohnt ein Blick von Hand.
 *  @returns {{ name:string, price:number }|null} die teuerste davon */
export function dearer(info, entry) {
  if (!info || !entry.variant || entry.sure || !entry.finish || entry.finish === "stempel" || entry.finish === "ohne") return null;
  const all = variants(info), own = all.find(v => v.id === entry.variant), worth = own && priceOf(info, own.id)?.trend; if (!own || own.special || worth == null) return null;
  const left = all.filter(v => v !== own && !v.special && v.first === own.first && (["flach", "reverse", "glanz"].includes(entry.finish) ? v.foil && !own.foil && (entry.finish !== "flach" || v.type !== "reverse") || entry.finish === "flach" && v.type === "reverse" && smoothReverse(entry.card) : true));
  const best = left.map(v => ({ name: v.name, price: priceOf(info, v.id)?.trend ?? 0 })).sort((a, b) => b.price - a.price)[0];
  return best && best.price - worth >= GUESS_LIMIT ? best : null;
}

const amount = v => typeof v === "number" && v > 0 ? v : null;
/** Einzelne Verkäufe ziehen den Preistrend manchmal weit nach oben oder unten. Ab 1 € zählt deshalb der mittlere aus Trend, 7- und 30-Tage-Schnitt: immer ein echter Wert von Cardmarket. */
export function plausible(trend, avg7, avg30) {
  if (trend == null || avg7 == null || avg30 == null || Math.max(trend, avg7, avg30) < 1) return trend;
  return [trend, avg7, avg30].sort((a, b) => a - b)[1];
}
/** Cardmarket führt Normal und Reverse Holo oft als ein Produkt; der Reverse-Preis steht dann in den „-holo“-Werten. */
export function priceOf(info, variantId) {
  const all = variants(info), v = all.find(v => v.id === variantId), m = v?.market;
  if (!m) return null;
  const shared = m.trend == null && m["trend-holo"] > 0 || v.type === "reverse" && all.some(o => o !== v && o.type !== "reverse" && o.market?.idProduct === m.idProduct), end = shared ? "-holo" : "";
  const get = k => amount(m[k + end]);
  const kind = v.type === "holo" ? "-holofoil" : "", us = v.us && (v.us[(v.first ? "1st-edition" : "unlimited") + kind] ?? v.us[{ reverse: "reverse-holofoil", holo: "holofoil", normal: "normal" }[v.type]] ?? null);
  const listed = get("trend"), low = get("low"), avg7 = get("avg7"), avg30 = get("avg30"), trend = plausible(listed, avg7, avg30);
  return { trend, ...(trend !== listed ? { listed } : {}), low, avg1: get("avg1"), avg7, avg30, product: m.idProduct, updated: m.updated, us: amount(us?.marketPrice) };
}

/** Wert eines Eintrags je Stück. Ist die Ausführung offen, zählt der niedrigste mögliche Preis und exact ist false. */
export function valueOf(info, entry) {
  if (entry.variant) return { value: priceOf(info, entry.variant)?.trend ?? null, exact: true, top: null };
  const prices = variants(info).filter(v => !v.special).map(v => priceOf(info, v.id)?.trend).filter(v => v != null);
  return prices.length ? { value: Math.min(...prices), exact: false, top: Math.max(...prices) } : { value: null, exact: false, top: null };
}

/** Bewegung des Preises: Cardmarket-Durchschnitt der letzten 7 Tage gegenüber 30 Tagen, je Stück. Nur bei feststehender Ausführung, sonst null.
 *  way: 1 gestiegen, -1 gefallen, 0 unauffällig. Cent-Karten springen ständig um hundert Prozent, deshalb zählen auch Mindestbeträge,
 *  und der aktuelle Preistrend muss in dieselbe Richtung zeigen. */
export const MOVE = { price: 1, amount: 0.5, percent: 15 };
export function moveOf(info, entry) {
  const p = entry.variant ? priceOf(info, entry.variant) : null;
  if (p?.avg7 == null || p.avg30 == null) return null;
  const amount = p.avg7 - p.avg30, percent = amount / p.avg30 * 100, trend = p.trend == null ? 0 : p.trend - p.avg30;
  const clear = Math.max(p.avg7, p.avg30) >= MOVE.price && Math.abs(amount) >= MOVE.amount && Math.abs(percent) >= MOVE.percent && Math.sign(trend) === Math.sign(amount);
  return { from: p.avg30, to: p.avg7, amount, percent, way: clear ? Math.sign(amount) : 0 };
}

/** Wert der heutigen Karten an jedem gespeicherten Tag als [Datum, Summe]. An Tagen ohne neuen Preis gilt der letzte davor;
 *  vor dem ersten gespeicherten Preis einer Karte gilt dieser, damit neu gescannte Karten nicht wie ein Kursgewinn aussehen. */
export function worthByDay(entries, infoOf, historyOf, shares = SHARES) {
  const changes = new Map(), days = new Set(); let sum = 0; // je Tag nur, was sich an diesem Tag ändert
  for (const e of entries) {
    const open = e.variant ? null : variants(infoOf(e.card)).filter(v => !v.special).map(v => v.id), history = historyOf(e.card) ?? {}, n = worthOf(e.count, e, shares); let last = null;
    for (const day of Object.keys(history).sort()) {
      const p = (open ?? [e.variant]).map(id => history[day][id]).filter(x => x != null); if (!p.length) continue;
      const worth = Math.min(...p) * n; days.add(day);
      if (last == null) sum += worth; else changes.set(day, (changes.get(day) ?? 0) + worth - last);
      last = worth;
    }
  }
  return [...days].sort().map(day => [day, sum += changes.get(day) ?? 0]);
}

export const PROTECTION = { premium: "Premium-Schutz", toploader: "Sleeve + Toploader", huelle: "Sleeve", ohne: "Kein Schutz" };
/** Preisgrenzen für den Schutz, von günstig nach teuer. In den Einstellungen änderbar. */
export const LIMITS = { sleeve: 1, toploader: 10, premium: 100 };
/** Eine Grenze ändern. Der neue Wert gilt; die anderen rücken nach, damit die Reihenfolge stimmt. Unbrauchbare Eingaben ändern nichts. */
export function withLimit(limits, name, value) {
  const names = Object.keys(LIMITS), now = { ...LIMITS, ...limits }, at = names.indexOf(name); if (!(value >= 0 && value < Infinity)) return now;
  return Object.fromEntries(names.map((n, i) => [n, i === at ? value : i < at ? Math.min(now[n], value) : Math.max(now[n], value)]));
}
/** Empfohlener Schutz nach dem Preis je Stück. Ohne Preis null: Es wird nichts geraten. */
const level = (price, { sleeve, toploader, premium }) => price == null ? null : price >= premium ? "premium" : price >= toploader ? "toploader" : price >= sleeve ? "huelle" : "ohne";
/** Glänzt die Karte (Holo oder Reverse Holo)? true, false oder null, solange beides möglich ist */
export function shinyOf(info, entry) {
  const all = variants(info), own = all.find(v => v.id === entry.variant); if (own) return own.type !== "normal";
  if (["glanz", "reverse"].includes(entry.finish)) return true; if (entry.finish === "normal") return false;
  const fits = all.filter(v => !v.special && (!["flach", "annahme"].includes(entry.finish) || v.type !== "reverse")), shiny = fits.filter(v => v.type !== "normal").length;
  return !fits.length || shiny && shiny < fits.length ? null : shiny > 0;
}
/** Ist die Ausführung offen, zählt derselbe niedrigste Preis, der auch bei der Karte steht. `more` ist die Stufe, die bei der teuersten Ausführung gelten würde.
 *  `shiny`: Glänzende Karten kommen auf Wunsch (`limits.holo`) unabhängig vom Preis mindestens in ein Sleeve. */
export function protection({ value, top }, limits = LIMITS, shiny = false) {
  const steps = Object.keys(PROTECTION), least = (step, on) => on && limits.holo && (step == null || step === "ohne") ? "huelle" : step;
  const now = least(level(value, limits), shiny === true), most = least(level(top, limits), shiny == null);
  return { level: now, more: now && most && steps.indexOf(most) < steps.indexOf(now) ? most : null };
}
/** Empfehlung in Worten oder null */
export const guardText = ({ level, more }) => level && PROTECTION[level] + (more ? ", evtl. mehr" : "");

/** Echte Tagesstände: je Datum von Cardmarket höchstens ein Wert, nie ergänzt oder geschätzt. */
export function addDay(history, info) {
  const days = { ...history };
  for (const v of variants(info)) {
    const p = priceOf(info, v.id);
    if (p?.trend == null || !p.updated) continue;
    const day = p.updated.slice(0, 10);
    days[day] = { ...days[day], [v.id]: p.trend };
  }
  return days;
}

/** Sammlungssuche: Jedes Wort muss irgendwo vorkommen, etwa eins im Namen und eins im Set. Eine Zahl neben anderen Wörtern meint die Kartennummer.
 *  @param words und fields sind schon vereinfacht (klein, ohne Zeichen) */
export function fitsWords(words, fields, local) {
  return words.every(w => fields.some(f => f.includes(w)) && (words.length < 2 || !/^\d+$/.test(w) || parseInt(local, 10) === +w || fields.some(f => w.length > 2 && f.startsWith(w))) || String(local).toLowerCase().includes(w) && words.length < 2);
}
/** Was in der Übersicht als gleich gilt: dieselbe Karte in derselben Ausführung. Normal, Holo und Reverse sind verschieden, Sprache und Zustand nicht. */
export const sameKind = e => `${e.card}|${e.variant ?? (e.finish === "stempel" ? "stempel" : "offen")}`;
/** Fasst gleiche Karten zusammen, in der Reihenfolge ihres ersten Auftretens. @param rows Zeilen mit entry @param beside Ausführungen derselben Karte direkt nebeneinander @returns {{kind, rows, count}[]} */
export function together(rows, beside = false) {
  const map = new Map();
  for (const r of rows) { const kind = sameKind(r.entry), g = map.get(kind) ?? { kind, rows: [], count: 0 }; g.rows.push(r); g.count += r.entry.count; map.set(kind, g); }
  const groups = [...map.values()]; if (!beside) return groups;
  const cards = new Map(); for (const g of groups) { const c = g.rows[0].entry.card; cards.set(c, [...cards.get(c) ?? [], g]); }
  return [...cards.values()].flat();
}

/** Prüfcode eines Scans: vier Zeichen aus Karte und Zeitpunkt. Passt er nicht mehr, wurde eines davon nachträglich verändert. Gegen Absicht schützt er nicht. */
export function scanCode(card, at) {
  let h = 2166136261; for (const c of `${card}|${at}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ h >>> 15, 2246822519); h ^= h >>> 13;
  return Array.from({ length: 4 }, (_, i) => "0123456789ABCDEFGHJKMNPQRSTVWXYZ"[h >>> 5 * i & 31]).join("");
}
/** So steht ein Scan in der Sammlung: Zeitpunkt und Prüfcode */
export const stampScan = (card, at) => `${at.toString(36)}-${scanCode(card, at)}`;
/** @returns {{at:number, code:string, valid:boolean}} */
export function readScan(card, text) { const [time, code] = text.split("-"), at = parseInt(time, 36); return { at, code, valid: scanCode(card, at) === code }; }
const isScan = s => typeof s === "string" && /^[0-9a-z]{1,9}-[0-9A-Z]{4}$/.test(s), scanOrder = (a, b) => parseInt(a, 36) - parseInt(b, 36);
/** Setzt die Scans eines Eintrags: jeder einmal, nach Zeit geordnet, nie mehr als Exemplare da sind. */
function setScans(e, list) { const all = [...new Set(list)].sort(scanOrder).slice(0, e.count); if (all.length) e.scans = all; else delete e.scans; }

/** Die gewöhnliche unter mehreren Fassungen: ohne besonderes Muster, beim Grundset die unbegrenzte Auflage. Sonst null. */
function plainOf(list) {
  const plain = list.filter(v => !v.foil), usual = plain.filter(v => /^un(limited|begrenzt)$/i.test(v.subtype ?? ""));
  return plain.length === 1 ? plain[0].id : usual.length === 1 ? usual[0].id : null;
}

export class Collection {
  constructor(entries = []) { this.entries = entries; }
  /** Jede geprüfte oder beschädigte Karte bleibt ein eigener Eintrag, denn der Zustand gehört zu genau einem Exemplar. */
  static same(a, b) { return a !== b && !a.check && !b.check && !a.damage && !b.damage && a.card === b.card && a.variant === b.variant && a.language === b.language && !a.guess === !b.guess && a.condition === b.condition && (a.variant != null || a.finish === b.finish); }
  get(id) { return this.entries.find(e => e.id === id); }
  /** Eintrag, in dem genau dieser Scan steht. Ist er nicht mehr zu finden: der mit dieser Kennung. */
  holding(id, card, at) { const scan = at && stampScan(card, at); return scan && this.entries.find(e => e.card === card && e.scans?.includes(scan)) || this.get(id); }
  get count() { return this.entries.reduce((s, e) => s + e.count, 0); }
  /** @param guess Sprache nicht gelesen, sondern angenommen */
  add({ card, language = null, guess = false, finish = "", variant = null, photo = null, proof = null, at = Date.now() }) {
    while (this.entries.some(e => e.card === card && e.scans?.includes(stampScan(card, at)))) at++; // zwei Exemplare im selben Augenblick bleiben zwei Scans
    const fresh = { id: `${at.toString(36)}-${Math.random().toString(36).slice(2, 8)}`, card, language, finish, variant, condition: "", count: 1, added: at, scans: [stampScan(card, at)] };
    if (guess && language) fresh.guess = true; if (photo) fresh.photo = photo; if (valid(proof)) fresh.proof = proof;
    const old = this.entries.find(e => Collection.same(e, fresh));
    if (old) { old.count++; if (fresh.proof) old.proof = fresh.proof; old.added = Math.max(old.added, at); setScans(old, [...old.scans ?? [], ...fresh.scans]); return old; }
    this.entries.push(fresh);
    return fresh;
  }
  /** Nimmt ein Exemplar heraus. Mit dem Zeitpunkt des Scans trifft es genau dieses, auch wenn der Eintrag inzwischen zusammengelegt wurde. */
  remove(id, card, at = null) {
    const e = this.holding(id, card, at) ?? this.entries.find(e => e.card === card && (!at || (e.scans?.length ?? 0) < e.count)); // ein Exemplar mit einem anderen Scan ist nicht gemeint
    if (!e) return false;
    if (--e.count < 1) this.entries = this.entries.filter(x => x !== e);
    else { const scan = at && stampScan(card, at); setScans(e, (e.scans ?? []).filter(s => s !== scan)); }
    return true;
  }
  /** Nimmt ein Löschen zurück. @param copy der Eintrag, wie er vorher war */
  putBack(copy, n) { const e = this.get(copy.id); if (e) { e.count += n; setScans(e, [...e.scans ?? [], ...copy.scans ?? []]); } else { const back = { ...copy, count: n }; if (back.scans) setScans(back, back.scans); this.entries.push(back); this.change(copy.id, {}); } }
  setCount(id, count) { const e = this.get(id); if (!e) return; e.count = Math.min(9999, Math.max(0, Math.floor(count))); if (e.scans) setScans(e, e.scans); if (!e.count) this.entries = this.entries.filter(x => x !== e); }
  /** Ändert einen Eintrag und legt ihn mit einem gleichen zusammen. Gibt den verbleibenden Eintrag zurück. */
  change(id, values) {
    const e = this.get(id);
    if (!e) return null;
    Object.assign(e, values); if (values.language && !values.guess) delete e.guess;
    const twin = this.entries.find(x => Collection.same(x, e));
    if (twin) { const twice = e.scans?.filter(s => twin.scans?.includes(s)).length ?? 0; e.count += twin.count - twice; setScans(e, [...e.scans ?? [], ...twin.scans ?? []]); /* derselbe Scan auf zwei Wegen ist ein Exemplar */ e.added = Math.max(e.added, twin.added); if (twin.sure) e.sure = true; this.entries = this.entries.filter(x => x !== twin); }
    return e;
  }
  /** Noch ein Exemplar. Eine Zustandsprüfung gilt nicht für das neue. Gibt den Eintrag zurück, der danach gezeigt wird. */
  more(id) {
    const e = this.get(id);
    if (!e?.check && !e?.damage) { if (e) this.setCount(id, e.count + 1); return e ?? null; }
    const { check, damage, scans, ...rest } = e, fresh = { ...rest, id: `${e.id}-${Math.random().toString(36).slice(2, 6)}`, condition: "", count: 1, added: Date.now() };
    this.entries.push(fresh); this.change(fresh.id, {});
    return e;
  }
  /** Trägt das Ergebnis der Zustandsprüfung für genau ein Exemplar ein. Als Zustand zählt vorsichtshalber das untere Ende der Spanne. */
  checked(id, { best, worst }, at = Date.now()) {
    const e = this.get(id), values = { condition: worst, check: { best, worst, at } };
    return !e ? null : e.count > 1 ? this.split(id, values) : this.change(id, values);
  }
  /** Merkt mögliche Schäden an genau einem Exemplar. Am Zustand ändert das nichts, den trägt der Nutzer ein. */
  harm(id, card, damage, at = null) {
    const e = this.holding(id, card, at); if (!e || e.card !== card || e.damage) return null;
    return e.count > 1 ? this.split(e.id, { damage }, at) : this.change(e.id, { damage });
  }
  /** Der Nutzer sagt: kein Schaden. */
  unharm(id) { const e = this.get(id); if (!e) return null; delete e.damage; return this.change(id, {}); }
  /** Trägt das Messergebnis der Kamera für genau ein Exemplar ein. Was schon feststeht, bleibt. Gibt den Eintrag des Exemplars zurück. */
  judge(id, card, finish, info, wheel = false, at = null) {
    const e = this.holding(id, card, at) ?? this.entries.find(e => e.card === card && !e.variant && !e.finish);
    if (!e || e.card !== card || e.variant || e.finish) return null;
    const values = { finish, variant: settledVariant(info, finish, e.guess ? null : e.language, wheel) };
    return e.count > 1 ? this.split(e.id, values, at) : this.change(e.id, values);
  }
  /** Der Nutzer wählt die Ausführung für genau das Exemplar aus diesem Scan. */
  setVariant(id, card, at, variant) {
    const e = this.holding(id, card, at); if (!e || e.card !== card) return null;
    return e.variant === variant ? this.change(e.id, { sure: true }) : e.count > 1 ? this.split(e.id, { variant, sure: true }, at) : this.change(e.id, { variant, sure: true });
  }
  /** Trennt ein Exemplar ab und ändert nur dieses, z. B. einmal Holo und einmal Reverse. @param at Zeitpunkt seines Scans, sonst geht der neueste mit */
  split(id, values, at = null) {
    const e = this.get(id);
    if (!e || e.count < 2) return null;
    e.count--;
    const part = { ...e, id: `${e.id}-${Math.random().toString(36).slice(2, 6)}`, count: 1 }, scan = at && e.scans?.find(s => s === stampScan(e.card, at)) || (e.scans?.length > e.count ? e.scans.at(-1) : null);
    delete part.scans; if (scan) { part.scans = [scan]; setScans(e, e.scans.filter(s => s !== scan)); }
    this.entries.push(part);
    return this.change(part.id, values);
  }
  /** Berichtigt genau ein Exemplar: andere Karte, Ausführung oder Sprache. Zustand und Schäden bleiben, der Scan auch. @param at Zeitpunkt seines Scans */
  correct(id, at, values) {
    const e = this.get(id); if (!e) return null;
    const card = values.card ?? e.card, mine = at && e.scans?.includes(stampScan(e.card, at)) ? [stampScan(e.card, at)] : e.count > 1 ? (e.scans?.length === e.count ? [e.scans.at(-1)] : []) : e.scans ?? [];
    const fresh = card === e.card ? values : { variant: null, finish: "", language: null, guess: undefined, sure: undefined, proof: undefined, photo: undefined, ...values, scans: mine.length ? mine.map(s => stampScan(card, readScan(e.card, s).at)) : undefined };
    return e.count > 1 ? this.split(id, fresh, mine.length ? readScan(e.card, mine[0]).at : null) : this.change(id, fresh);
  }
  /** Trägt feststehende Ausführungen ein, sobald die Kartendaten da sind. */
  settle(card, info) {
    let changed = false; const list = variants(info);
    // Die Ausführung gehört zu einer anderen Karte, und hier gibt es nur eine einzige: Dann ist es diese.
    if (list.length === 1) for (const e of this.entries.filter(e => e.card === card && e.variant && e.variant !== list[0].id)) if (this.entries.includes(e)) { this.change(e.id, { variant: list[0].id }); changed = true; }
    for (const e of this.entries.filter(e => e.card === card && !e.variant)) if (this.entries.includes(e)) { const v = settledVariant(info, e.finish, e.guess ? null : e.language); if (v) { this.change(e.id, { variant: v }); changed = true; } }
    return changed;
  }
  /** Sprache → Zahl der Karten, bei denen sie sicher ist */
  get spoken() { const n = {}; for (const e of this.entries) if (e.language && !e.guess) n[e.language] = (n[e.language] ?? 0) + e.count; return n; }
  /** Die angenommenen Sprachen dieser Einträge stimmen. */
  confirmLanguages(ids) { for (const id of ids) { const e = this.get(id); if (e?.guess) this.change(id, { language: e.language }); } }
  /** Ordnet alle noch offenen Karten nachträglich als glänzend ein. infoOf: card-ID → Kartendaten */
  markShiny(infoOf) {
    for (const e of [...this.entries]) if (!e.variant && this.entries.includes(e) && variants(infoOf(e.card)).filter(v => !v.extra).length > 1) { this.change(e.id, { finish: "glanz" }); this.settle(e.card, infoOf(e.card)); }
  }
  /** Dieselbe Angabe für mehrere Einträge. @param allowed prüft je Eintrag, ob sie dort möglich ist @returns Zahl der Exemplare: geändert, und stehen geblieben */
  setAll(ids, values, allowed = () => true) {
    const done = { changed: 0, left: 0 }, of = typeof values === "function" ? values : () => values;
    for (const id of ids) {
      const e = this.get(id); if (!e) continue; const n = e.count, v = of(e); // ein Eintrag kann dabei mit einem gleichen zusammenfallen
      if (!allowed(e)) { done.left += n; continue; } if (!e.guess && Object.keys(v).every(k => JSON.stringify(e[k]) === JSON.stringify(v[k]))) continue;
      this.change(id, v); done.changed += n;
    }
    return done;
  }
  /** Stellt mehrere Einträge auf Normal, Holo oder Reverse Holo. Gibt es davon mehrere gewöhnliche Fassungen oder keine, bleibt der Eintrag, wie er ist.
   *  @param ids Einträge @param type "normal", "holo" oder "reverse" @returns Zahl der Exemplare: geändert, und stehen geblieben */
  markAll(ids, type, infoOf) {
    const done = { changed: 0, left: 0 };
    for (const id of ids) {
      const e = this.get(id); if (!e) continue;
      const all = variants(infoOf(e.card)), own = all.find(v => v.id === e.variant), n = e.count; if (own?.type === type) continue;
      const can = all.filter(v => !v.special && v.first === (own?.first ?? e.finish === "stempel")), only = l => plainOf(l) ?? (l.length === 1 && l[0].inPicture ? l[0].id : null);
      const id2 = type === "holo" ? plainOf(can.filter(v => v.type === "holo")) ?? only(can.filter(v => v.inPicture)) : only(can.filter(v => v.type === type)); // glänzt nur das Bild, heißt sie in der App „Holo“
      if (id2) { this.change(id, { variant: id2, sure: true }); done.changed += n; } else done.left += n;
    }
    return done;
  }
  export() { return { app: "karten-scanner", format: 1, exported: new Date().toISOString(), entries: this.entries }; }
  /** Prüft eine Sicherung vollständig, bevor irgendetwas übernommen wird. */
  static parse(data) {
    if (data?.app !== "karten-scanner" || data.format !== 1 || !Array.isArray(data.entries)) throw new Error("Das ist keine Sicherung dieser App.");
    const text = (v, max = 80) => typeof v === "string" && v.length > 0 && v.length <= max;
    const given = new Set(); // ältere Fassungen gaben beim Trennen beiden Teilen denselben Zeitpunkt
    return data.entries.map(e => {
      if (!text(e?.id) || !text(e.card) || !Number.isInteger(e.count) || e.count < 1 || e.count > 9999) throw new Error("Die Sicherung ist beschädigt.");
      const photo = typeof e.photo === "string" && e.photo.startsWith("data:image/jpeg;base64,") ? { photo: e.photo } : {};
      const known = g => typeof g === "string" && g && CONDITIONS.some(c => c[0] === g), check = e.count === 1 && known(e.check?.best) && known(e.check?.worst) && Number.isFinite(e.check.at) ? { check: { best: e.check.best, worst: e.check.worst, at: e.check.at } } : {}, harm = e.count === 1 ? damageOf(e.damage) : null;
      const added = Number.isFinite(e.added) ? e.added : Date.now(), scans = Array.isArray(e.scans) ? [...new Set(e.scans.filter(isScan))].sort(scanOrder).slice(0, e.count).filter(s => !given.has(e.card + s)) : added > 1e12 ? [stampScan(e.card, Math.floor(added))].filter(s => !given.has(e.card + s)) : []; for (const s of scans) given.add(e.card + s); // ältere Einträge: der letzte Scan ist bekannt
      return { id: e.id, card: e.card, language: text(e.language, 8) ? e.language : null, ...(e.guess === true && text(e.language, 8) ? { guess: true } : {}), finish: ["glanz", "normal", "reverse", "flach", "annahme", "stempel", "ohne"].includes(e.finish) ? e.finish : "", variant: text(e.variant) ? e.variant : null, condition: CONDITIONS.some(c => c[0] === e.condition) ? e.condition : "", count: e.count, added, ...(e.sure === true ? { sure: true } : {}), ...(valid(e.proof) ? { proof: e.proof } : {}), ...(scans.length ? { scans } : {}), ...photo, ...check, ...(harm ? { damage: harm } : {}) };
    });
  }
}

const rarities = { common: "Häufig", uncommon: "Ungewöhnlich", rare: "Selten", "double rare": "Doppelselten", "ultra rare": "Ultra Selten", "illustration rare": "Selten, Illustration", "special illustration rare": "Selten, besondere Illustration", "hyper rare": "Hyperselten", "secret rare": "Geheim Selten", "none": "Ohne Seltenheit" };
export const rarityOf = info => info?.rarity ? rarities[info.rarity.toLowerCase()] ?? info.rarity : null;

/** Alle Angaben der Datenbank als [Bezeichnung, Wert]; Fehlendes wird weggelassen. */
export function facts(info, set) {
  if (!info) return [];
  const join = l => l?.length ? l.join(", ") : null, yes = v => v == null ? null : v ? "erlaubt" : "nicht erlaubt", date = set?.releaseDate?.split("-").reverse().join(".");
  const versus = l => join(l?.map(w => `${w.type} ${w.value ?? ""}`.trim()));
  return [["Seltenheit", rarityOf(info)], ["Ausführungen", variants(info).filter(v => !v.extra).map(v => v.name).join("\n")], ["Kartenart", [info.category, info.trainerType, info.energyType].filter(Boolean).join(" · ")], ["Typ", join(info.types)], ["KP", info.hp], ["Entwicklung", info.stage], ["Entwickelt sich aus", info.evolveFrom],
    ["Schwäche", versus(info.weaknesses)], ["Resistenz", versus(info.resistances)], ["Rückzugskosten", info.category === "Pokémon" ? info.retreat ?? null : null], ["Pokédex-Nummer", join(info.dexId)], ["Illustration", info.illustrator],
    ["Set", info.set?.name], ["Serie", set?.serie?.name], ["Kartennummer", info.localId && info.set ? `${info.localId}${info.set.cardCount?.official ? ` / ${info.set.cardCount.official}` : ""}` : null], ["Karten im Set", info.set?.cardCount?.total ? `${info.set.cardCount.total} insgesamt` : null], ["Set erschienen", date],
    ["Regulationszeichen", info.regulationMark], ["Turnier Standard", yes(info.legal?.standard)], ["Turnier Erweitert", yes(info.legal?.expanded)]].filter(([, v]) => v != null && v !== "").map(([k, v]) => [k, String(v)]);
}
