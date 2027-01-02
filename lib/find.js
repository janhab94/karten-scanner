// Suche im ganzen Katalog, unabhängig von der eigenen Sammlung: nach Name, Nummer und Set, dazu die Preise in Worten.
import { priceOf, variants } from "./collection.js";
import { key, number } from "./text.js";

const names = new WeakMap(), setKeys = s => { let k = names.get(s); if (!k) names.set(s, k = [s.name, s.abbreviation ?? ""].map(key).filter(Boolean)); return k; };
const numeric = new Intl.Collator("de", { numeric: true });
/** Karten eines Sets nach Nummer, doppelt geführte nur einmal */
export const cardsOf = (matcher, set) => matcher.cards.filter(c => c.set === set && !matcher.doubles.has(c)).sort((a, b) => numeric.compare(a.local, b.local));
/** Neueste zuerst: Jahr, dann die Kennung, denn einen genauen Tag nennt der Katalog nicht. */
export const newest = (a, b) => (b.year ?? 0) - (a.year ?? 0) || numeric.compare(b.id, a.id);

/** Zerlegt die Eingabe: „006/165“ ist immer eine Nummer, „151“ kann Nummer oder Set sein, „Glurak“ Name oder Set. */
function parse(text) {
  return text.trim().split(/\s+/).map(w => {
    const [front, total] = w.split("/"), k = key(w); if (!k) return null;
    const isNumber = /\d/.test(front) && /^[A-Za-z]{0,5}\d+[a-zA-Z]?$/.test(front);
    return { key: k, number: isNumber ? number(front) : null, total: total != null && /^\d+$/.test(total) ? +total : null, split: total != null };
  }).filter(Boolean);
}
/** @returns {{ cards: object[], sets: object[] }} beste Treffer zuerst. In `within` wird nur dieses Set durchsucht. */
export function find(matcher, text, within = null) {
  const words = parse(text); if (!words.length) return { cards: [], sets: [] };
  const all = words.map(w => w.key).join(""), plain = words.filter(w => w.number == null).map(w => w.key).join("");
  const counted = words.filter(w => w.number != null), ranks = new Map();
  for (const c of within ? cardsOf(matcher, within) : matcher.cards) {
    if (matcher.doubles.has(c)) continue;
    const own = c.keys, whole = plain && own.some(k => k.key === all || k.key === plain); let hit = false, bySet = 0, ok = true;
    const named = plain && own.some(k => k.key.includes(plain));
    for (const w of words) {
      const same = w.number != null && c.number === w.number && (w.total == null || +c.set.official === w.total);
      if (same) { hit = true; continue; }
      if (w.split) { ok = false; break; } // „4/102“ meint genau diese Nummer
      if (w.number == null && named || own.some(k => k.key.includes(w.key))) { hit = true; continue; }
      if (!within && setKeys(c.set).some(k => w.number != null && w.key.length < 3 ? k === w.key : k.includes(w.key))) { bySet++; continue; }
      ok = false; break;
    }
    if (!ok || !hit) continue;
    ranks.set(c, (c.set.region === "asia" ? 100 : 0) + (whole ? 0 : plain && own.some(k => k.key.startsWith(plain)) ? 10 : plain ? 20 : 0) + bySet);
  }
  const cards = [...ranks.keys()].sort((a, b) => ranks.get(a) - ranks.get(b) || newest(a.set, b.set) || numeric.compare(a.local, b.local));
  // Ein Set zählt nur, wenn die ganze Eingabe in seinem Namen oder Kürzel steht.
  const sets = within || counted.some(w => w.split) ? [] : matcher.sets.filter(s => setKeys(s).some(k => k.includes(all))).sort((a, b) => (a.region === "asia") - (b.region === "asia") || setKeys(b).includes(all) - setKeys(a).includes(all) || newest(a, b));
  return { cards, sets };
}
/** Nichts gefunden: der ähnlichste Kartenname, z. B. „Glurak“ zu „Glurack“, oder null */
export function meant(matcher, text) {
  const k = key(text.split(/\s+/).filter(w => !/\d/.test(w)).join("")); if (k.length < 4) return null;
  const best = matcher.fuzzyNames([k]).filter(([, s]) => s >= 0.7).sort((a, b) => b[1] - a[1])[0]; if (!best) return null;
  const card = matcher.byName.get(best[0])?.[0]; return card ? Object.values(card.names).find(n => key(n) === best[0]) ?? card.name : null;
}

/** Günstigste und teuerste Ausführung. Seltene Sonderdrucke zählen nur, wenn es sonst keinen Preis gibt. @returns {{ low:number, high:number }|null} */
export function span(info) {
  const all = variants(info), prices = l => l.map(v => priceOf(info, v.id)?.trend).filter(v => v != null), usual = prices(all.filter(v => !v.special)), list = usual.length ? usual : prices(all);
  return list.length ? { low: Math.min(...list), high: Math.max(...list) } : null;
}
/** Vergleich mit dem Schnitt der letzten 30 Tage, ohne Kaufrat. Unter 8 % oder 10 Cent gilt der Preis als gleich. */
export function compare(price) {
  if (price?.trend == null || price.avg30 == null) return null;
  const amount = price.trend - price.avg30, percent = Math.round(Math.abs(amount) / price.avg30 * 100);
  return percent < 8 || Math.abs(amount) < 0.1 ? "Etwa so teuer wie im letzten Monat" : `${percent.toLocaleString("de-DE")}\u00a0% ${amount > 0 ? "teurer" : "günstiger"} als im letzten Monat`;
}
