// Baut data/words.bin: welche Wörter auf welcher Karte stehen (Attacken, Fähigkeiten, Kartentext) auf Deutsch, Englisch und Japanisch.
// node tools/build-words.mjs <Ordner mit einer Kopie von github.com/tcgdex/cards-database>
import fs from "node:fs"; import path from "node:path"; import vm from "node:vm"; import zlib from "node:zlib";
import { wordsOf } from "../lib/words.js";
const root = new URL("..", import.meta.url).pathname, source = process.argv[2], catalog = JSON.parse(fs.readFileSync(root + "data/catalog.json"));
const place = new Map(catalog.cards.map((c, i) => [`${catalog.sets[c[0]][0]}-${c[1]}`, i])), LANGUAGES = ["de", "en", "ja"];
/** Die Datenbank besteht aus TypeScript-Dateien. Gelesen wird nur das Objekt darin, ohne Zugriff auf irgendetwas anderes. */
function open(file) {
  const text = fs.readFileSync(file, "utf8"), at = text.search(/=\s*\{/); if (at < 0) return null;
  const body = text.slice(at + 1).replace(/export default[\s\S]*$/, "").trim().replace(/;\s*$/, "");
  for (const b of [body, body.replace(/^(\s*)(set|serie):.*$/gm, "")]) try { return vm.runInNewContext(`(${b})`, { Set: null, set: null, serie: null }, { timeout: 200 }); } catch { /* zweiter Versuch ohne Verweise */ }
  return null;
}
const cards = LANGUAGES.map(() => new Map());
for (const part of ["data", "data-asia"]) for (const serie of fs.readdirSync(path.join(source, part), { withFileTypes: true })) if (serie.isDirectory()) for (const set of fs.readdirSync(path.join(source, part, serie.name), { withFileTypes: true })) {
  if (!set.isDirectory()) continue;
  const folder = path.join(source, part, serie.name, set.name), id = fs.existsSync(folder + ".ts") ? open(folder + ".ts")?.id : null; if (!id) continue;
  for (const file of fs.readdirSync(folder)) {
    const at = place.get(`${id}-${file.slice(0, -3)}`); if (at == null || !file.endsWith(".ts")) continue;
    const c = open(path.join(folder, file)); if (!c) continue;
    LANGUAGES.forEach((l, k) => { const text = [...(c.abilities ?? []), ...(c.attacks ?? [])].flatMap(a => [a.name?.[l], a.effect?.[l]]).concat(c.effect?.[l]).filter(t => typeof t === "string").join(" "); const w = wordsOf(text); if (l === "ja") for (const x of w) if (/^[a-z]/.test(x)) w.delete(x); // einzelne englische Wörter auf japanischen Karten
      if (w.size) cards[k].set(at, w); });
  }
}
// Je Sprache: Wörter, dann je Wort die Karten als Abstände zur vorigen (kurze Zahlen mit wechselnder Länge)
const parts = LANGUAGES.map((l, k) => {
  const post = new Map(); for (const [at, w] of [...cards[k]].sort((a, b) => a[0] - b[0])) for (const x of w) post.has(x) ? post.get(x).push(at) : post.set(x, [at]);
  const words = [...post.keys()].sort(), bytes = [], put = v => { while (v > 127) { bytes.push(v & 127 | 128); v >>= 7; } bytes.push(v); };
  for (const w of words) { const list = post.get(w); put(list.length); let last = 0; for (const v of list) { put(v - last); last = v; } }
  console.log(l, cards[k].size, "Karten,", words.length, "Wörter,", bytes.length, "Bytes");
  return { l, cards: cards[k].size, words, bytes };
});
const head = Buffer.from(JSON.stringify(parts.map(({ l, cards, words, bytes }) => ({ l, cards, words: words.join(" "), bytes: bytes.length })))), size = Buffer.alloc(4); size.writeUInt32LE(head.length);
const all = Buffer.concat([size, head, ...parts.map(p => Buffer.from(p.bytes))]); fs.writeFileSync(root + "data/words.bin", all);
console.log("zusammen", all.length, "Bytes, gepackt", zlib.gzipSync(all).length);
