// Sprache der Karte: Name, Aufdrucke wie „KP“ und „BASIS“, Sprachkürzel und die Buchstabenfolgen im Kartentext zählen gemeinsam.
// Ändert nie, welche Karte erkannt wird, nur ihre Sprache.
import { similarity, key } from "./text.js";
import { TABLE } from "./tongue-data.js";

export const LATIN = ["de", "en", "fr", "es", "it", "pt"];
/** Drei Buchstaben in Folge samt Wortanfang und -ende */
export function pieces(word) { const c = [...`_${word}_`], out = []; for (let i = 0; i + 2 < c.length; i++) out.push(c[i] + c[i + 1] + c[i + 2]); return out; }
const step = 3 + LATIN.length, table = new Map(); { const c = [...TABLE]; for (let i = 0; i < c.length; i += step) table.set(c.slice(i, i + 3).join(""), c.slice(i + 3, i + step).map(x => (x.charCodeAt(0) - 77) / 4)); }

/** Aufdrucke, die in jeder Sprache anders heißen. Oben steht die Kartenart, unten Schwäche, Resistenz und Rückzug. */
const HEAD = { de: "basis phase entwickelt unterstützer energie", en: "basic stage evolves supporter energy", fr: "niveau évolution dresseur objet énergie", es: "básico fase entrenador partidario evoluciona energía", it: "base fase allenatore aiuto evolve energia", pt: "básico estágio treinador apoiador evolui energia" };
const FOOT = { de: "schwäche resistenz rückzug", en: "weakness resistance retreat", fr: "faiblesse résistance retraite", es: "debilidad resistencia retirada", it: "debolezza resistenza ritirata", pt: "fraqueza resistência recuo" };
const BODY = { de: "fähigkeit attacke", en: "ability", fr: "talent", es: "habilidad", it: "abilità", pt: "habilidade" };
const labels = o => [...Object.entries(o).reduce((m, [l, words]) => { for (const w of words.split(" ")) m.set(key(w), [...m.get(key(w)) ?? [], l]); return m; }, new Map())];
const head = labels(HEAD), foot = labels(FOOT), middle = new Map(labels(BODY)), hp = { kp: ["de"], hp: ["en"], pv: ["fr"], ps: ["es", "it", "pt"] };

/** Gelesene Wörter mit ihrem Ort, ohne Doppelte: h oben, t Kartentext, f Fuß. Die kleinste Zeile mit Künstler und Firmen sagt nichts über die Sprache. */
export function said(lines, body = []) {
  const found = new Set();
  for (const { text, y } of [...lines, ...body.map(l => ({ text: l.text, y: 0.6 }))]) {
    if (/nintendo|creatures|game\s?freak|^\W*(?:illus|ill\.)/i.test(text)) continue;
    const place = y < 0.2 ? "h" : y < 0.84 ? "t" : "f";
    if (/[\u3041-\u3096\u30A1-\u30FA]{2}/.test(text)) found.add("kana"); if (/[\uAC00-\uD7A3]{2}/.test(text)) found.add("hangul");
    for (const w of text.toLowerCase().match(/\p{Script=Latin}{2,}/gu) ?? []) if (!/^(?:game|freak|inc|pok[eé]mon)$/.test(w)) found.add(place + w);
  }
  return found;
}

/** Punkte je Sprache für den gedruckten Text, ohne den Namen */
export function voices(words) {
  const sum = Object.fromEntries(LATIN.map(l => [l, 0]));
  for (const w of words) {
    const place = w[0], word = w.slice(1), flat = key(word); if (w === "kana" || w === "hangul") continue;
    if (place === "h" && hp[word]) { for (const l of hp[word]) sum[l] += /^p/.test(word) ? 2.5 : 1.5; continue; }
    if (place !== "t" && flat.length >= 4) {
      const list = (place === "h" ? head : foot).map(([k, l]) => [similarity(flat, k), l]).sort((a, b) => b[0] - a[0]), [s, own] = list[0], next = list.find(x => !x[1].some(l => own.includes(l)))?.[0] ?? 0;
      if (s >= 0.7 && s > next) { for (const l of own) sum[l] += s === 1 ? 3 : Math.min(3, 12 * (s - next)); continue; }
    }
    const fixed = place === "t" && middle.get(flat); if (fixed) { for (const l of fixed) sum[l] += 2; continue; }
    if (place === "h" || word.length < 3 && place === "f") continue; // oben steht der Name
    const v = pieces(word).map(p => table.get(p)).filter(Boolean); if (!v.length) continue;
    // Ein einzelnes verlesenes Wort darf nicht allein entscheiden
    LATIN.forEach((l, i) => { sum[l] += Math.max(-1.5, Math.min(1.5, v.reduce((s, x) => s + x[i], 0) * 0.35 * (place === "f" ? 0.5 : 1))); });
  }
  return sum;
}

const SURE = 3;
/** @param e gesammelte Merkmale @param card erkannte Karte @param habit Sprache → Anzahl der schon sicher gelesenen Karten des Nutzers
 *  @returns {{ language, guessed }} guessed: nicht gelesen, sondern angenommen */
export function tongue(e, card, habit = {}, nameSimilarity = similarity, sum = voices(e.said ?? [])) {
  const all = card.id.startsWith("energie-") ? LATIN : Object.keys(card.names).filter(l => l !== "es-mx" || !card.names.es); // Energien ohne Nummer gibt es in jeder Sprache
  if (!all.length) return { language: null, guessed: false };
  if (all.length === 1) return { language: all[0], guessed: false };
  const words = e.said ?? new Set(), names = e.names.map(key).filter(Boolean), points = {};
  const like = Object.fromEntries(all.map(l => [l, Math.max(0, ...names.map(n => nameSimilarity(n, key(card.names[l] ?? ""))))])), best = Math.max(...Object.values(like));
  for (const l of all) {
    let p = sum[l] ?? 0;
    if (best >= 0.6) p -= Math.min(8, 14 * (best - like[l]) + (best === 1 && like[l] < 0.9 ? 1.5 : 0)); // Buchstabe für Buchstabe gelesen: „Celio's Network“ ist nicht „Celios Netzwerk“
    if (l === "ja" && words.has("kana")) p += 8; if (l === "ko" && words.has("hangul")) p += 8;
    if (e.languageCode === l) p += e.codes.some(c => c.toUpperCase() === card.set.abbreviation) ? 3 : 1;
    if (e.modern && card.energy && l === "de") p += 3; // „Basis-…-Energie“ heißt es nur auf Deutsch
    points[l] = p;
  }
  const order = p => all.slice().sort((a, b) => p[b] - p[a]), [first, second] = order(points);
  if (points[first] - points[second] >= SURE) return { language: first, guessed: false };
  const usual = { de: 3, en: 1.5, ja: 1.5 }, total = Object.values(habit).reduce((s, v) => s + v, 0) + 7;
  for (const l of all) points[l] += Math.log(((habit[l] ?? 0) + (usual[l] ?? 0.25)) / total);
  return { language: order(points)[0], guessed: true };
}
