// Ergänzt „Trading Card Game Classic“ (2023, drei Decks zu je 34 Karten). Die Kartendatenbank kennt das Set nicht. Mehrfaches Ausführen ändert nichts.
// node tools/add-classic.mjs   liest tools/classic.json, schreibt data/catalog.json und data/words.bin. Die Karten kommen ans Ende, damit alle anderen Plätze gleich bleiben.
import fs from "node:fs"; import { wordsOf } from "../lib/words.js";
// Die KP der Quelle stimmen nicht immer (Mewtu: 60 statt 130). Deshalb stehen sie nur da, wo eine echte Karte vorlag.
const root = new URL("..", import.meta.url).pathname, list = JSON.parse(fs.readFileSync(root + "tools/classic.json")), catalog = JSON.parse(fs.readFileSync(root + "data/catalog.json"));
const DECKS = { clv: "Bisaflor-Deck", clc: "Glurak-Deck", clb: "Turtok-Deck" };
if (catalog.sets.some(s => s[0] === "clb")) { console.log("schon enthalten"); process.exit(0); }
const first = catalog.cards.length, place = {};
for (const [id, name] of Object.entries(DECKS)) { place[id] = catalog.sets.length; catalog.sets.push([id, `Trading Card Game Classic: ${name}`, "intl", "classic", 34, id.toUpperCase(), 2023]); }
list.sort((a, b) => place[a.set] - place[b.set] || a.no - b.no);
for (const c of list) catalog.cards.push([place[c.set], String(c.no).padStart(3, "0"), c.hp, { [c.name]: "en" }, ...(c.energy ? [1] : [])]);
fs.writeFileSync(root + "data/catalog.json", JSON.stringify(catalog));
const buffer = fs.readFileSync(root + "data/words.bin"), size = buffer.readUInt32LE(0), head = JSON.parse(buffer.subarray(4, 4 + size)); let at = 4 + size;
const parts = head.map(h => {
  const data = buffer.subarray(at, at + h.bytes); at += h.bytes; if (h.l !== "en") return { ...h, data };
  let p = 0; const next = () => { let v = 0, s = 0, b; do { b = data[p++]; v |= (b & 127) << s; s += 7; } while (b > 127); return v; }, post = new Map();
  for (const w of h.words.split(" ")) { const n = next(), l = []; for (let i = 0, v = 0; i < n; i++) l.push(v += next()); post.set(w, l); }
  let more = 0; list.forEach((c, i) => { const words = wordsOf(c.text); if (words.size) more++; for (const w of words) post.has(w) ? post.get(w).push(first + i) : post.set(w, [first + i]); });
  const words = [...post.keys()].sort(), bytes = [], put = v => { while (v > 127) { bytes.push(v & 127 | 128); v >>= 7; } bytes.push(v); };
  for (const w of words) { const l = post.get(w); put(l.length); let last = 0; for (const v of l) { put(v - last); last = v; } }
  return { l: h.l, cards: h.cards + more, words: words.join(" "), bytes: bytes.length, data: Buffer.from(bytes) };
});
const text = Buffer.from(JSON.stringify(parts.map(({ l, cards, words, bytes }) => ({ l, cards, words, bytes })))), start = Buffer.alloc(4); start.writeUInt32LE(text.length);
fs.writeFileSync(root + "data/words.bin", Buffer.concat([start, text, ...parts.map(p => p.data)])); console.log("ergänzt", list.length);
