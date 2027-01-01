// Die 25 Nachdrucke „Celebrations: Klassische Kollektion“ (2021) gibt es auch auf Deutsch. Die Kartendatenbank nennt nur die englischen und französischen Namen.
// Der deutsche Name steht beim Original. node tools/add-german-classics.mjs   Mehrfaches Ausführen ändert nichts.
import fs from "node:fs";
const file = new URL("../data/catalog.json", import.meta.url), catalog = JSON.parse(fs.readFileSync(file)), at = new Map(catalog.cards.map(c => [`${catalog.sets[c[0]][0]}-${c[1]}`, c]));
const german = c => Object.entries(c[3]).find(([, l]) => l.split(",").includes("de"))?.[0].replace(/\*$/, "");
const ORIGINALS = "base1-2 base1-4 base1-15 base1-73 base5-8 base5-15 gym2-15 basep-24 neo1-20 neo3-66 ex4-9 ex7-86 ex12-88 ex15-93 pop5-17 dp4-15 pl2-109 pl3-145 hgss1-107 bw1-113 bw1-114 bw4-54 xy1-97 xy6-76 sm2-60".split(" ");
const MISSING = { "gym2-15": "Rockets Zapdos", "pop5-17": "Nachtara ★" }; let n = 0;
ORIGINALS.forEach((id, i) => {
  const card = at.get(`cel25cc-CC${String(i + 1).padStart(3, "0")}`), name = german(at.get(id)) ?? MISSING[id]; if (!card || !name) throw new Error(id); if (german(card)) return;
  card[3][name] = card[3][name] ? `de,${card[3][name]}` : "de"; n++; console.log(card[1], Object.entries(card[3]).map(x => x.join(":")).join(" | "));
});
fs.writeFileSync(file, JSON.stringify(catalog)); console.log(n, "ergänzt");
