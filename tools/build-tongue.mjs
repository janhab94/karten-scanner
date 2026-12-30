// Lernt lib/tongue-data.js: Welche Buchstabenfolgen sind für welche Sprache typisch? Aus den Kartentexten der offenen Datenbank von TCGdex.
// node tools/build-tongue.mjs <Ordner mit einer Kopie von github.com/tcgdex/cards-database>
import fs from "node:fs"; import path from "node:path"; import vm from "node:vm";
import { LATIN, pieces } from "../lib/tongue.js";
const root = new URL("..", import.meta.url).pathname, source = path.join(process.argv[2], "data"), KEEP = 1100, ONLY = process.env.HALB; // HALB=1: nur die Hälfte der Karten, zum Prüfen an der anderen
/** Die Datenbank besteht aus TypeScript-Dateien. Gelesen wird nur das Objekt darin, ohne Zugriff auf irgendetwas anderes. */
function open(file) {
  const text = fs.readFileSync(file, "utf8"), at = text.search(/=\s*\{/); if (at < 0) return null;
  const body = text.slice(at + 1).replace(/export default[\s\S]*$/, "").trim().replace(/;\s*$/, "").replace(/^(\s*)(set|serie):.*$/gm, "");
  try { return vm.runInNewContext(`(${body})`, {}, { timeout: 200 }); } catch { return null; }
}
const counts = LATIN.map(() => new Map()), totals = LATIN.map(() => 0);
for (const serie of fs.readdirSync(source, { withFileTypes: true })) if (serie.isDirectory()) for (const set of fs.readdirSync(path.join(source, serie.name), { withFileTypes: true })) if (set.isDirectory()) for (const file of fs.readdirSync(path.join(source, serie.name, set.name))) {
  if (!file.endsWith(".ts") || ONLY && [...set.name + file].reduce((h, c) => h * 31 + c.charCodeAt(0) | 0, 7) & 1) continue;
  const c = open(path.join(source, serie.name, set.name, file)); if (!c) continue;
  LATIN.forEach((l, k) => {
    const text = [...(c.abilities ?? []), ...(c.attacks ?? [])].flatMap(a => [a.name?.[l], a.effect?.[l]]).concat(c.effect?.[l], c.description?.[l]).filter(t => typeof t === "string").join(" ");
    for (const w of text.toLowerCase().match(/\p{L}{2,}/gu) ?? []) for (const p of pieces(w)) { counts[k].set(p, (counts[k].get(p) ?? 0) + 1); totals[k]++; }
  });
}
// Gewicht je Sprache: Logarithmus der Häufigkeit gegenüber dem Schnitt aller Sprachen, in Zehnteln, höchstens ±3
const all = new Set(counts.flatMap(m => [...m.keys()])), list = [];
for (const p of all) {
  const f = counts.map((m, k) => ((m.get(p) ?? 0) + 5) / (totals[k] + 5 * all.size)), logs = f.map(Math.log), mean = logs.reduce((a, b) => a + b) / logs.length;
  list.push({ p, v: logs.map(x => Math.max(-3, Math.min(3, x - mean))), use: f.reduce((s, x, k) => s + x * Math.abs(logs[k] - mean), 0) });
}
const best = list.sort((a, b) => b.use - a.use).slice(0, KEEP).sort((a, b) => a.p < b.p ? -1 : 1);
fs.writeFileSync(root + "lib/tongue-data.js", `// Erzeugt mit tools/build-tongue.mjs: je Buchstabenfolge ein Zeichen für ${LATIN.join(", ")} (A = −3 … M = 0 … Y = +3)\nexport const TABLE = ${JSON.stringify(best.map(({ p, v }) => p + v.map(x => String.fromCharCode(77 + Math.round(x * 4))).join("")).join(""))};\n`);
console.log(totals, all.size, fs.statSync(root + "lib/tongue-data.js").size, "Bytes");
