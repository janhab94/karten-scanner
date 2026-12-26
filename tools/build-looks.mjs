// Verdichtet kleine Kartenbilder (Ordner mit <Kartennummer>.rgba, 96×132) zu data/looks.bin.
// Aufruf: node tools/build-looks.mjs <Ordner> <Ausgabe.f32> – danach verdichtet tools/build-looks.py.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { describe, energyType, RAW, SYMBOL } from "../lib/looks.js";
const [dir, out] = process.argv.slice(2), files = readdirSync(dir).filter(f => f.endsWith(".rgba")).map(f => +f.slice(0, -5)).sort((a, b) => a - b);
const all = new Float32Array(files.length * (RAW + 1)), quad = [[0, 0], [96, 0], [96, 132], [0, 132]];
files.forEach((id, i) => { all[i * (RAW + 1)] = id; all.set(describe({ data: readFileSync(`${dir}/${id}.rgba`), width: 96, height: 132 }, quad), i * (RAW + 1) + 1); });
const cards = JSON.parse(readFileSync(new URL("../data/catalog.json", import.meta.url))).cards, energies = files.map(id => [id, energyType(Object.keys(cards[id][3]))]).filter(e => e[1] >= 0);
const symbols = new Float32Array(energies.length * (RAW + 1));
energies.forEach(([id, type], i) => { symbols[i * (RAW + 1)] = type; symbols.set(describe({ data: readFileSync(`${dir}/${id}.rgba`), width: 96, height: 132 }, quad, SYMBOL), i * (RAW + 1) + 1); });
writeFileSync(out + ".symbols", new Uint8Array(symbols.buffer)); console.log(energies.length, "Basis-Energien");
writeFileSync(out, new Uint8Array(all.buffer)); console.log(files.length, "Bilder");
