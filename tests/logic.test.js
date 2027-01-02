import { Focus, Framing, sharpness } from "../lib/framing.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse, number, key } from "../lib/text.js";
import { Matcher } from "../lib/matcher.js";
import { Learned } from "../lib/learned.js";
import { Looks, energyType } from "../lib/looks.js";
import { createHash } from "node:crypto";
import { tongue } from "../lib/tongue.js";
import { Cloud, checksum, merge, read, write } from "../lib/cloud.js";
import { creases } from "../lib/creases.js";
import { balance, findings, grade, inspect } from "../lib/condition.js";
import { Accumulator, ScanEngine } from "../lib/engine.js";
import { Pictures } from "../lib/pictures.js";

const catalog = JSON.parse(readFileSync(new URL("../data/catalog.json", import.meta.url))), matcher = new Matcher(catalog);
const L = (text, y) => ({ text, y });
const sure = lines => { const r = matcher.recognize(parse(lines)); assert.equal(r.kind, "confident", JSON.stringify([r.reason, r.matches.map(m => [m.card.id, m.score])])); return r.matches[0]; };

test("moderne deutsche Karte", () => {
  const m = sure([L("Phase 2", .03), L("Glurak-ex", .05), L("KP 330", .05), L("Entwickelt sich aus Glutexo", .09), L("Schwäche", .85), L("G MEW DE 006/165", .95), L("©2023 Pokémon / Nintendo", .97)]);
  assert.deepEqual([m.card.id, m.language], ["sv03.5-006", "de"]);
});
test("alte Karte deutsch und englisch", () => {
  const de = sure([L("Entwickelt sich aus Glutexo", .04), L("Glurak 120 KP", .07), L("Schwäche Resistenz Rückzugskosten", .88), L("4/102", .97), L("©1995, 96, 98 Nintendo ©1999 Wizards", .97)]);
  assert.deepEqual([de.card.id, de.language], ["base1-4", "de"]);
  assert.equal(sure([L("Charizard 120 HP", .07), L("weakness resistance retreat cost", .88), L("4/102 ★", .97), L("©1995, 96, 98 Nintendo ©1999 Wizards", .97)]).language, "en");
});
test("Untersets, Promos, Japanisch", () => {
  assert.equal(sure([L("Glurak", .05), L("TG03/TG30", .96)]).card.set.id, "swsh11tg");
  assert.equal(sure([L(matcher.byID.get("swshp-SWSH050").names.en, .05), L("SWSH050", .96)]).card.id, "swshp-SWSH050");
  const m = sure([L(matcher.byID.get("SV2a-006").names.ja, .05), L("SV2a 006/165", .96)]);
  assert.deepEqual([m.card.id, m.language], ["SV2a-006", "ja"]);
});
test("verwechselte Zeichen", () => {
  assert.deepEqual(parse([L("XY150a", .95)]).numbers, [{ number: "XY150A", total: null }]);
  assert.deepEqual(parse([L("OO6/l65", .95)]).numbers, [{ number: "6", total: "165" }]);
  assert.deepEqual([number("TG01"), number("000"), key("Flabébé")], ["TG1", "0", "flabebe"]);
});
test("typische Lesefehler echter Karten", () => {
  const n = t => parse([L(t, .95)]).numbers;
  assert.deepEqual(n("E145/203"), [{ number: "145", total: "203" }]);
  assert.deepEqual(n("WF159/189"), [{ number: "159", total: "189" }]);
  assert.deepEqual(n("SV032/SV122"), [{ number: "SV32", total: "SV122" }]);
  assert.deepEqual(n("目sWSH025"), [{ number: "SWSH25", total: null }]);
  assert.deepEqual(n("30C083/128"), [{ number: "83", total: "128" }]);
  assert.ok(n("21182 ★").some(x => x.number === "21" && x.total === "82"));
  assert.deepEqual(n("©2015 Pokémon"), []);
  assert.deepEqual([parse([L("MEPOE 017", .95)]).codes[0], n("MEPOE 017")[0].number], ["MEP", "17"]);
  assert.equal(sure([{ text: "Guardevoir", x: .1, y: .06 }, { text: "VMAX", x: .5, y: .06 }, L("D 076/073 ★", .95)]).card.id, "swsh3.5-76");
});
test("Energien ohne aufgedruckte Art", () => {
  const real = [L("ENERGIE", .05), L("Basis-Energie", .07), L("Basis--Energie", .12), L("SVED3 008", .95), L("©2023 Pokémon/Nintendo/Creatures/GAME FREAK", .98)]; // echter Scan
  const m = sure(real); assert.deepEqual([m.card.id, m.language], ["sve-008", "de"]);
  assert.equal(sure([L("ENERGIE", .05), L("75/83", .95)]).card.id, "g1-75");
  assert.notEqual(matcher.recognize(parse([L("ENERGIE", .05), L("22/30", .95)])).kind, "confident"); // mehrere Trainer-Kits
  assert.equal(parse([L("TRAINER", .03), L("Energiesuche", .07), L("90/102", .95)]).energy, false);
  assert.notEqual(matcher.recognize(parse([L("ENERGIE", .05), L("4/102", .95)])).kind, "confident");
  const s = stage(), out = s.show({ lines: real, hash: glurak.hash }, 2);
  assert.deepEqual([ids(out), out[0].attempts], [["sve-008"], 2]);
});
test("falscher Name wird nie übernommen", () => {
  assert.notEqual(matcher.recognize(parse([L("Pikachu", .05), L("4/102", .97)])).kind, "confident");
  assert.notEqual(matcher.recognize(parse([L("Glurak", .05)])).kind, "confident");
});
test("Suche", () => {
  assert.ok(matcher.search("glurak 4").some(c => c.id === "base1-4"));
  assert.ok(matcher.search("glurak 4/102").some(c => c.id === "base1-4"));
});
for (const noisy of [false, true]) test(`ganzer Katalog, verfälscht=${noisy}`, () => {
  let s = 42, total = 0, right = 0; const wrong = [];
  const random = n => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return (s >>> 8) % n; };
  for (const c of matcher.cards) {
    const lang = ["de", "en", "ja"].find(l => c.names[l]); if (!lang || !c.set.official) continue;
    let name = c.names[lang]; const prefix = c.local.match(/^\p{L}*/u)[0]; let num = prefix ? `${c.local}/${prefix}30` : `${c.local}/${c.set.official}`;
    if (noisy) {
      const chars = [...name]; if (chars.length > 4) { chars[random(chars.length)] = "x"; name = chars.join(""); }
      if (random(10) === 0) num = num.replace(/[0-9]/, random(10));
    }
    total++;
    const r = matcher.recognize(parse([L(name, .05), L(num, .96)]));
    if (r.kind === "confident") r.matches[0].card.id === c.id ? right++ : wrong.push(`${c.id}→${r.matches[0].card.id}`);
  }
  console.log(`verfälscht=${noisy}: ${total} Karten, richtig ${right} (${Math.floor(100 * right / total)} %), falsch ${wrong.length} ${wrong.slice(0, 8)}`);
  assert.ok(wrong.length / total < 0.002); assert.ok(right / total > (noisy ? .75 : .85));
});

const glurak = { lines: [L("Glurak-ex", .05), L("MEW DE 006/165", .95)], hash: [0x0f0f0f0f, 0x0f0f0f0f] };
const bisasam = { lines: [L("Bisasam", .05), L("MEW DE 001/165", .95)], hash: [~0xffff, ~0xffff] };
function stage(options) {
  const engine = new ScanEngine(matcher, options); let time = 0;
  return { engine, show(card, seconds, lines) {
    const out = [];
    for (let i = 0; i < Math.floor(seconds * 15); i++) {
      time += 1 / 15;
      if (engine.observe(time, card && { x: .5, y: .5, area: .4, hash: card.hash })) { const r = engine.finishedReading(parse(lines ?? card.lines)); if (r) out.push(r); }
    }
    return out;
  } };
}
const ids = out => out.filter(o => o.type === "accepted").map(o => o.matches[0].card.id);
test("liegende Karte zählt einmal", () => assert.deepEqual(ids(stage().show(glurak, 120)), ["sv03.5-006"]));
test("nächste Karte ohne Lücke und zweites Exemplar", () => {
  const s = stage();
  assert.deepEqual(ids(s.show(glurak, 2)), ["sv03.5-006"]); assert.deepEqual(ids(s.show(bisasam, 2)), ["sv03.5-001"]);
  s.show(null, 1); const again = s.show(bisasam, 2);
  assert.equal(again.length, 1); assert.ok(again[0].repeats);
});
test("Flackern und Lichtreflex zählen nicht doppelt", () => {
  const s = stage(); s.show(glurak, 2); s.show(null, .2); assert.deepEqual(ids(s.show(glurak, 2)), []);
  assert.deepEqual(s.show({ ...glurak, hash: [~0x0f0f0f0f, 0x0f0f0f0f] }, 2).map(o => o.type), ["same"]);
});
test("unlesbar landet einmal in der Prüfung", () => assert.deepEqual(stage().show(glurak, 5, [L("Glurak", .05)]).map(o => o.type), ["review"]));
test("leerer Untergrund wird gemerkt, danach zählt dieselbe Karte neu", () => {
  const { engine, show } = stage(); assert.equal(ids(show(glurak, 2)).length, 1);
  const table = { x: .5, y: .5, area: .4, hash: [0x33333333, 0x33333333] }; let t = 100, reads = 0;
  for (let i = 0; i < 40; i++) if (engine.observe(t += .07, table)) { reads++; engine.markEmpty(); }
  assert.deepEqual([reads, engine.phase], [2, "empty"]); // sieht nach einer Pause noch einmal nach
  let found = 0; for (let i = 0; i < 40; i++) if (engine.observe(t += .07, { x: .5, y: .5, area: .4, hash: glurak.hash }) && engine.finishedReading(parse(glurak.lines))?.type === "accepted") found++;
  assert.equal(found, 1);
});
test("Karte in der Hülle: Set-Code und Nummer getrennt gelesen", () => { // echte Scans
  const p = (text, x, y) => ({ text, x, y });
  assert.equal(sure([p("Basis-Energie", .3, .01), p("ENERGIE", .1, .02), p("Basis--Energie", .3, .07), p("3", .05, .95), p("SVEDE", .1, .95), p("008", .25, .95)]).card.id, "sve-008");
  assert.equal(sure([p("Prof. Antiquas Vitalität", .1, .03), p("PRED 120/137", .1, .95)]).card.id, "sv08.5-120");
  assert.equal(matcher.recognize(parse([p("ENERGIE", .1, .04), p("©2022 Pokémon/Nintendo", .4, .97)])).reason, "Nummer nicht lesbar");
});
test("Bild und Text zusammen", () => {
  const file = readFileSync(new URL("../data/looks.bin", import.meta.url)), m = new Matcher(catalog);
  m.looks = new Looks(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), m.cards);
  const like = id => { // Werte, als läge genau diese Karte vor der Kamera
    const { size, features, count, lengths } = m.looks, r = m.looks.row.get(id), out = new Float32Array(count);
    for (let i = 0; i < count; i++) { let s = 0; for (let k = 0; k < size; k++) s += features[r * size + k] * features[i * size + k]; out[i] = s / lengths[r] / lengths[i]; }
    return out;
  };
  const symbol = type => Float32Array.from({ length: 9 }, (_, i) => i === type ? 0.95 : 0.5), see = (id, lines, times = 1, types = symbol(5)) => {
    const a = new Accumulator(); for (let i = 0; i < times; i++) a.add({ ...parse(lines), looks: like(id), types }); return m.recognize(a.merged);
  };
  const plain = year => [L("ENERGIE", .04), L(`©${year} Pokémon/Nintendo/Creatures/GAME FREAK`, .97)];
  let r = see("swsh12.5-157", plain(2022), 3); assert.deepEqual([r.kind, r.matches[0].card.id], ["confident", "energie-kampf"]); // Foto: Kampf-Energie ohne Nummer
  assert.equal(see("swsh12.5-157", plain(2022), 1).kind, "ambiguous"); // eine Aufnahme reicht nicht als Beweis für „keine Nummer“
  assert.equal(see("swsh12.5-157", plain(2023), 5).kind, "ambiguous"); // ab 2023 gibt es immer eine Nummer
  assert.equal(see("swsh12.5-157", plain(2022), 5, symbol(2)).kind, "ambiguous"); // Symbol und Kartenbild widersprechen sich
  r = see("sv03-221", [L("TRAINER", .02), L("OBF DE 221/197", .95)]); assert.deepEqual([r.kind, r.matches[0].card.id], ["confident", "sv03-221"]); // Name verdeckt
  r = see("base1-4", [L("Sterndu", .03), L("60 KP", .03), L("MEW DE 120/165", .95)]); assert.equal(r.kind, "ambiguous"); // Bild widerspricht dem Text
});
test("alte Karten ohne lesbare Nummer: Sprache und KP trennen Original und Nachdruck", () => { // echter Test mit Version 6.2
  const file = readFileSync(new URL("../data/looks.bin", import.meta.url)), m = new Matcher(catalog);
  m.looks = new Looks(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), m.cards);
  const see = (values, texts, times = 2) => { // Bildwerte wie auf dem iPhone gemessen
    const looks = new Float32Array(m.looks.count).fill(.3), a = new Accumulator(); for (const [id, v] of Object.entries(values)) looks[m.looks.row.get(id)] = v;
    for (let i = 0; i < times; i++) a.add({ ...parse(texts.map(t => L(t, .05))), looks }); const r = m.recognize(a.merged); return r.kind === "confident" ? r.matches[0].card.id : r.kind;
  };
  assert.equal(see({ "base4-71": .93, "xy12-55": .82, "base4-23": .78, "base1-47": .72 }, ["Digda", "30 KP"]), "base1-47");
  assert.equal(see({ "xy12-54": .85, "lc-91": .83, "base4-91": .82, "base1-62": .66 }, ["Sandan", "40 KP"]), "base1-62");
  assert.equal(see({ "lc-59": .85, "base2-43": .84 }, ["Rasaff", "70 KP"]), "base2-43");
  assert.equal(see({ "lc-90": .91, "base4-90": .91, "base2-61": .88 }, ["Rihorn", "70 KP"]), "base2-61");
  assert.equal(see({ "lc-84": .88, "base4-84": .85, "xy12-61": .72 }, ["Onix", "90 KP"]), "base1-56"); // heißt überall gleich: „KP“ verrät Deutsch
  assert.equal(see({ "ex6-60": .95, "pop3-15": .71 }, ["Cubone", "50 HP"]), "ex6-60");
  assert.equal(see({ "base4-71": .93, "xy12-55": .82, "base1-47": .72 }, ["Diglett", "30 HP"]), "ambiguous"); // englisch: Original oder Nachdruck bleibt offen
  assert.equal(see({ "lc-84": .88, "base4-84": .85 }, ["Onix", "90"]), "ambiguous"); // Sprache unbekannt
  assert.equal(see({ "base4-71": .93 }, ["Digda", "30 KP"], 1), "ambiguous"); // eine Aufnahme genügt nicht
});
test("Promo ohne lesbares Sprachkürzel, verlesenes ©", () => { // echte Fotos mit Version 3.2
  for (const text of ["SVP 081", "SVP081", "G SVPE 081", "SVPDE 081"]) { const e = parse([L(text, .95)]); assert.deepEqual([e.codes, e.numbers.map(n => n.number)], [["SVP"], ["81"]], text); }
  for (const word of ["ENERGI", "ENER"]) { const e = parse([L(word, .04)]); assert.deepEqual([e.energy, e.names], [true, []], word); }
  assert.equal(parse([L("02022", .97)]).year, 2022); assert.equal(parse([L("@2022 Pokémon", .97)]).year, 2022);
});
test("Energie: misslungene Aufnahmen kippen das Ergebnis nicht", () => { // echter Scan mit Version 3.1
  const a = new Accumulator(), good = parse([L("Basis-Energie", .04), L("ENERGIE", .04), L("Basis--Energie", .09), L("3", .1), L("SVEDE 008", .94), L("©2023 Pokémon/Nintendo/Creatures/GAME FREAK", .97)]);
  a.add(parse([])); a.add(good); a.add(parse([]));
  const r = matcher.recognize(a.merged); assert.deepEqual([r.kind, r.matches[0].card.id], ["confident", "sve-008"]);
});
test("Karte nur zurechtgerückt: nach kurzer Pause wird erneut gelesen", () => {
  const engine = new ScanEngine(matcher), cells = Array.from({ length: 72 }, (_, i) => Math.sin(i)), card = { x: .5, y: .5, area: 1, hash: [0, 0], cells }; let t = 0, reads = 0, out = null;
  for (let i = 0; i < 60 && !out; i++) if (engine.observe(t += .07, card)) { reads++; if (reads === 1) engine.markEmpty(); else out = engine.finishedReading(parse(glurak.lines)); }
  assert.equal(out?.type, "accepted");
});
test("Zählen: liegen gelassen einmal, zwei Exemplare zweimal", () => {
  const { show } = stage(); assert.equal(ids(show(glurak, 10)).length, 1); // liegt 10 Sekunden
  show(null, 1); assert.equal(ids(show(glurak, 2)).length, 1); // zweites Exemplar nach kurzer Lücke
});
test("spätes Ergebnis der vorigen Karte wird verworfen", () => {
  const { engine, show } = stage(); const at = c => ({ x: .5, y: .5, area: .4, hash: c.hash });
  let t = 0; while (!engine.observe(t += .1, at(glurak)));
  for (let i = 0; i < 10; i++) engine.observe(t += .1, at(bisasam));
  assert.equal(engine.finishedReading(parse(glurak.lines)), null);
});

// MARK: Sammlung
const { pictureSources } = await import("../lib/cards.js");
const { Collection, assumed, addDay, dearer, fitsWords, plausible, readScan, stampScan, facts, moveOf, worthByDay, guardText, LIMITS, shinyOf, priceOf, protection, settledVariant, valueOf, variants, withLimit } = await import("../lib/collection.js");
const M = (idProduct, trend, holo = 0) => ({ cardmarket: { updated: "2026-12-26T14:33:54.121Z", idProduct, trend, "trend-holo": holo, low: .02 } });
const common = { variants_detailed: [{ type: "Normal", variantId: "n", pricing: M(1, .04, .11) }, { type: "Reverse", variantId: "r", pricing: M(1, .04, .11) }] };
const elfun = { variants_detailed: [{ type: "Reverse", variantId: "r", pricing: M(1, .06, .07) }, { type: "Holo", variantId: "h", pricing: M(1, .06, .07) }, { type: "Reverse", foil: "Pokéball", variantId: "p", pricing: M(2, .68, .31) }] };
test("Sammlung: Preis je Ausführung", () => {
  assert.deepEqual(["n", "r"].map(v => priceOf(common, v).trend), [.04, .11]);
  assert.deepEqual(["r", "h", "p"].map(v => priceOf(elfun, v).trend), [.07, .06, .68]); // eigenes Produkt: eigener Preis
  assert.equal(priceOf({ variants_detailed: [{ type: "Holo", variantId: "a", pricing: M(1, 5) }, { type: "Holo", variantId: "b" }], pricing: M(1, 5) }, "b"), null); // nichts erfinden
  assert.equal(priceOf({ variants_detailed: [{ type: "Normal", variantId: "n" }, { type: "Reverse", variantId: "r" }], pricing: M(1, .06, .12) }, "r").trend, .12);
  assert.deepEqual(valueOf(common, { variant: null }), { value: .04, exact: false, top: .11 });
  assert.equal(valueOf(null, { variant: null }).value, null);
});
test("Sammlung: Ausführung nur, wenn sie feststeht", () => {
  assert.deepEqual([settledVariant(common), settledVariant(common, "glanz"), settledVariant(common, "normal")], [null, "r", "n"]);
  assert.equal(settledVariant(elfun, "glanz"), null);
  assert.equal(settledVariant({ variants_detailed: [{ type: "Holo", variantId: "h", size: "Standard" }, { type: "Holo", variantId: "j", size: "Jumbo" }] }), "h");
});
test("Sammlung: zählen, trennen, zusammenlegen, zurücknehmen", () => {
  const c = new Collection(), a = c.add({ card: "x", language: "de" }); c.add({ card: "x", language: "de" }); c.add({ card: "x", language: "en" });
  assert.deepEqual([c.count, c.entries.length, a.count], [3, 2, 2]);
  const s = c.split(a.id, { variant: "r" }); assert.deepEqual([a.count, s.count, c.count], [1, 1, 3]);
  const m = c.change(a.id, { variant: "r" }); assert.deepEqual([m.count, c.entries.length, c.count], [2, 2, 3]);
  assert.ok(c.remove(s.id, "x")); assert.equal(c.count, 2); // zusammengelegter Eintrag
  const d = new Collection([]); d.add({ card: "x", finish: "glanz" }); d.add({ card: "x" }); d.settle("x", common);
  assert.deepEqual(d.entries.map(e => e.variant), ["r", null]);
  const one = new Collection([]); one.add({ card: "y", language: "de", at: 1 }); one.entries[0].variant = "fremd"; one.settle("y", { id: "y", set: { id: "y" }, variants_detailed: [{ type: "holo", variantId: "h" }] }); assert.equal(one.entries[0].variant, "h"); // Ausführung einer anderen Karte
  d.markShiny(() => common); assert.deepEqual(d.entries.map(e => [e.variant, e.count]), [["r", 2]]);
});
test("Sammlung: Sicherung und Tagesstände", () => {
  const c = new Collection(); c.add({ card: "x", language: "de" });
  assert.deepEqual(Collection.parse(JSON.parse(JSON.stringify(c.export()))), c.entries);
  for (const bad of [null, {}, { app: "karten-scanner", format: 1, entries: [{ id: "a", card: "b", count: -1 }] }]) assert.throws(() => Collection.parse(bad));
  assert.deepEqual(addDay({ "2026-12-25": { n: .03 } }, common), { "2026-12-25": { n: .03 }, "2026-12-26": { n: .04, r: .11 } });
  assert.deepEqual(addDay({}, null), {});
  assert.deepEqual(facts({ ...common, rarity: "Double rare", category: "Trainer" }).slice(0, 3), [["Seltenheit", "Doppelselten"], ["Ausführungen", "Normal\nReverse Holo"], ["Kartenart", "Trainer"]]);
  assert.equal(variants({ variants: { holo: true, normal: false } })[0].name, "Holo");
});

const { fullArt, labelOf, shineOf } = await import("../lib/foil.js");
test("Vollbild nur, wo Set und Seltenheit es sicher sagen", () => {
  const card = (id, rarity, official = 198) => { const [set, localId] = id.split(/-(?=[^-]+$)/); return fullArt({ id, localId, rarity, set: { id: set, cardCount: { official } } }); };
  assert.deepEqual([card("30th-c-021", "Keine", 30), card("sv01-227", "Ultra Selten"), card("sv01-206", "Selten, Illustration"), card("swsh12-172", "Ultra Selten", 195), card("swsh12tg-TG26", "Vollkunsttrainer", 30), card("swsh9-174", "Versteckt Selten", 172), card("SV4a-327", "Shiny Ultra Rare", 190)], Array(7).fill(true));
  assert.deepEqual([card("30th-c-022", "Keine", 30), card("sv01-019", "Doppelselten"), card("swsh11-056", "Holografisch Selten V", 196), card("xy1-2", "Ultra Selten", 146), card("sm1-35", "Ultra Selten", 149), card("ex7-97", "Ultra Selten", 109), card("svp-001", "Promo"), fullArt(null)], Array(8).fill(false));
});
test("Etikett am Etui", () => {
  const info = { id: "sv01-1", localId: "1", category: "Pokémon", rarity: "Selten", set: { id: "sv01", cardCount: { official: 198 } } }, say = (v, i = info) => { const l = labelOf(i, v); return l && `${l.text}/${l.tone}`; };
  assert.deepEqual([say({ type: "normal" }), say({ type: "holo" }), say({ type: "reverse" }), say({ type: "reverse", foil: "Pokéball" }), say({ type: "reverse", foil: "Meisterball" }), say({ type: "holo", foil: "Kosmos" }), say({ type: "holo", foil: "Gold" }), say({ type: "metal" }), say(undefined), say({ type: "holo" }, { ...info, rarity: "Selten, Illustration" }), say({ type: "reverse", foil: "Energie" }, { ...info, category: "Energie" })],
    ["Normal/normal", "Holo/holo", "Reverse Holo/reverse", "Pokéball/reverse", "Meisterball/reverse", "Kosmos/holo", "Gold/gold", "Metall/gold", null, "Vollbild/gold", "Energie/reverse"]);
});
const { place } = await import("../lib/tilt.js");
test("Finger auf der Karte bleibt zwischen 0 und 1", () => { const box = { left: 100, top: 50, width: 200, height: 280 }; assert.deepEqual([place(200, 190, box), place(0, 999, box)], [[.5, .5], [0, 1]]); });
test("Glanz: Bereich und Muster je Ausführung", () => {
  const info = { category: "Pokémon", rarity: "Selten" }, look = (i, v) => Object.values(shineOf(i, v)).join("/");
  assert.deepEqual([look(info, { type: "normal" }), look(info, { type: "holo" }), look(info, { type: "reverse", foil: "Pokéball" }), look(info, { type: "reverse", foil: "Meisterball" }), look({ ...info, rarity: "Selten, besondere Illustration" }, { type: "holo" }), look({ category: "Trainer", rarity: "Hyperselten" }, { type: "holo", foil: "Gold" }), look(info, undefined)],
    ["/", "bild/", "rahmen/pokeball", "rahmen/meisterball", "ganz/", "ganz/gold", "/"]);
});

const { finishOf, wheelOf, glitter, stampOf } = await import("../lib/shine.js"), { WHEEL, WHEEL_SIZE } = await import("../lib/wheel.js");
test("Ausführung aus der Messung", () => {
  const sv = { set: { id: "sv03" }, category: "Pokémon", variants_detailed: common.variants_detailed }, m = (pattern, match = .92, sharp = .6, wheel = .05) => ({ pattern, match, sharp, wheel });
  assert.deepEqual([4.8, 8, 2.1, 3.5].map(p => finishOf(m(p), sv)), ["flach", "flach", "flach", "flach"]); // ohne Zahnrad ist es nur Licht
  assert.deepEqual([finishOf(null, sv), finishOf(m(9.5, .78), sv), finishOf(m(1.5, .9, .1), sv), finishOf(m(1.6), { ...sv, set: { id: "xy9" } }), finishOf(m(1.6), { ...sv, category: "Energie" }), finishOf(m(1.4), { ...sv, variants_detailed: elfun.variants_detailed })], ["", "", "", "", "", ""]);
  assert.deepEqual([finishOf({ ...m(9, .64), wheel: .63 }, sv), finishOf({ ...m(9, .64), wheel: .05 }, sv), finishOf({ ...m(1.5), wheel: .22 }, sv), finishOf({ ...m(1.5), wheel: null }, sv), finishOf({ ...m(11, .77), wheel: 0 }, sv), finishOf(m(1.8), { ...sv, category: "Trainer" })], ["reverse", "", "", "", "", "flach"], "Zahnrad zählt auch bei Schatten, Lichtflecke allein nicht");
  const flat = Float32Array.from(WHEEL, (v, i) => i % 7 ? v / 50 + (i % WHEEL_SIZE[0]) / 100 : NaN); assert.equal(WHEEL.length, WHEEL_SIZE[0] * WHEEL_SIZE[1]);
  assert.ok(wheelOf(flat) > .8); assert.ok(Math.abs(wheelOf(flat.map((_, i) => Math.sin(i * 1.7)))) < .1); assert.equal(wheelOf(flat.map(() => NaN)), null);
  const rare = { variants_detailed: [{ type: "Holo", variantId: "h" }, { type: "Holo", foil: "Kosmos", variantId: "k" }, { type: "Reverse", variantId: "r" }] };
  assert.deepEqual(["flach", "reverse"].map(f => settledVariant(rare, f)), ["h", "r"]);
  assert.equal(settledVariant({ variants_detailed: [...rare.variants_detailed, { type: "Normal", variantId: "n" }] }, "flach"), null);
  assert.equal(settledVariant(elfun, "reverse"), null); // welches Ball-Muster, bleibt offen
  const balls = [{ type: "Holo", variantId: "h" }, { type: "Reverse", variantId: "r" }, { type: "Reverse", foil: "Pokéball", variantId: "p" }, { type: "Reverse", foil: "Meisterball", variantId: "m" }];
  assert.ok(settledVariant({ variants_detailed: balls }, "reverse", null, true) === "r" && settledVariant({ variants_detailed: balls }, "reverse") === null && settledVariant({ variants_detailed: balls }, "flach") === "h"); // mit Zahnrad die gewöhnliche
});
test("Sammlung: Messung gilt für genau ein Exemplar", () => {
  const c = new Collection(), a = c.add({ card: "x" }); c.add({ card: "x" });
  const r = c.judge(a.id, "x", "reverse", common); assert.deepEqual([r.variant, r.count, a.count, a.variant], ["r", 1, 1, null]);
  assert.equal(c.judge(a.id, "x", "flach", common).variant, "n"); assert.equal(c.judge(a.id, "x", "reverse", common), null); // Feststehendes bleibt
  c.add({ card: "x" }); assert.equal(c.judge(c.entries.at(-1).id, "x", "reverse", common).count, 2); assert.equal(c.count, 3);
  assert.equal(c.judge("weg", "y", "reverse", common), null); assert.equal(Collection.parse(c.export())[0].finish.length > 0, true);
});

test("Basis-Energie: doppelt gelesene und abgeschnittene Kopfzeile", () => {
  const at = (text, y, x) => ({ text, y, x });
  assert.equal(parse([at("Basis-Energie", .05, .1), at("ENERGIE", .05, .7), at("Basis--Energie", .11, .1), at("SVEDE 003", .94, .1)]).energy, true);
  assert.equal(parse([at("Basis-Energi", .04, .1), at("Basis--Energie", .1, .1)]).energy, true);
  assert.equal(parse([at("Doppel-Turbo-Energie", .1, .1), at("ENERGIE", .05, .7)]).energy, false);
});

test("Alte Karten: 1. Auflage bleibt offen statt einfach Normal", () => {
  for (const stamp of ["1. Auflage", "1st-edition"]) {
    const old = { variants_detailed: [{ type: "Normal", variantId: "n" }, { type: "Normal", stamp: [stamp], variantId: "e" }] };
    assert.equal(settledVariant(old), null); assert.equal(settledVariant(old, "normal"), null);
  }
  assert.equal(settledVariant({ variants_detailed: [{ type: "Normal", variantId: "n" }, { type: "Normal", stamp: ["pikachu"], variantId: "p" }] }), "n");
});

test("Zustand: Spanne und Befunde", () => {
  const side = o => ({ measurable: true, edges: [0, 0, 0, 0], corners: [0, 0, 0, 0], lost: 0, chip: 0, dirt: 0, light: 0, centering: { horizontal: .52, vertical: null }, ...o }), g = (a, b = {}) => Object.values(grade([side(a), side(b)])).join("-");
  assert.deepEqual([g({}), g({ lost: 5 }), g({}, { lost: 10 }), g({ dirt: 3 }), g({ lost: 27, chip: 13 }), g({ lost: 90, chip: 61 }), g({ lost: 500 })], ["NM-EX", "NM-EX", "EX-GD", "EX-GD", "LP-PL", "PL-PO", "PL-PO"]);
  const f = Object.fromEntries(findings(side({ chip: 13, dirt: 3 }), side({ edges: [.8, 0, 0, 0] })));
  assert.deepEqual(f, { Kanten: "Viele weiße Stellen", Ecken: "Kaum weiße Stellen", Oberfläche: "Farbe abgerissen, rund 13 mm²", Knicke: "Nicht geprüft", Sauberkeit: "Dunkle Flecken, rund 3 mm²", Zentrierung: "52/48 links/rechts" });
  assert.match(findings(side({ measurable: false, edges: [], corners: [], centering: null }), side({}))[0][1], /nur Rückseite/);
  assert.equal(inspect({ data: new Uint8ClampedArray(400 * 600 * 4).fill(90), width: 400, height: 600 }).problem, "suche");
});
/** Künstliche Karte mit Papierstruktur; der Knick wirft je nach Lichtseite einen anderen Schatten. */
function lit(side, bend) {
  const width = 1100, height = 1500, data = new Uint8ClampedArray(width * height * 4), noise = (x, y) => { const v = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return v - Math.floor(v); };
  for (let y = 0, p = 0; y < height; y++) for (let x = 0; x < width; x++, p += 4) {
    const u = (x - 100) / 900, v = (y - 120) / 1257; let c = [25, 25, 28];
    if (u >= 0 && u < 1 && v >= 0 && v < 1) { c = card(u, v); const d = u - 0.7 - (v - 0.7) * 0.15, light = 1 + side * ((noise(x >> 1, y >> 1) - 0.5) * 0.24 + (bend && v > 0.6 && v < 0.85 && Math.abs(d) < 0.004 ? 0.14 : 0)); c = c.map(k => k * light); }
    data.set([...c, 255], p);
  }
  return { data, width, height };
}
const card = (u, v) => Math.min(u, 1 - u) < 0.05 || Math.min(v, 1 - v) < 0.036 ? [230, 200, 60] : v > 0.12 && v < 0.5 && u > 0.1 && u < 0.9 ? [[200, 90, 80], [90, 160, 200], [120, 190, 110], [210, 170, 120]][((u * 9 | 0) * 7 + (v * 13 | 0) * 5) % 4] : v > 0.55 && v < 0.6 && (u * 40 | 0) % 3 ? [40, 40, 40] : [150, 180, 220];
test("Knicke: gefunden bei Licht von zwei Seiten, sonst nichts erfunden", () => {
  const reference = { width: 600, height: 825, data: new Uint8ClampedArray(600 * 825 * 4) }; for (let i = 0; i < 600 * 825; i++) reference.data.set([...card((i % 600 + .5) / 600, ((i / 600 | 0) + .5) / 825), 255], i * 4);
  const bent = creases(lit(1, true), lit(-1, true), reference); assert.ok(bent.lines?.length >= 1 && bent.lines[0] > 12 && bent.lines[0] < 30, JSON.stringify([bent.problem, bent.lines]));
  assert.deepEqual(creases(lit(1, false), lit(-1, false), reference).lines, []);
  assert.equal(creases(lit(1, true), lit(1, true), reference).problem, "licht");
  const plain = { measurable: true, edges: [0], corners: [0], lost: 0, chip: 0, dirt: 0, light: 0 };
  assert.deepEqual([grade([plain], [20]), grade([plain], [])], [{ best: "GD", worst: "LP" }, { best: "NM", worst: "EX" }]);
});
test("Zustand: warmes Licht macht weißes Papier nicht gelb", () => {
  const original = new Uint8ClampedArray(60000 * 4).map((_, i) => [200, 180, 160, 255][i % 4]), photo = new Uint8ClampedArray(original.length).map((_, i) => [200, 162, 104, 255][i % 4]);
  photo.set([240, 216, 156, 255], 0); balance(photo, original); // Papier unter der Lampe
  assert.ok(Math.max(...photo.slice(0, 3)) - Math.min(...photo.slice(0, 3)) < 4, String(photo.slice(0, 3)));
});
test("Zustand gilt für genau ein Exemplar und übersteht die Sicherung", () => {
  const c = new Collection(), a = c.add({ card: "x" }); c.add({ card: "x" });
  const e = c.checked(a.id, { best: "EX", worst: "GD" }, 5); assert.deepEqual([e.count, e.condition, a.count, a.condition], [1, "GD", 1, ""]);
  c.add({ card: "x" }); assert.deepEqual([a.count, e.count], [2, 1]);
  c.more(e.id); assert.deepEqual([c.count, c.entries.length, e.count, c.entries.filter(x => x.check).length], [4, 2, 1, 1]);
  assert.deepEqual(Collection.parse(c.export()).find(x => x.id === e.id).check, { best: "EX", worst: "GD", at: 5 });
  assert.equal(Collection.parse({ ...c.export(), entries: [{ ...e, check: { best: "<b>", worst: "GD", at: 1 } }] })[0].check, undefined);
});

/** Nachgebautes GitHub: leerer Speicherort, Prüfsummen, Verlauf, Ausfälle. */
function hub() {
  const commits = [], answer = (status, body) => new Response(typeof body === "string" ? body : JSON.stringify(body), { status }), h = { commits, private: true, fail: null, calls: 0 };
  h.request = async (url, o) => {
    h.calls++; const path = new URL(url).pathname.replace("/repos/a/b", ""), ref = new URL(url).searchParams.get("ref"), last = commits.at(-1);
    if (h.fail === "netz") throw new TypeError("Load failed");
    if (o.headers.Authorization !== "Bearer github_pat_x") return answer(401, {});
    if (path === "") return answer(200, { private: h.private });
    if (path === "/contents") return last ? answer(200, [{ name: "README.md", sha: "r" }, { name: "sammlung.json", sha: last.blob }]) : answer(404, {});
    if (path === "/commits") return answer(200, [...commits].reverse().map((c, i) => ({ sha: `c${commits.length - 1 - i}`, commit: { message: c.message, committer: { date: "2026-12-28T10:00:00Z" } } })));
    if (o.method === "PUT") {
      const b = JSON.parse(o.body); if ((b.sha ?? null) !== (last?.blob ?? null)) return answer(409, {});
      const text = Buffer.from(b.content, "base64").toString(); commits.push({ text, message: b.message, blob: await checksum(text) });
      if (h.fail === "antwort") { h.fail = null; throw new TypeError("Load failed"); }
      return answer(201, {});
    }
    if (path.startsWith("/git/blobs/")) { const c = commits.find(c => c.blob === path.slice(11)); return c ? answer(200, c.text) : answer(404, {}); }
    return answer(200, (ref ? commits[+ref.slice(1)] : last).text);
  };
  return h;
}
function device(h, entries = []) {
  let saved = null; const d = { collection: new Collection(entries) };
  d.cloud = new Cloud({ store: { get: () => saved, set: v => { saved = v && structuredClone(v); } }, entries: () => d.collection.entries, replace: e => { d.collection = new Collection(e); }, name: id => id.toUpperCase(), lost: () => !!d.lost, request: h.request, wait: 1e6 });
  return d;
}
test("GitHub: sichern, Verlauf, Funkloch und zwei Geräte ohne Verlust", async () => {
  assert.equal(await checksum("hallo\n"), createHash("sha1").update("blob 6\0hallo\n").digest("hex"));
  const h = hub(), one = device(h), two = device(h), card = (c, at) => ({ card: c, language: "de", at });
  const first = one.collection.add(card("base1-4", 1)); one.collection.add(card("neo4-39", 2)); one.collection.checked(first.id, { best: "NM", worst: "EX" }, 5);
  assert.equal(write(read(write(one.collection.entries))), write(one.collection.entries), "gleicher Text nach dem Zurücklesen");
  await one.cloud.connect("a/b", " github_pat_x\n"); assert.equal(one.cloud.state, "gut"); assert.match(h.commits[0].message, /^\+2 Karten: BASE1-4, NEO4-39\n\n- BASE1-4 \(base1-4\): nicht vorhanden → 1× de, Ausführung offen, EX/);
  assert.ok(!h.commits[0].text.includes("github_pat")); await one.cloud.sync(); assert.equal(h.commits.length, 1, "ohne Änderung kein neuer Stand");

  await two.cloud.connect("a/b", "github_pat_x"); assert.equal(two.collection.count, 2, "leeres Gerät holt die Sammlung");
  h.fail = "netz"; one.collection.add(card("neo4-39", 3)); assert.equal(await one.cloud.sync(), false); assert.equal(one.cloud.state, "offline");
  h.fail = "antwort"; await one.cloud.sync(); assert.equal(h.commits.length, 2); await one.cloud.sync(); assert.deepEqual([one.cloud.state, h.commits.length, one.cloud.conflict], ["gut", 2, null], "verlorene Antwort ist kein Streit");
  await two.cloud.sync(); assert.equal(two.collection.count, 3, "unverändertes Gerät zieht nach");

  one.collection.add(card("sv1-1", 6)); await one.cloud.sync(); two.collection.add(card("sv1-2", 7)); assert.equal(await two.cloud.sync(), true);
  assert.deepEqual([two.cloud.state, two.cloud.conflict, two.collection.count, h.commits.length], ["gut", null, 5, 4], "beide geändert: von selbst zusammengelegt"); assert.ok(["sv1-1", "sv1-2"].every(c => h.commits.at(-1).text.includes(c)));
  one.collection.add(card("sv1-3", 8)); await one.cloud.sync(); two.collection = new Collection(); assert.equal(await two.cloud.sync(), false); assert.deepEqual([two.cloud.state, two.cloud.conflict.count], ["streit", 6], "hier geleert, dort geändert: nachfragen");
  assert.equal(await two.cloud.decide("github"), true); assert.equal(two.collection.count, 6);

  const versions = await two.cloud.history(); assert.equal(versions.length, h.commits.length); await two.cloud.restore(await two.cloud.version(versions.at(-1).sha)); assert.equal(two.collection.count, 2); assert.equal(h.commits.at(-1).text, h.commits[0].text);
  for (const d of [one, two]) d.cloud.disconnect(); assert.equal(one.cloud.connected, false);
});
test("GitHub: eine leere Sicherung fragt nicht nach und verdrängt keine Karten", async () => {
  const h = hub(), empty = device(h), full = device(h, [{ id: "a", card: "base1-4", count: 2, added: 1 }]);
  await empty.cloud.connect("a/b", "github_pat_x"); await full.cloud.connect("a/b", "github_pat_x");
  assert.deepEqual([full.cloud.state, full.collection.count, read(h.commits.at(-1).text)[0].count], ["gut", 2, 2]);
  await empty.cloud.sync(); assert.equal(empty.collection.count, 2); for (const d of [empty, full]) d.cloud.disconnect();
});
test("GitHub: öffentlicher Speicherort, falscher Schlüssel und unlesbare Sammlung", async () => {
  const h = hub(), d = device(h, [{ id: "a", card: "base1-4", count: 1, added: 1 }]);
  await assert.rejects(d.cloud.connect("a/b", "ghp_x"), /kein passender/); await assert.rejects(d.cloud.connect("a/b", "github_pat_y"), /ungültig/);
  h.private = false; await assert.rejects(d.cloud.connect("a/b", "github_pat_x"), /öffentlich/); assert.equal(d.cloud.connected, false);
  h.private = true; d.collection = { entries: null }; await d.cloud.connect("a/b", "github_pat_x"); assert.deepEqual([d.cloud.state, h.commits.length], ["fehler", 0]); d.cloud.disconnect();
});

test("Sprache: gelesener Text entscheidet, sonst ist sie sichtbar nur angenommen", () => {
  const cards = [["sv01-013", { de: "Felori", en: "Sprigatito", es: "Sprigatito", it: "Sprigatito", pt: "Sprigatito", fr: "Poussacha" }], ["x-1", { de: "Xatu", en: "Xatu", fr: "Xatu", es: "Xatu", it: "Xatu", pt: "Xatu" }]].map(([id, names]) => ({ id, names, set: { abbreviation: "SVI" } }));
  const say = (card, lines, body = [], habit = {}) => { const r = tongue(parse(lines.map(([text, y]) => ({ text, y, confidence: 1 })), body.map(text => ({ text, y: 0.6 }))), card, habit); return r.language + (r.guessed ? "?" : ""); };
  const foot = "SVI ES 013/198";
  assert.equal(say(cards[0], [["Felori", 0.05], ["KP 70", 0.05], [foot, 0.96]]), "de", "verlesenes Kürzel überstimmt den Namen nicht");
  assert.equal(say(cards[0], [["Felo", 0.05], ["KP 70", 0.05], [foot, 0.96]], ["Dieses Pokémon hat einen Rückzugskosten-Aufschlag für deine Gegner"]), "de");
  assert.equal(say(cards[1], [["Xatu", 0.05], ["o 110", 0.05]]), "de?", "ein einzelner Buchstabe ist kein Beleg");
  assert.equal(say(cards[1], [["Xatu", 0.05]], [], { en: 200 }), "en?", "ohne Beleg wie die übrigen Karten");
  assert.equal(say(cards[1], [["Xatu", 0.05]], ["Wirf eine Münze. Bei Kopf ist das Aktive Pokémon deines Gegners jetzt schläfrig."], { en: 200 }), "de");
  assert.equal(say(cards[1], [["Xatu", 0.05]], ["Flip a coin. If heads, your opponent's Active Pokémon is now Asleep."]), "en");
  assert.equal(say(cards[1], [["Xatu", 0.05]], ["Lance une pièce. Si c'est face, le Pokémon Actif de votre adversaire est maintenant Endormi."]), "fr");
  assert.equal(say(cards[1], [["Xatu", 0.05]], ["Lanza 1 moneda. Si sale cara, el Pokémon Activo de tu rival pasa a estar Dormido."]), "es");
  assert.equal(say(cards[1], [["Xatu", 0.05]], ["Lancia una moneta. Se esce testa, il Pokémon attivo del tuo avversario viene addormentato."]), "it");
  assert.equal(say(cards[1], [["Xatu", 0.05]], ["Jogue uma moeda. Se sair cara, o Pokémon Ativo do seu oponente agora está Adormecido."]), "pt");
});
test("Doppelt geführte Karte zählt für den Eintrag mit den meisten Sprachen", () => {
  const catalog = { sets: [["pl3", "Eins", "intl", "pl", 147, "SV", 2009], ["pl4", "Zwei", "intl", "pl", 99, "AR", 2009]], cards: [[0, "AR8", 80, { Arceus: "fr" }], [1, "AR8", 80, { Arceus: "de,en" }]] }, own = new Matcher(catalog);
  const r = own.recognize(parse([["Arceus", 0.05], ["PV 80", 0.05], ["AR8", 0.96]].map(([text, y]) => ({ text, y, confidence: 1 }))));
  assert.deepEqual(r.matches.map(m => [m.card.id, m.language]), [["pl4-AR8", "fr"]]);
});
test("Angenommene Sprache: eigener Eintrag bis zur Bestätigung, zählt nicht als Gewohnheit", () => {
  const c = new Collection(), a = c.add({ card: "x", language: "de" }), b = c.add({ card: "x", language: "de", guess: true }); assert.equal(c.entries.length, 2); assert.deepEqual(c.spoken, { de: 1 });
  const back = read(write(c.entries)); assert.deepEqual(back.map(e => !!e.guess).sort(), [false, true]);
  c.confirmLanguages([a.id, b.id]); assert.deepEqual([c.entries.length, c.count, c.spoken], [1, 2, { de: 2 }]);
});
test("GitHub: Verlorener Gerätespeicher leert die Sicherung nie, absichtliches Löschen schon", async () => {
  const h = hub(), d = device(h, [{ id: "a", card: "base1-4", count: 3, added: 1 }]);
  await d.cloud.connect("a/b", "github_pat_x"); d.collection = new Collection(); d.lost = true;
  assert.equal(await d.cloud.sync(), true); assert.deepEqual([d.collection.count, h.commits.length], [3, 1], "nur die Verbindung hat überlebt: Karten kommen zurück");
  d.lost = false; d.collection = new Collection(); await d.cloud.sync(); assert.equal(read(h.commits.at(-1).text).length, 0); d.cloud.disconnect();
});
test("GitHub: beschädigte Datei blockiert das Zurückholen nicht", async () => {
  const h = hub(), full = device(h, [{ id: "a", card: "base1-4", count: 3, added: 1 }]); await full.cloud.connect("a/b", "github_pat_x");
  const spoil = async text => h.commits.push({ text, message: "x", blob: await checksum(text) });
  await spoil('{"app":"karten-sc'); const fresh = device(h); await fresh.cloud.connect("a/b", "github_pat_x");
  assert.deepEqual([fresh.cloud.state, fresh.collection.count, h.commits.length], ["fehler", 0, 2]); assert.match(fresh.cloud.error, /beschädigt/); assert.ok(fresh.cloud.broken);
  await fresh.cloud.restore(await fresh.cloud.version("c0")); assert.deepEqual([fresh.cloud.state, fresh.collection.count, h.commits.length], ["gut", 3, 3]);
  await spoil('{"app":"etwas anderes"}'); full.collection.add({ card: "base1-5" }); assert.equal(await full.cloud.sync(), false); assert.equal(h.commits.length, 4, "nicht ungefragt überschrieben");
  assert.equal(await full.cloud.repair(), true); assert.equal(read(h.commits.at(-1).text).length, 2);
  full.collection = { entries: null }; const restored = full.cloud.replace; full.cloud.replace = e => { restored(e); }; await full.cloud.sync(); assert.equal(full.cloud.state, "fehler"); // Speicher des Geräts unlesbar
  await full.cloud.restore(await full.cloud.version("c4")); assert.deepEqual([full.cloud.state, full.collection.count], ["gut", 4]); for (const d of [fresh, full]) d.cloud.disconnect();
});
test("GitHub: Zwei Geräte zusammenlegen verliert und verdoppelt nichts", async () => {
  const h = hub(), one = device(h, [{ id: "a", card: "base1-4", language: "de", count: 2, added: 1 }, { id: "b", card: "base1-5", count: 1, added: 1 }, { id: "c", card: "base1-6", count: 1, added: 1 }]), two = device(h);
  await one.cloud.connect("a/b", "github_pat_x"); await two.cloud.connect("a/b", "github_pat_x");
  one.collection.setCount("a", 3); one.collection.setCount("b", 0); one.collection.add({ card: "neu-1" }); await one.cloud.sync();
  two.collection.setCount("a", 5); two.collection.change("c", { condition: "NM" }); two.collection.add({ card: "neu-2" }); assert.equal(await two.cloud.sync(), true); const now = Object.fromEntries(two.collection.entries.map(e => [e.card, `${e.count}${e.condition}`]));
  assert.deepEqual(now, { "base1-4": "6", "base1-6": "1NM", "neu-1": "1", "neu-2": "1" }, "2 + 1 + 3 Exemplare, b bleibt gelöscht");
  assert.equal(await one.cloud.sync(), true); assert.equal(one.collection.count, 9);
  // Neues Gerät, auf dem vor dem Verbinden schon gescannt wurde: kein gemeinsamer Stand
  const three = device(h, read(write([{ id: "z", card: "base1-4", language: "de", count: 1, added: 9 }]))); await three.cloud.connect("a/b", "github_pat_x"); assert.equal(three.cloud.state, "streit"); assert.equal(await three.cloud.decide("beide"), true);
  assert.equal(three.collection.count, 10); assert.equal(three.collection.entries.find(e => e.card === "base1-4").count, 7);
  for (const d of [one, two, three]) d.cloud.disconnect();
  assert.deepEqual(merge([], [{ id: "a", card: "x", count: 1, added: 1 }], [{ id: "a", card: "x", count: 1, added: 1 }]), [], "hier gelöscht, dort unverändert");
});

test("Kartenständer: rutscht dieselbe Karte noch einmal darüber, zählt sie, verrutscht sie nur, nicht", () => {
  const card = { id: "base5-20", local: "20" }, fake = { recognize: () => ({ kind: "confident", settled: true, margin: 1, matches: [{ card, nameSimilarity: 1 }] }) };
  const evidence = { numbers: [{ number: "20", total: "82" }], names: [], codes: [], languageHints: [] }, picture = v => ({ x: .5, y: .5, area: 1, hash: [0, 0], cells: Array.from({ length: 40 }, (_, i) => (i % 2 ? 1 : -1) * v) });
  const run = (stand, middle, end = 1) => {
    const e = new ScanEngine(fake, { stand }); let t = 0; const lie = (v = 1) => { for (let i = 0; i < 12; i++) if (e.observe(t += .07, { ...picture(v), moving: false })) return e.finishedReading(evidence)?.type; return null; };
    const first = lie(); for (const v of middle) e.observe(t += .07, { ...picture(v), moving: true }); return [first, lie(end)];
  };
  assert.deepEqual(run(true, [.4, 0, 0, .5]), ["accepted", "accepted"]); // Unterschied bis 1,0
  assert.deepEqual(run(true, [.5, .4, .4, .5]), ["accepted", "same"]); // Unterschied bis 0,6
  assert.deepEqual(run(false, [.4, 0, 0, .5]), ["accepted", "same"]);
  assert.deepEqual(run(true, [.5, .34, .5]), ["accepted", "accepted"], "kleiner Ausschlag, danach wieder wie vorher: nachgerutscht"); // Unterschied bis 0,66
  assert.deepEqual(run(true, [.5, .34, .5], .5), ["accepted", "same"], "bleibt verändert: nur verrutscht");
  const held = middle => { // Danach stellt sich der Ausschnitt nach: Dieselbe Karte sieht jetzt anders aus
    const e = new ScanEngine(fake, { stand: true }); let t = 0; const lie = v => { for (let i = 0; i < 12; i++) if (e.observe(t += .07, { ...picture(v), moving: false })) return e.finishedReading(evidence)?.type; return null; };
    lie(1); for (const v of middle) e.observe(t += .07, { ...picture(v), moving: true }); e.reframe(picture(1).cells, picture(.2).cells); e.observe(t += .07, { ...picture(.2), moving: true }); return lie(.2);
  };
  assert.equal(held([.9]), "same", "Ausschnitt nachgestellt: keine neue Karte");
  assert.equal(held([.6, .34, .6]), "accepted", "vorher ist eine gleiche Karte nachgerutscht"); assert.equal(held([.4, 0, .4]), "accepted");
});

test("Schutz: nach Preis, offene Ausführung mit Hinweis, ohne Preis keine Empfehlung", () => {
  const p = (value, top = null, limits) => protection({ value, top }, limits).level;
  assert.deepEqual([p(.99), p(1), p(9.99), p(10), p(.5, 12), p(null), p(3, null, { sleeve: 5, toploader: 20, premium: 50 }), p(99.99), p(100), p(50, null, { sleeve: 5, toploader: 20, premium: 50 })], ["ohne", "huelle", "huelle", "toploader", "ohne", null, "ohne", "toploader", "premium", "premium"]);
  assert.deepEqual([[7.74, 121], [7.74, 8], [12, null], [null, null]].map(([value, top]) => guardText(protection({ value, top }))), ["Sleeve, evtl. mehr", "Sleeve", "Sleeve + Toploader", null]);
  const holo = { ...LIMITS, holo: true }, say = (value, shiny, top = null, limits = holo) => guardText(protection({ value, top }, limits, shiny));
  assert.deepEqual([say(.1, true), say(.1, false), say(null, true), say(null, false), say(.1, null), say(3, null), say(12, true), say(.1, null, 12), say(.1, true, null, LIMITS)], ["Sleeve", "Kein Schutz", "Sleeve", null, "Kein Schutz, evtl. mehr", "Sleeve", "Sleeve + Toploader", "Kein Schutz, evtl. mehr", "Kein Schutz"]);
  const both = { variants: { normal: true, reverse: true } }; assert.deepEqual(["normal", "reverse"].map(variant => shinyOf(both, { variant })).concat(shinyOf(both, {}), shinyOf(both, { finish: "flach" }), shinyOf(both, { finish: "glanz" }), shinyOf({ variants: { holo: true } }, {}), shinyOf(null, {})), [false, true, null, false, true, true, null]);
  assert.deepEqual([withLimit({}, "toploader", 200), withLimit({}, "premium", .5), withLimit({ sleeve: 2 }, "sleeve", NaN)].map(l => Object.values(l)), [[1, 200, 200], [.5, .5, .5], [2, 10, 100]]);
});

test("Licht: geht im Dunkeln an, bei Spiegelung und Stillstand aus, blinkt nicht", async () => {
  const { brightness, Light } = await import("../lib/light.js"), l = new Light(), run = (from, to, value, card, moving) => { const out = []; for (let t = from; t < to; t += .1) { const r = l.update(t, value, card, moving); if (r) out.push(r); } return out; };
  const dark = { top: 109, glare: 0 }, good = { top: 170, glare: 0 }, glare = { top: 255, glare: .1 };
  assert.deepEqual(run(0, 5, good, true, true), []); assert.deepEqual(run(5, 10, dark, false, true), [], "leerer dunkler Tisch");
  assert.deepEqual(run(10, 12, dark, true, true), ["an"]); assert.deepEqual(run(12, 70, good, true, false), ["ruhe"]); assert.deepEqual(run(70, 90, dark, true, false), [], "bleibt aus, bis sich etwas bewegt");
  assert.deepEqual(run(90, 92, dark, true, true), ["an"]); assert.deepEqual(run(92, 94, glare, true, true), ["spiegelt"]); assert.deepEqual(run(94, 120, dark, true, true), [], "Pause nach Spiegelung");
  const data = new Uint8ClampedArray(40 * 40 * 4).fill(60); for (let i = 0; i < 40 * 40 * .1; i++) data.fill(200, i * 4, i * 4 + 3); assert.equal(brightness({ data, width: 40 }, { x: 0, y: 0, w: 40, h: 40 }).top, 200);
});

test("Scans: Zeitpunkt und Prüfcode je Exemplar, Korrekturen treffen genau dieses", () => {
  const T = Date.UTC(2026, 11, 31, 13, 5), c = new Collection(), id = "sv01-013", add = n => c.add({ card: id, language: "de", at: T + n * 1000 }).id;
  const [a, b, d] = [1, 2, 3].map(add); assert.equal(a, d); let e = c.get(a); assert.deepEqual(e.scans.map(s => readScan(id, s).at), [1, 2, 3].map(n => T + n * 1000));
  assert.ok(e.scans.every(s => readScan(id, s).valid)); assert.ok(!readScan("sv01-014", e.scans[0]).valid, "andere Karte"); assert.ok(!readScan(id, stampScan(id, T).replace(/^./, "n")).valid, "anderer Zeitpunkt");
  const mid = c.setVariant(b, id, T + 2000, "reverse"); assert.deepEqual([mid.count, readScan(id, mid.scans[0]).at, c.get(a).count], [1, T + 2000, 2]);
  assert.equal(c.holding(a, id, T + 2000), mid, "trotz alter Kennung das richtige Exemplar"); c.remove(a, id, T + 2000); assert.deepEqual([c.count, c.entries.some(e => e.variant === "reverse")], [2, false]);
  c.setCount(a, 1); assert.equal(c.get(a).scans.length, 1); c.more(a); assert.deepEqual([c.get(a).count, c.get(a).scans.length], [2, 1], "von Hand dazu: ohne Zeitpunkt");
  const back = read(write(c.entries)); assert.deepEqual(back, c.entries.map(e => ({ ...e }))); // übersteht Sichern und Laden
  const [old] = Collection.parse({ app: "karten-scanner", format: 1, entries: [{ id: "x", card: id, count: 2, added: T }] }); assert.deepEqual(old.scans, [stampScan(id, T)], "ältere Einträge: der letzte Scan ist bekannt");
});
test("Scans: Zwei Geräte zusammenlegen zählt denselben Scan nur einmal", () => {
  const T = 1798700000000, id = "sv01-013", one = (key, at, more = {}) => ({ id: key, card: id, language: "de", finish: "", variant: "n", condition: "", count: 1, added: at, scans: [stampScan(id, at)], ...more });
  assert.deepEqual(merge([one("a", T)], [one("b", T)]).map(e => e.count), [1]); assert.deepEqual(merge([one("a", T)], [one("b", T + 1)]).map(e => [e.count, e.scans.length]), [[2, 2]]);
  const base = [one("a", T)], mine = [one("a", T + 5, { count: 2, scans: [stampScan(id, T), stampScan(id, T + 5)] })], other = [one("a", T + 9, { count: 2, scans: [stampScan(id, T), stampScan(id, T + 9)] })];
  assert.deepEqual(merge(mine, other, base).map(e => [e.count, e.scans]), [[3, [T, T + 5, T + 9].map(t => stampScan(id, t))]]);
  assert.deepEqual(merge([], other, base).map(e => [e.count, e.scans]), [[1, [stampScan(id, T + 9)]]], "hier gelöscht, dort dazu");
});
test("Preis: Ausreißer im Trend zählen nicht, normale Schwankungen bleiben", () => {
  assert.deepEqual([[.02, .52, 1.97], [.02, 39.26, 110.06], [24.83, 23.85, 21.37], [3, 2, 9], [40, 2, 3], [.02, .3, .4], [5, null, 1], [null, 2, 2]].map(v => plausible(...v)), [.52, 39.26, 23.85, 3, 3, .02, 5, null]);
});
test("Sammlungssuche: mehrere Wörter dürfen an verschiedenen Stellen passen", () => {
  const f = ["knogga", "dschungel", "4264", "normal"]; const fit = (...w) => fitsWords(w, f, "42");
  assert.deepEqual([fit("knogga", "dschungel"), fit("knogga", "42"), fit("knogga", "2"), fit("knogga", "fossil"), fit("4264"), fit("42"), fit("knogga", "4264")], [true, true, false, false, true, true, true]);
});
test("Sammlung: Löschen lässt sich zurücknehmen", () => {
  const c = new Collection(), e = c.add({ card: "base5-20", language: "de" }); c.setCount(e.id, 3);
  const copy = structuredClone(e); c.setCount(e.id, 2); c.putBack(copy, 1); assert.equal(c.count, 3); c.setCount(e.id, 0); assert.equal(c.entries.length, 0);
  c.add({ card: "base5-20", language: "de", at: Date.now() + 9 }); c.putBack(copy, 3); assert.deepEqual([c.entries.length, c.count], [1, 4], "wird mit neu gescannter Karte zusammengelegt");
});

test("Stapel: Text der oberen Karte zählt, auch wenn die Nummer der Karte darunter hervorschaut", () => {
  const e = parse([["BASIS", .04], ["Flattutu", .06], ["KP40", .07], ["SVIDE", .89], ["101/198", .9], ["©2023 Pokémon/Nintendo/Creatures/GAME FREAK", .91], ["PALDE", .94], ["058/193", .94]].map(([text, y]) => ({ text, y, confidence: 1 })));
  const r = matcher.recognize(e); assert.equal(r.kind, "confident"); assert.equal(r.matches[0].card.id, "sv01-101");
});

test("Kartenständer: zu schnell weitergeschobene Karte geht nicht verloren, verstellter Ausschnitt zählt nicht doppelt", () => {
  const picture = n => ({ x: .5, y: .5, area: 1, hash: [n * 7919, n * 104729], cells: Array.from({ length: 72 }, (_, i) => Math.sin(i * n) * 1.4) });
  const e = new ScanEngine(matcher, { stand: true, fastAccept: true }); let t = 0; const out = [];
  const until = (card, test) => { for (let i = 0; i < 30; i++) if (e.observe(t += .07, { ...card, moving: false }) === test) return; };
  const put = (n, c) => { until(picture(n), true); const r = e.finishedReading(parse(c.lines)); if (r) out.push(r.type + r.matches[0].card.id); const m = e.takeMissed(); if (m) out.push("nachgeholt " + m.outcome.type + m.outcome.matches[0].card.id + m.tag); };
  put(1, glurak); until(picture(2), true); e.observe(t += .07, { ...picture(3), moving: true });
  assert.equal(e.finishedReading(parse(bisasam.lines), "Bild"), null); put(3, glurak);
  assert.equal(out.length, 3, out.join()); assert.match(out[2], /nachgeholt acceptedsv03\.5-001Bild|nachgeholt accepted.*Bild/);
  e.hold(); e.observe(t += .07, { ...picture(5), moving: true }); until(picture(5), true); assert.equal(e.finishedReading(parse(glurak.lines)).type, "same");
  until(picture(6), true); e.observe(t += .07, { ...picture(7), moving: true }); e.finishedReading(parse(glurak.lines), "Bild"); put(7, bisasam); assert.equal(out.length, 4, "verrutschte Karte wird nicht nachgeholt");
});

test("Kartenständer: zwei gleiche Karten, die erste zu schnell weitergeschoben: beide zählen", () => {
  const picture = v => ({ x: .5, y: .5, area: 1, hash: [0, 0], cells: Array.from({ length: 72 }, (_, i) => (i % 2 ? 1 : -1) * v) });
  const run = (first, middle, [end, last] = [1, glurak]) => {
    const e = new ScanEngine(matcher, { stand: true, fastAccept: true }), out = []; let t = 0;
    const until = v => { for (let i = 0; i < 30; i++) if (e.observe(t += .07, { ...picture(v), moving: false })) return; }, move = vs => { for (const v of vs) e.observe(t += .07, { ...picture(v), moving: true }); };
    const read = (c, tag) => { const r = e.finishedReading(parse(c.lines), tag); if (r) out.push(r.type); for (let m; (m = e.takeMissed());) out.push(`${m.outcome.type} nachgeholt${m.outcome.repeats ? " doppelt" : ""}`); };
    until(-1); read(first); move(first === glurak ? [-.2, .4, -.4] : [-.2, .2]); until(1); move([middle[0]]); read(glurak, "Bild"); move(middle.slice(1)); until(end); read(last); return out;
  };
  assert.deepEqual(run(bisasam, [.4, 0, .4]), ["accepted", "accepted", "accepted nachgeholt doppelt"]);
  assert.deepEqual(run(bisasam, [.5, .6, .8]), ["accepted", "accepted"], "nur verrutscht");
  assert.deepEqual(run(glurak, [.4, 0], [-.1, bisasam]), ["accepted", "accepted", "accepted nachgeholt doppelt"], "die zweite von zwei gleichen wird zu früh weitergeschoben");
});

test("Kartenständer: wird die vorige Karte noch gelesen, während die nächste schon liegt, merkt es die App", () => {
  const picture = v => ({ x: .5, y: .5, area: 1, hash: [0, 0], cells: Array.from({ length: 72 }, (_, i) => (i % 2 ? 1 : -1) * v) }), e = new ScanEngine(matcher, { stand: true, fastAccept: true }); let t = 0;
  const rest = v => { let asked = false; for (let i = 0; i < 12; i++) asked = e.observe(t += .07, { ...picture(v), moving: false }) || asked; return asked; };
  assert.ok(rest(1)); assert.equal(e.overtaken, false); e.observe(t += .07, { ...picture(-1), moving: true });
  assert.equal(rest(-1), false, "die nächste muss warten"); assert.equal(e.overtaken, true);
  e.finishedReading(parse(glurak.lines)); assert.equal(e.overtaken, false); assert.ok(rest(-1), "jetzt ist sie dran");
});

test("Kartenständer: nächste Karte hängt auf halber Höhe, die vorige zählt nicht doppelt", () => {
  const card = matcher.byID.get("sv03-048"), other = matcher.byID.get("sv03-059"), fake = { recognize: e => ({ kind: "confident", settled: true, margin: 1, matches: [{ card: e.names[0] === "Schligdri" ? other : card, nameSimilarity: 1 }] }) };
  const read = (name, n) => ({ numbers: n ? [{ number: n, total: "197" }] : [], names: [name], codes: [], languageHints: [] }), picture = v => ({ x: .5, y: .5, area: 1, hash: [0, 0], cells: Array.from({ length: 72 }, (_, i) => (i % 2 ? 1 : -1) * v) });
  const run = (...steps) => {
    const e = new ScanEngine(fake, { stand: true, fastAccept: true }), out = []; let t = 0;
    for (const [v, evidence, frames] of steps) {
      for (const m of [.1, -.3, v]) e.observe(t += .07, { ...picture(m), moving: true });
      for (let i = 0, n = 0; i < 40 && n < frames; i++) if (e.observe(t += .07, { ...picture(v), moving: false })) { n++; const r = e.finishedReading(evidence); if (r) { out.push(r.type + r.matches[0].card.id.slice(-3)); break; } }
      for (let m; (m = e.takeMissed());) out.push(`${m.outcome.type}${m.outcome.matches[0].card.id.slice(-3)} nachgeholt`);
    }
    return out;
  };
  const first = [1, read("Bamelin", "48"), 1];
  assert.deepEqual(run(first, [.9, read("Bamelin"), 9]), ["accepted048", "review048"], "bleibt sie liegen, wird nachgefragt");
  assert.deepEqual(run(first, [.9, read("Bamelin", "48"), 1]), ["accepted048", "accepted048"], "echtes zweites Exemplar");
  const out = run(first, [.9, read("Bamelin"), 2], [-1, read("Schligdri", "59"), 1]); assert.deepEqual(out.filter(x => x.startsWith("accepted")), ["accepted048", "accepted059"], out.join());
});

test("Ausrichtung: Ohne bestätigte Karte bleibt alles, wie es ist", async () => {
  const { findByText, guesses } = await import("../lib/locate.js"), scene = { width: 1800, height: 3200, first: { x: 0, y: 1000, w: 1200, h: 1700 } };
  const extent = { top: .05, bottom: .97, left: .05, right: .95, headLeft: .05, headRight: .9 };
  assert.ok(Math.abs(guesses(extent, { x: 0, y: 0, w: 630, h: 880 })[0].w - 630) < 1); let probes = 0;
  const run = (score, name) => findByText(scene, { probe: async () => (probes++, { lines: [], extent }), align: async quad => ({ quad, score, row: 1 }), rows: () => name ? [1] : [], card: () => ({ name: "Pii" }), recognize: () => null });
  assert.equal(await run(.9, false), null); assert.equal(await run(.3, true), null); assert.equal((await run(.9, true)).name, "Pii");
});

test("Testmodus: Verlauf mit Zeit und Zusammenfassung", async () => {
  const { summary, TestLog } = await import("../lib/testlog.js"); let t = 0; const log = new TestLog(null, () => t); t = 61500; log.add("Licht", "an");
  assert.deepEqual(log.lines, ["01:01.5 Licht      an"]); for (let i = 0; i < 4005; i++) log.add("x", ""); assert.deepEqual([log.lines.length, log.dropped], [4000, 6]);
  assert.equal(new TestLog(JSON.parse(JSON.stringify(log.export()))).lines.length, 4000);
  const a = { card: "a", total: 500, attempts: 1 }, text = summary([{ card: null, reason: "Kein Text", total: 900, attempts: 5 }, { ...a, verdict: "richtig" }, a], id => id.toUpperCase(), 4).join("\n");
  for (const part of ["Eingelegt 4 · gescannt 3 · erkannt 2 · zur Prüfung 1 · Unterschied -1", "1× Kein Text", "#1 und #2 A", "2× a A", "längste 900 ms"]) assert.ok(text.includes(part), part);
});

test("Lampe spiegelt auf dem Namen", () => { // Protokoll 5.7, Scan 3 und 12
  const foot = L("©2023 Pokémon/Nintendo/Creatures/GAME FREAK", .97), run = shots => { const a = new Accumulator(); for (const s of shots) a.add(parse(s)); return [matcher.recognize(a.merged), a]; };
  const water = [["Basis-Enerdie", "Basis-6-Er"], ["Basis-Energie", "Basis-6", "ergie"], ["Basis-Enengie", "Basis-6-E", "nergie"], ["Basis-Enengie", "Basis-6-E", "inergie"]].map(([a, ...b]) => [L(a, .04), L("ENERGIE", .05), L("BA", .08), ...b.map(t => L(t, .1)), L("SVEDE 003", .9), foot]);
  for (const w of water) assert.equal(parse(w).energy, true, w[0].text);
  assert.equal(run(water)[0].matches[0].card.id, "sve-003"); assert.equal(run(water)[0].kind, "confident");
  for (const t of ["Therapie-Energie", "Geschenk-Energie", "Turbo-Energie", "Energiesuche"]) assert.equal(parse([L("ENERGIE", .05), L(t, .1)]).energy, false, t);
  const card = (name, no) => [L("PHASE2", .04), L(name, .06), L("150", .06), L("KP", .08), L("MEWDE", .9), L(no, .91), foot];
  const [r, a] = run([card("Amor", "139/165★"), card("Amot", "139/165★")]);
  assert.deepEqual([r.kind, r.matches[0].card.id, r.matches[0].language, a.support("139")], ["confident", "sv03.5-139", "de", 2]);
  assert.equal(run([card("Amo", "139/165"), card("Amo", "139/165")])[0].kind, "confident"); // Amonitas beginnt auch so, hat aber andere KP
  assert.ok(r.matches[0].nameSimilarity < 0.9); // eine Aufnahme allein genügt nicht
  assert.notEqual(run([card("Amor", "138/165"), card("Amor", "138/165")])[0].kind, "confident"); // Nummer verlesen
  assert.notEqual(run([card("Am", "139/165"), card("Am", "139/165")])[0].kind, "confident"); // zu kurz
});

test("Preisbewegung nur bei echten Beträgen", () => {
  const card = (trend, avg7, avg30) => ({ variants_detailed: [{ type: "Holo", variantId: "h" }], pricing: { cardmarket: { idProduct: 1, updated: "2026-12-28", trend, avg7, avg30 } } }), way = (...p) => moveOf(card(...p), { variant: "h" })?.way;
  assert.equal(way(23.01, 26.1, 11.55), 1);
  assert.equal(way(8, 8, 12), -1);
  assert.equal(way(.04, .11, .03), 0); // Cent-Karte
  assert.equal(way(318.4, 280.36, 300), 0); // unter 15 %
  assert.equal(way(9, 13, 10), 0); // Preistrend widerspricht
  assert.equal(way(5, null, 3), undefined);
  assert.equal(moveOf(card(20, 20, 10), { variant: null }), null);
});
test("Wertverlauf der Sammlung", () => {
  const info = { variants_detailed: [{ type: "Normal", variantId: "n" }, { type: "Reverse", variantId: "r" }] }, days = { a: { "2026-12-01": { n: 1, r: 3 }, "2026-12-03": { n: 2, r: 3 } }, b: { "2026-12-02": { n: 5 } }, c: {} };
  assert.deepEqual(worthByDay([{ card: "a", variant: "n", count: 2 }, { card: "b", variant: "n", count: 1 }, { card: "c", variant: null, count: 1 }], () => info, id => days[id]), [["2026-12-01", 7], ["2026-12-02", 7], ["2026-12-03", 9]]);
  assert.deepEqual(worthByDay([{ card: "a", variant: null, count: 1 }], () => info, id => days[id]), [["2026-12-01", 1], ["2026-12-03", 2]]);
  assert.deepEqual(worthByDay([], () => info, () => null), []);
});

const { Reports } = await import("../lib/reports.js");
test("Fehlerberichte: eigener Ordner, Nachholen nach Funkloch, Sammlung bleibt unberührt", async () => {
  const files = new Map(), h = hub(), d = device(h, [{ id: "a", card: "base1-4", count: 1, added: 1 }]), inner = h.request; let lost = false, net = true;
  d.cloud.request = async (url, o) => {
    const path = new URL(url).pathname.replace("/repos/a/b/contents/", ""), answer = (status, body) => new Response(JSON.stringify(body), { status });
    if (!path.startsWith("diagnose")) return inner(url, o);
    if (!net) throw new TypeError("Load failed");
    if (o.method !== "PUT") { const list = [...files].filter(([p]) => p.startsWith(`${path}/`)).map(([p, f]) => ({ path: p, sha: f.sha })); return list.length ? answer(200, list) : answer(404, {}); }
    const b = JSON.parse(o.body), text = Buffer.from(b.content, "base64").toString();
    if ((b.sha ?? null) !== (files.get(path)?.sha ?? null)) return answer(409, {});
    files.set(path, { text, sha: await checksum(text) }); if (lost) { lost = false; throw new TypeError("Load failed"); }
    return answer(201, { content: { sha: files.get(path).sha } });
  };
  await d.cloud.connect("a/b", "github_pat_x");
  let on = false, text = "eins", sent = 0, at = 0; const r = new Reports({ put: (...a) => d.cloud.put(...a), text: () => text, ready: () => on, wait: 1e6, now: () => new Date(Date.UTC(2026, 11, 28, 10, at++)) });
  assert.equal(r.add("a.jpg", new Blob(["x"])), false); assert.equal(await r.send(true), false); assert.equal(files.size, 0, "ausgeschaltet geht nichts hinaus");
  on = true; r.add("a.jpg", new Blob(["alt"])); r.add("a.jpg", new Blob(["neu"]), () => sent++); assert.equal(await r.send(), true);
  assert.deepEqual([...files].map(([p, f]) => [p, f.text]), [["diagnose/2026-12-28_10-00-00/protokoll.txt", "eins"], ["diagnose/2026-12-28_10-00-00/a.jpg", "neu"]]); assert.deepEqual([sent, r.waiting, r.state], [1, 0, "gut"]);
  assert.equal(await r.send(), false, "ohne Neues wird nichts gesendet");
  net = false; text = "zwei"; r.touch(); assert.equal(await r.send(), false); assert.equal(r.state, "offline"); net = true; lost = true; await r.send(); assert.equal(await r.send(), true);
  assert.equal(files.get("diagnose/2026-12-28_10-00-00/protokoll.txt").text, "zwei", "verlorene Antwort blockiert nicht");
  r.begin(); r.touch(); assert.equal(await r.send(), true); assert.equal(files.size, 3); assert.equal(h.commits.length, 1); d.cloud.disconnect();
});

test("Japanische Karten: Sprache trotz „HP“, Setname, deutscher Name", async () => {
  const e = parse([L("たね", .03), L("ヤドン", .05), L("HP 80", .05), L("sv2a 079/165 C", .95)]); assert.deepEqual(e.languageHints, ["ja"]);
  const r = matcher.recognize(e); assert.deepEqual([r.kind, r.matches[0].card.id, r.matches[0].language, r.matches[0].card.set.name], ["confident", "SV2a-079", "ja", "SV2a (Asien)"]);
  assert.equal(matcher.recognize(parse([L("Flegmon", .05), L("KP 80", .05), L("MEW DE 079/165", .95)])).matches[0].card.id, "sv03.5-079"); // gleiche Nummer, deutsche Karte
});

test("Test mit 6.3: chinesisch geführtes Set, Lampe auf dem Namen, zwei Machomei 46/111", () => {
  let r = matcher.recognize(parse([L("たね", .03), L("ブラッキーV", .05), L("HP 200", .05), L("047/069 RR", .95)])); assert.deepEqual([r.kind, r.matches[0].card.id, r.matches[0].language], ["confident", "S6a-047", "ja"]);
  r = matcher.recognize(parse([L("Machomei", .04), L("KP 100", .04), L("46/111", .97), L("©2009 Pokémon/Nintendo", .97)])); assert.deepEqual([r.kind, r.matches[0].card.id], ["confident", "pl2-46"]);
  r = matcher.recognize(parse([L("Machomei", .04), L("46/111", .97), L("©2009 Pokémon/Nintendo", .97)])); assert.deepEqual([r.kind, r.matches[0].card.id], ["confident", "pl2-46"]); // KP nicht gelesen
  assert.equal(matcher.recognize(parse([L("Machomei", .04), L("46/111", .97)])).kind === "confident" && matcher.recognize(parse([L("Machomei", .04), L("46/111", .97)])).matches[0].card.id === "pl2-46", false); // ohne KP und Jahr nicht raten
  const file = readFileSync(new URL("../data/looks.bin", import.meta.url)), m = new Matcher(catalog); m.looks = new Looks(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), m.cards);
  const rasaff = (value, times) => { const looks = new Float32Array(m.looks.count).fill(.3), a = new Accumulator(); looks[m.looks.row.get("base5-43")] = value; looks[m.looks.row.get("xy12-9")] = .64;
    for (let i = 0; i < times; i++) { a.add({ ...parse([L("43/82", .95)]), looks }); a.add({ ...parse([L("Dunkle les Tacaf", .05), L("50 KP", .05)]), looks }); } const x = m.recognize(a.merged); return x.kind === "confident" && x.matches[0].card.id; };
  assert.equal(rasaff(.68, 2), "base5-43"); assert.equal(rasaff(.68, 1), false); assert.equal(rasaff(.62, 2), false); // Nummer nur einmal gelesen · eine andere Karte sieht ähnlicher aus
});
test("Lampe: schwarzes Bild ist ein verdecktes Objektiv", async () => {
  const { Light } = await import("../lib/light.js"), go = top => { const l = new Light(); l.reset(0); for (let t = 0; t < 5; t += .1) if (l.update(t, { top, glare: 0 }, true, false) === "an") return true; return false; };
  assert.deepEqual([go(0), go(80), go(130)], [false, true, false]);
});

test("V-Karte ohne echte Angaben ist Holo, deutscher Name auch ohne Pokédex-Nummer", async () => {
  const { variants } = await import("../lib/collection.js"), { germanName } = await import("../lib/cards.js"), only = suffix => variants({ suffix, variants_detailed: [{ type: "normal", variantId: "generated" }] })[0].type;
  assert.deepEqual([only("V"), only(undefined)], ["holo", "normal"]);
  const load = async u => ({ ok: true, json: async () => /ja\/cards\?/.test(u) ? [{ id: "S8b-100" }] : /ja\/cards\//.test(u) ? { dexId: [197] } : [{ name: "Nachtara VMAX" }, { name: "Nachtara" }] });
  assert.equal(await germanName({ category: "Pokemon", name: "月亮伊布V" }, load, "ブラッキーV"), "Nachtara V");
});
test("Machomei wie im Protokoll 6.3: jede zweite Aufnahme zeigt die Nummer", () => {
  const a = new Accumulator(); let r;
  for (const lines of [[L("Machomei", .04), L("KP 100", .04), L("46/111", .97), L("©2009 Pokémon", .97)], [L("Machomei", .04), L("KP 100", .04), L("©2009 Pokémon", .97)], [L("Machomei", .04), L("46/111", .97), L("©2009 Pokémon", .97)]]) { a.add(parse(lines)); r = matcher.recognize(a.merged); }
  assert.deepEqual([r.kind, r.matches[0].card.id, a.support("46") >= 2], ["confident", "pl2-46", true]);
});

test("japanische Promos, Trainer mit „Energy“ im Namen, Sondernummern", () => {
  for (const [id, print] of [["SV-P-002", "002/SV-P"], ["S-P-200", "200/S-P"], ["S-P-200", "200/5-P"], ["M-P-004", "004/M-P"]]) { const m = sure([L(matcher.byID.get(id).names.ja, .05), L(print, .96)]); assert.deepEqual([m.card.id, m.language], [id, "ja"]); }
  assert.equal(sure([L("Energy Switch", .05), L("SVI EN 173/198", .96)]).card.id, "sv01-173");
  assert.equal(sure([L(matcher.byID.get("col1-SL11").names.en, .05), L("SL11", .96)]).card.id, "col1-SL11");
  assert.equal(parse([L("Basis-Energie", .05)]).energy, true);
});
test("Jubiläums-Nachdruck: Das Jahr trennt ihn vom Original", async () => {
  const card = (name, hp, ...foot) => matcher.recognize(parse([L(name, .05), L(hp, .05), ...foot.map(t => L(t, .96))])), id = r => [r.kind, r.matches[0].card.id];
  assert.deepEqual(id(card("Charizard", "120 HP", "4/102", "©1995, 96, 98 Nintendo. ©1999 Wizards")), ["confident", "base1-4"]);
  assert.deepEqual(id(card("Charizard", "120 HP", "4/102", "©2021 Pokémon")), ["confident", "cel25cc-CC002"]);
  assert.equal(card("Charizard", "120 HP", "4/102").kind, "ambiguous"); // Auch auf Deutsch gibt es beide. Ohne lesbares Jahr wird gefragt, denn die Preise liegen weit auseinander.
  const open = card("Glurak", "120 KP", "4/102"); assert.equal(open.kind, "ambiguous"); assert.deepEqual(["base1-4", "cel25cc-CC002"].map(x => open.matches.some(m => m.card.id === x)), [true, true]);
  assert.deepEqual(id(card("Glurak", "120 KP", "4/102", "©2021 Pokémon")), ["confident", "cel25cc-CC002"]); assert.deepEqual(id(card("Glurak", "120 KP", "4/102", "©1995, 96, 98 Nintendo. ©1999 Wizards")), ["confident", "base1-4"]);
  const { catalogPicture } = await import("../lib/cards.js"); assert.match(catalogPicture("cel25cc-CC002", null), /cel25c-4_A\/small$/);
  assert.deepEqual(id(card("Glurak", "120 KP", "4/102", "©2026 Pokémon")), ["confident", "30th-c-001"]);
  // Ohne lesbares Jahr entscheidet das Zeichen mit dem Pikachu-Kopf
  const seen = (marks, lines = ["Glurak", "120 KP", "4/102"]) => { const a = new Accumulator(); for (const j of marks) a.add({ ...parse(lines.map((t, i) => L(t, i < 2 ? .05 : .96))), jubilee: j }); return matcher.recognize(a.merged); };
  const with25 = { score: .9, kind: "25", sure: true }, with30 = { score: .9, kind: "30", sure: true }, none = { score: .4, kind: null, sure: true };
  assert.deepEqual(id(seen([with25, with25])), ["confident", "cel25cc-CC002"]); assert.deepEqual(id(seen([with30, with30])), ["confident", "30th-c-001"]);
  assert.deepEqual(id(seen([none, none])), ["confident", "base1-4"]); // zweimal genau hingesehen: kein Zeichen
  const old = ["Glurak", "120 KP", "4/102", "©1995, 96, 98 Nintendo. ©1999 Wizards"]; assert.deepEqual(id(seen([with25, with25], old)), ["confident", "cel25cc-CC002"]); // der Nachdruck trägt auch die alte Jahreszeile
  assert.deepEqual(id(seen([none, none], old)), ["confident", "base1-4"]);
  assert.equal(seen([none]).kind, "ambiguous"); assert.equal(seen([{ ...none, sure: false }, { ...none, sure: false }]).kind, "ambiguous"); // einmal oder bei unsicherer Lage reicht nicht
  assert.equal(seen([{ ...with25, kind: null }, { ...with25, kind: null }]).kind, "ambiguous"); // Zeichen da, Zahl unlesbar: 25 oder 30 bleibt offen
  assert.deepEqual(id(seen([with25, with25], ["Glurak", "120 KP"])), ["confident", "cel25cc-CC002"]); // auch ohne lesbare Nummer
});

test("Zweite Bildquelle: Galeriekarten und alte Aktionskarten haben ein Bild", async () => {
  const { catalogPicture } = await import("../lib/cards.js"), at = id => catalogPicture(id, null)?.replace("https://images.scrydex.com/pokemon/", "");
  assert.deepEqual(["swsh12tg-TG02", "swsh10tg-TG03", "swsh4.5sv-SV032", "2011bw-1", "ecard3-H01", "svp-085", "bwp-BW04"].map(at), ["swsh12tg-TG02/small", "swsh10tg-TG03/small", "swsh45sv-SV032/small", "mcd11-1/small", "ecard3-H1/small", "svp-85/small", "bwp-BW004/small"]);
  assert.match(catalogPicture("swsh12tg-TG02", { image: "https://x/y" }), /^https:\/\/x\/y/); // ein deutsches Bild geht vor
  assert.equal(catalogPicture("ecard3-1", null), null);
});

test("Seltenheitszeichen als 0, angeklebtes Wort, quer bedruckte Karte", () => {
  const n = t => parse([L(t, .96)]).numbers.map(x => `${x.number}/${x.total}`);
  assert.deepEqual([n("68/950X"), n("13/1190"), n("Illus. 5ban Graphics13/124"), n("6/264"), n("100/742")], [["68/95"], ["13/119"], ["13/124"], ["6/264"], ["100/742"]]);
  const file = readFileSync(new URL("../data/looks.bin", import.meta.url)), m = new Matcher(catalog); m.looks = new Looks(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), m.cards);
  const see = (id, value, times = 2, other = null, similar = 0) => { const a = new Accumulator(), looks = new Float32Array(m.looks.count).fill(.3); looks[m.looks.row.get(id)] = value; if (other) looks[m.looks.row.get(other)] = similar; for (let i = 0; i < times; i++) a.add({ ...parse([]), looks }); const r = m.recognize(a.merged); return r.kind === "confident" && r.matches[0].card.id; };
  assert.equal(see("xy8-50", .9), "xy8-50"); assert.equal(see("xy8-50", .9, 1), false); assert.equal(see("xy8-50", .7), false); assert.equal(see("base1-47", .95), false);
  assert.equal(see("xy9-41", .95, 2, "30th-c-009", .85), false); assert.equal(see("30th-c-009", .95, 2, "xy9-41", .85), false); // Original und Nachdruck sehen fast gleich aus
});

test("japanische Startersets am Kürzel, POP-Serie mit angeklebtem Setzeichen", () => {
  for (const id of ["SVLN-016", "SVLS-016"]) assert.equal(sure([L(matcher.byID.get(id).names.ja, .05), L(`G${id.slice(0, 4)}`, .95), L("016/022", .96)]).card.id, id);
  assert.equal(sure([L(matcher.byID.get("pop7-12").names.en, .05), L("40 HP", .05), L("12/177", .96), L("©2008 Pokémon", .97)]).card.id, "pop7-12");
});
test("Test mit 6.4: Nummer der Karte darunter, Kontrast, Licht als Hilfe", async () => {
  // Sandamer liegt auf Machomei 46/111; dessen Nummer wurde viermal gelesen, die eigene nur einmal.
  const lines = [L("Sandamer", .05), L("KP 70", .05), L("46/111", .97), L("©2009 Pokémon", .97)], a = new Accumulator(); a.add(parse(lines)); a.add(parse(lines)); a.add(parse([...lines, L("41/62", .95)]));
  const r = matcher.recognize(a.merged); assert.deepEqual([r.kind, r.matches[0].card.id, r.margin >= 0.2], ["confident", "base3-41", true]);
  const { sharpen } = await import("../lib/ocr.js"), w = 80, h = 40, data = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = (x < 40 ? 40 : 160) - (y % 8 < 2 ? 12 : 0); data.set([v, v, v, 255], (y * w + x) * 4); }
  sharpen({ data, width: w, height: h }, 10); assert.ok(data[(20 * w + 5) * 4] - data[(17 * w + 5) * 4] > 60, "dunkle Schrift im Schatten");
  const { Light } = await import("../lib/light.js"), l = new Light(); l.reset(0);
  assert.deepEqual([l.help(1, { top: 180 }), l.help(1, { top: 5 }), l.help(1, { top: 118 }), l.on, l.help(2, { top: 118 })], [false, false, true, true, false]);
});
test("Test mit 6.5: verlesene Nummern im Halbdunkel, Sandan nur einmal zur Prüfung, Reverse vor 2023", async () => {
  const { finishOf } = await import("../lib/shine.js"), m = (pattern, id) => finishOf({ match: .94, pattern, sharp: .53, wheel: .09 }, { set: { id }, category: "Pokemon" });
  assert.deepEqual([m(3.99, "bw9"), m(5.5, "bw9"), m(3.99, "sv01")], ["", "reverse", "flach"]);
  const file = readFileSync(new URL("../data/looks.bin", import.meta.url)), x = new Matcher(catalog); x.looks = new Looks(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), x.cards);
  const run = (looks, ...frames) => { const v = new Float32Array(x.looks.count).fill(.3), a = new Accumulator(); for (const [id, s] of Object.entries(looks)) v[x.looks.row.get(id)] = s; for (const f of frames) a.add({ ...parse(f), looks: v }); const r = x.recognize(a.merged); return r.kind === "confident" ? r.matches[0].card.id : null; };
  const sandan = [L("Basis-Pokémon", .04), L("Sandan", .05), L("40 KP", .05), L("verteidigende Pokémon während des", .7)], shapes = { "base4-91": .91, "lc-91": .89, "xy12-54": .87, "base1-62": .74 };
  assert.equal(run(shapes, [...sandan, L("427102", .95)], sandan), "base1-62"); assert.equal(run(shapes, [...sandan, L("427102", .95)]), null); // erst ab zwei Aufnahmen
  const water = [L("Karnimani", .05), L("40 KP", .05)], near = { "neo1-80": .76, "ecard3-20": .69, "ecard1-135": .62 };
  assert.equal(run(near, [...water, L("88/111", .95)], [...water, L("00/111", .95)], [...water, L("80/11", .95)]), "neo1-80");
  assert.equal(run(near, [...water, L("88/111", .95)], [...water, L("00/111", .95)]), "neo1-80"); // Name, KP, Gesamtzahl und Bild sprechen gemeinsam dafür
  assert.equal(run({ ...near, "neo1-80": .55 }, water, water), null); // Name und KP allein nicht
  // Weitergeschobene Aufnahme derselben Karte, einmal deutsch, einmal englisch benannt
  const named = id => x.byID.get(id).keys.map(k => k.key); assert.ok(named("xy12-54").some(k => named("base4-91").includes(k)));
});
test("Schwert & Schild: Reverse und Normal aus den Messungen im Kartenständer", () => {
  const f = (pattern, match, sharp, category = "Pokemon") => finishOf({ pattern, match, sharp, wheel: .05 }, { set: { id: "swsh12" }, category });
  assert.deepEqual([f(9.21, .73, .29), f(8.16, .78, .34), f(12.43, .8, .29), f(11.39, .8, .35, "Trainer")], Array(4).fill("reverse"));
  assert.deepEqual([f(2.78, .92, .5), f(2.37, .96, .54), f(3.56, .92, .53), f(2.79, .93, .51), f(3.99, .94, .53), f(1.13, .93, .49), f(2.63, .9, .8), f(2.88, .83, .91), f(1.83, .94, .46, "Trainer")], Array(9).fill("flach"));
  assert.deepEqual([f(6.26, .75, .44), f(9, .6, .3), f(2, .9, .5, "Energie")], ["", "", ""]); // Schatten, Bild passt nicht, Energie
  const lamp = (pattern, match, sharp) => finishOf({ pattern, match, sharp, wheel: .05, lit: true }, { set: { id: "swsh12" }, category: "Pokemon" });
  assert.deepEqual([lamp(7.85, .6, .35), lamp(13.97, .32, .44), lamp(5.81, .17, .44), lamp(13.47, .32, .4)], Array(4).fill("reverse"));
  assert.deepEqual([lamp(1.49, .63, .63), lamp(2.63, .9, .8), lamp(2.88, .83, .91), lamp(1.93, .87, .83)], Array(4).fill("flach"));
  assert.deepEqual([lamp(1.57, .58, .57), lamp(2.5, .47, .59), lamp(3.72, .51, .51)], Array(3).fill("flach")); // Bericht vom 1.1.2027
  assert.deepEqual([lamp(4, .8, .6), lamp(4.17, .47, .58), lamp(2.77, .31, .63), lamp(3.72, .51, .4)], ["", "", "", ""]);
});
test("Test mit 6.7: Blitza war trotz einer unlesbaren Aufnahme eine Karte, Dunkles Simsala unter der Spiegelung", () => {
  const card = { x: .5, y: .5, area: .4, hash: [1, 2] }, scan = lines => { const e = new ScanEngine(matcher, { stand: true }); let t = 0, n = 0; for (let i = 0; i < 40 && n < 2; i++) if (e.observe(t += .07, card)) { n++; e.finishedReading(parse(lines)); } return e.sawCard; };
  assert.equal(scan([L("Entsteht aus Evoli", .04), L("Blitza", .05), L("70 KP", .05)]), true); assert.equal(scan([L("Blitza", .05)]), false); assert.equal(scan([]), false);
  const file = readFileSync(new URL("../data/looks.bin", import.meta.url)), x = new Matcher(catalog); x.looks = new Looks(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), x.cards);
  const run = (n, number = "18/82") => { const v = new Float32Array(x.looks.count).fill(.3), a = new Accumulator(); for (const [id, s] of [["base5-14", .69], ["base5-18", .64], ["base3-3", .64], ["base3-18", .49]]) v[x.looks.row.get(id)] = s;
    for (let i = 0; i < n; i++) a.add({ ...parse([L("Dunkl", .08), L("50 KP", .07), L(number, .96), L("©1995,96, 98 Nintendo, Creatures, GAMEFREAK. ©1999–2000 Wizards.", .97)]), looks: v }); const r = x.recognize(a.merged); return r.kind === "confident" ? r.matches[0].card.id : null; };
  assert.deepEqual([run(3), run(2), run(3, "17/82")], ["base5-18", null, null]);
});
test("Stempel der 1. Auflage: finden, eintragen, Preis zuordnen", async () => {
  const { stampOf, stampFinish, STAMPED } = await import("../lib/stamp.js");
  assert.deepEqual(["base1", "base4", "base5", "neo4", "ecard1", "gym2"].map(s => STAMPED.test(s)), [true, false, true, true, false, true]);
  assert.deepEqual([[{ whole: .94, arc: .93 }, .4], [{ whole: .58, arc: .27 }, .83], [{ whole: .57, arc: .33 }, .55], [{ whole: .75, arc: .47 }, .8], [{ whole: .7, arc: .57 }, .9], [{ whole: 0, arc: 0 }, .9], [null, .9]].map(([m, fit]) => stampFinish(m, fit)), ["stempel", "ohne", "", "ohne", "", "", ""]);
  const flat = { data: new Uint8ClampedArray(300 * 420 * 4).fill(90), width: 300, height: 420 }; assert.equal(stampOf(flat, [[0, 0], [300, 0], [300, 420], [0, 420]], "Pokémon").whole, 0);
  const market = idProduct => ({ cardmarket: { idProduct, trend: idProduct }, tcgplayer: { "1st-edition": { marketPrice: 9 }, unlimited: { marketPrice: 4 } } });
  const blitza = { id: "base2-20", set: { id: "base2" }, variants_detailed: [{ type: "Normal", variantId: "n", pricing: market(11) }, { type: "Normal", stamp: ["1. Auflage"], variantId: "e", pricing: market(57) }] };
  assert.deepEqual(["stempel", "ohne", "", "flach"].map(f => settledVariant(blitza, f, "de")), ["e", "n", null, null]);
  assert.deepEqual(["n", "e"].map(v => [priceOf(blitza, v).trend, priceOf(blitza, v).us]), [[11, 4], [57, 9]]); assert.deepEqual(variants(blitza).map(v => v.name), ["Normal", "Normal · 1. Auflage"]);
  const base = { set: { id: "base1" }, variants_detailed: [{ type: "Holo", subtype: "unbegrenzt", variantId: "u" }, { type: "Holo", subtype: "schattenlos", stamp: ["1. Auflage"], variantId: "s1" }, { type: "Holo", subtype: "schattenlos", variantId: "s" }, { type: "Holo", subtype: "Copyright 1999-2000", variantId: "c" }] };
  assert.deepEqual([["ohne", "de"], ["stempel", "de"], ["ohne", "en"], ["stempel", "en"], ["ohne", null]].map(([f, l]) => settledVariant(base, f, l)), ["u", null, null, "s1", null]);
  const c = new Collection([]), a = c.add({ card: "x", language: "de" }); c.add({ card: "x", language: "de" });
  const e = c.judge(a.id, "x", "stempel", blitza); assert.deepEqual([e.variant, e.count, c.count], ["e", 1, 2]); assert.equal(Collection.parse(c.export()).find(x => x.variant).finish, "stempel");
});
test("Datenbank nennt pauschal nur Normal: Ausführungen vom US-Markt, gespeicherte Karten bleiben zugeordnet", () => {
  const card = (keys, more = {}) => ({ set: { id: "sm8" }, category: "Pokémon", variants_detailed: [{ type: "normal", variantId: "generated" }], pricing: { cardmarket: { idProduct: 5, trend: .11, "trend-holo": .38 }, tcgplayer: keys && Object.fromEntries([["unit", "USD"], ["updated", "x"], ...keys.map(k => [k, { marketPrice: 1 }])]) }, ...more }), look = i => variants(i).filter(v => !v.extra).map(v => `${v.name}/${v.id}`);
  const common = card(["normal", "reverse-holofoil"]);
  assert.deepEqual(look(common), ["Normal/generated", "Reverse Holo/generated-reverse"]); assert.equal(settledVariant(common), null);
  assert.deepEqual(["generated", "generated-reverse"].map(v => priceOf(common, v).trend), [.11, .38]); assert.equal(settledVariant(common, "reverse"), "generated-reverse");
  assert.deepEqual(look(card(["holofoil", "reverse-holofoil"])), ["Holo/generated", "Reverse Holo/generated-reverse"]); assert.deepEqual(look(card(["holofoil"])), ["Holo/generated"]);
  assert.deepEqual(look(card(null)), ["Normal/generated"]); assert.deepEqual(look(card(null, { suffix: "TAG TEAM-GX" })), ["Holo/generated"]); assert.deepEqual(look(card(null, { rarity: "Versteckt Selten" })), ["Holo/generated"]);
});
test("Erste echte Karten im Halbdunkel: Muster ohne Zahnrad ist bis zum Set 151 kein Reverse", () => {
  const f = (pattern, wheel, match = .82, id = "sv01") => finishOf({ pattern, wheel, match, sharp: .45 }, { set: { id }, category: "Pokemon" });
  assert.deepEqual([f(3.92, .06, .91), f(5.76, -.02), f(8.36, .02, .66), f(6.24, .01, .75, "sv02"), f(6.3, .61), f(8, .2), f(11, 0)], ["flach", "flach", "flach", "flach", "reverse", "", ""]);
  assert.deepEqual([f(11, 0, .9, "sv04"), f(6, 0, .9, "sv04"), f(2, 0, .9, "sv04")], ["reverse", "", "flach"]); // „Vergangenheit“-Reverse trägt kein Zahnrad
});
test("Basis-Energie ab 2023: richtige Ausgabe vorschlagen, Symbol und Nummer genügen", () => {
  const looks = new Float32Array(matcher.looks?.count ?? 40000), types = (i, v = .85) => Float32Array.from({ length: 18 }, (_, k) => k % 9 === i ? v : .5);
  const head = [L("Basis-Energie", .04), L("ENERGIE", .05), L("Basis--Energie", .1)], e = (foot, i, v) => ({ ...parse([...head, L(foot, .95)]), types: types(i, v), looks, frames: 1 });
  assert.deepEqual([e("SVEm", 5).modern, e("SVEm", 5).codes, parse([L("Basis-Pokémon", .04)]).modern], [true, ["SVE"], false]);
  const m = new Matcher(catalog); m.looks = { row: new Map(), of: () => null, top: () => [{ card: m.cards[0], score: 0 }] };
  const kampf = m.recognize(e("SVEm", 5)), psycho = m.recognize(e("SVED 005", 4)), widerspruch = m.recognize(e("SVE DE 005", 5));
  assert.deepEqual([kampf.kind, kampf.matches[0].card.id, psycho.kind, psycho.matches[0].card.id], ["ambiguous", "sve-006", "confident", "sve-005"]);
  assert.equal(widerspruch.kind === "confident" && widerspruch.matches[0].card.id !== "sve-005", false);
});
test("Feuer-Energie SVE 002: Nummer ohne lesbare Sprache genügt, widerspricht aber nicht dem Symbol", () => {
  const e = parse([L("Basis-Energie", .05), L("ENERGIE", .05), L("SVE 002", .96)]); assert.deepEqual([e.numbers, e.codes, e.languageCode, e.energy], [[{ number: "2", total: null }], ["SVE"], null, true]);
  assert.equal(matcher.recognize(e).matches[0].card.id, "sve-002");
});
test("Verlesenes Sprachkürzel: Der Name entscheidet", () => {
  const lang = (name, foot) => matcher.recognize(parse([L("BASIS", .04), L(name, .06), L(foot, .95), L("013/198", .97)])).matches[0];
  assert.deepEqual(["Felori", "Sprigatito"].map(n => { const m = lang(n, "SVI ES"); return [m.card.id, m.language]; }), [["sv01-013", "de"], ["sv01-013", "es"]]);
});
test("Zweites Foto mit Lampe: Druck und weiche Spiegelung zählen nicht, feines Glitzern schon", () => {
  const w = 528, h = 739, card = light => { const data = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const p = 90 + 45 * Math.sin(x / 9) * Math.cos(y / 13) + 25 * Math.sin((x + 2 * y) / 31), v = light(p, x, y); data.set([v, v, v, 255], (y * w + x) * 4); } return { data, width: w, height: h }; };
  const dark = card(p => p * .4), plain = glitter(dark, card((p, x, y) => p * (.7 + .4 * Math.exp(-((x - 200) ** 2 + (y - 500) ** 2) / 20000)))), shifted = glitter(dark, card((p, x, y) => 0.8 * (90 + 45 * Math.sin((x + 3) / 9) * Math.cos((y + 3) / 13) + 25 * Math.sin((x + 3 + 2 * (y + 3)) / 31)))), foil = glitter(dark, card((p, x, y) => p * (y > 380 && (x + 2 * y) % 24 < 8 ? 1.05 : .8)));
  assert.ok(plain.text < 4 && shifted.text < 4, `${plain.text} ${shifted.text}`); assert.ok(foil.text > 3 * Math.max(plain.text, shifted.text), `${foil.text}`); assert.ok(foil.picture < foil.text / 3); assert.ok(plain.after > plain.before);
  assert.equal(glitter(dark, card((p, x, y) => 128 + 60 * Math.sin(y / 5))), null);
});
const { meter, exposureFor } = await import("../lib/light.js");
test("Weißer Kartenständer: Karte und Umgebung getrennt messen, Belichtung nach der Karte", () => {
  const w = 300, h = 400, scene = card => { const data = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = x > 60 && x < 240 && y > 70 && y < 330 ? card * ((x + y) % 5 ? 1 : .3) : 232; data.set([v, v, v, 255], (y * w + x) * 4); } return { data, width: w, height: h }; }, quad = [[60, 70], [240, 70], [240, 330], [60, 330]];
  const dark = scene(110);
  assert.ok(Math.abs(meter(dark, quad).card - 110) < 3 && Math.abs(meter(dark, quad).around - 232) < 3);
  assert.deepEqual([exposureFor(100, 0, { min: -2, max: 2 }), exposureFor(190, 0, { min: -2, max: 2 }), exposureFor(50, 1.5, { min: -2, max: 2 }), exposureFor(50, 2, { min: -2, max: 2 })], [1, null, 2, null]);
});
test("Energie auf einem Stapel: Der Kartentyp der Karte darunter stört nicht", () => {
  const types = i => Float32Array.from({ length: 18 }, (_, k) => k % 9 === i ? .85 : .5), m = new Matcher(catalog); m.looks = { row: new Map(), of: () => null, top: () => [{ card: m.cards[0], score: 0 }] };
  const stack = (foot, i) => { const a = new Accumulator(); a.add({ ...parse([L("TRAINER", .04), L("Pokémon-Ausrüstung", .04), L("ENERGIE", .1), L("Basis--Energie", .15), L(foot, .95)]), looks: new Float32Array(1), types: types(i) }); return m.recognize(a.merged); };
  for (const [foot, i, id] of [["SVE 008", 7, "sve-008"], ["SVE 007", 6, "sve-007"], ["SVEEN 001", 0, "sve-001"]]) { const r = stack(foot, i); assert.deepEqual([r.kind, r.matches[0].card.id, r.matches[0].language], ["confident", id, "de"]); }
  assert.notEqual(stack("SVE 008", 1).kind, "confident"); // Symbol widerspricht der Nummer
});
test("Eine Ziffer der Gesamtzahl verlesen: Pinsir 003/157 ist 003/167", () => {
  const m = new Matcher(catalog), looks = v => { m.looks = { row: new Map(m.cards.map((c, i) => [c.id, i])), of(v, id) { return v[this.row.get(id)]; }, top: () => [{ card: m.cards[0], score: .6 }] }; const a = new Float32Array(m.cards.length); for (const [id, x] of Object.entries(v)) a[m.looks.row.get(id)] = x; return a; };
  const see = (v, foot = "003/157", times = 2) => { const a = new Accumulator(); for (let i = 0; i < times; i++) a.add({ ...parse([L("Pinsir", .09), L(foot, .95)]), looks: looks(v) }); return m.recognize(a.merged); };
  const good = see({ "sv06-003": .6 }); assert.deepEqual([good.kind, good.matches[0].card.id], ["confident", "sv06-003"]);
  assert.notEqual(see({ "sv06-003": .6 }, "003/157", 1).kind, "confident"); assert.notEqual(see({ "sv06-003": .2 }).kind, "confident"); assert.notEqual(see({ "sv06-003": .6, "xy8-3": .6 }).kind, "confident");
});
test("Holo im Kartenständer: spiegelndes Bild, aber klares Textfeld", () => {
  const f = (id, pattern, wheel, match, sharp) => finishOf({ pattern, wheel, match, sharp }, { set: { id }, category: "Pokemon" });
  assert.deepEqual([f("sv03.5", 2.57, .02, .52, .41), f("sv02", 4.12, 0, .38, .36), f("sv01", 2.41, .06, .42, .39), f("sv03", 7.88, .76, .67, .4), f("swsh9", 14.16, .08, .63, .34), f("swsh4.5", 7.69, .08, .61, .33)], ["flach", "flach", "flach", "reverse", "reverse", ""]);
});
test("Energie: Die Nummer allein zählt nie, Symbol und Nummer müssen zusammenpassen", () => { // echtes Foto: Metall 008 wurde als 005 gelesen
  const m = new Matcher(catalog); m.looks = { row: new Map(), of: () => null, top: () => [{ card: m.cards[0], score: 0 }] };
  const types = (looks, net, sure = .75) => Float32Array.from({ length: 27 }, (_, k) => k < 18 ? (k % 9 === looks ? .85 : .5) : k - 18 === net ? sure : (1 - sure) / 8);
  const see = (feet, t) => { const a = new Accumulator(); for (const f of feet) a.add({ ...parse([L("ENERGIE", .1), L("Basis--Energie", .15), L(f, .95)]), looks: new Float32Array(1), types: t }); const r = m.recognize(a.merged); return r.kind === "confident" ? r.matches[0].card.id : "prüfen"; };
  assert.equal(see(["SVE 008"], types(7, 7)), "sve-008"); // beide einig
  assert.equal(see(["SVE 005", "SVE 005", "SVE 005"], types(7, 7)), "prüfen"); // Symbol sagt Metall, Nummer sagt Psycho
  assert.equal(see(["SVE 005", "SVE 005"], types(4, 7)), "prüfen"); // Bildvergleich und Netz widersprechen sich
  assert.equal(see(["SVE 005", "SVE 008", "SVE 008"], types(4, 7)), "sve-008"); // Netz und zweimal gelesene Nummer
});
test("Gemeinsames Urteil: Name, KP und Bild ersetzen eine unlesbare Nummer", () => {
  const file = readFileSync(new URL("../data/looks.bin", import.meta.url)), m = new Matcher(catalog); m.looks = new Looks(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), m.cards);
  const see = (values, texts, times = 2) => { const v = new Float32Array(m.looks.count).fill(.2), a = new Accumulator(); for (const [id, x] of Object.entries(values)) v[m.looks.row.get(id)] = x; for (let i = 0; i < times; i++) a.add({ ...parse(texts), looks: v }); const r = m.recognize(a.merged); return r.kind === "confident" ? r.matches[0].card.id : "prüfen"; };
  const text = [{ text: "Porenta", x: .2, y: .08, confidence: 1 }, { text: "70", x: .7, y: .09, confidence: 1 }]; // „KP“ selbst ist zu klein
  assert.equal(parse(text).hp, 70); assert.equal(parse([{ text: "2606", x: .67, y: .06, confidence: .9 }]).hp, 260); assert.equal(parse([{ text: "804", x: .67, y: .06, confidence: .9 }]).hp, 80);
  assert.equal(see({ "sv06-132": .75 }, text), "sv06-132");
  assert.equal(see({ "sv06-132": .75 }, text, 1), "prüfen"); // eine Aufnahme ohne Nummer genügt nicht
  assert.equal(see({ "sv06-132": .35 }, text), "prüfen"); // Name und KP ohne passendes Bild auch nicht
});
test("Nur ein Buchstabe trennt zwei Karten: 28 und 28a", () => { // im virtuellen Kartenständer falsch gezählt
  const m = new Matcher(catalog), see = (...feet) => { const a = new Accumulator(); for (const f of feet) a.add(parse([L("Blitza-EX", .09), L(f, .95)])); const r = m.recognize(a.merged); return r.kind === "confident" ? r.matches[0].card.id : "prüfen"; };
  assert.equal(see("28a/83"), "prüfen"); assert.notEqual(see("28a/83", "28/83", "28/83"), "g1-28a"); assert.equal(see("28a/83", "28a/83"), "prüfen"); assert.equal(see("28/83"), "g1-28");
});
test("Abgeschnittene Basis-Energie steht beim Prüfen richtig vorn, wird aber nicht gezählt", () => {
  const file = readFileSync(new URL("../data/looks.bin", import.meta.url)), m = new Matcher(catalog); m.looks = new Looks(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), m.cards);
  assert.ok(["sve-006", "swsh4.5sv-SV001", "swsh12.5gg-GG01"].every(id => m.looks.row.has(id))); // aus der zweiten Bildquelle
  const looks = new Float32Array(m.looks.count).fill(0.3), types = new Float32Array(27); looks[m.looks.row.get("sve-006")] = 0.9; types[18 + 5] = 0.75;
  const a = new Accumulator(); for (let i = 0; i < 3; i++) a.add({ ...parse([L("SWED", .95)]), looks, types });
  const r = m.recognize(a.merged); assert.equal(r.kind, "ambiguous"); assert.equal(r.matches[0].card.id, "sve-006");
});

test("Lernen: Verwechslung wird nachgefragt, bis die Karte zweimal bestätigt ist", () => {
  let saved = []; const store = { get: () => saved, set: v => { saved = JSON.parse(JSON.stringify(v)); } }, m = new Matcher(catalog); m.learned = new Learned(store);
  const see = () => m.recognize(parse([L("Sterndu", .05), L("60 KP", .05), L("MEW DE 120/165", .95)])), first = see(); assert.equal(first.kind, "confident");
  const app = first.matches[0].card.id, real = "sv03.5-121"; assert.equal(m.learned.teach({ id: "a", card: app }), false); // Lob ohne vorherigen Fehler braucht nichts
  assert.ok(m.learned.teach({ id: "b", card: real, wrong: app }));
  let r = see(); assert.equal(r.kind, "ambiguous"); assert.deepEqual(r.matches.slice(0, 2).map(x => x.card.id), [app, real]); assert.equal(r.reason, "Wurde schon einmal verwechselt");
  m.learned.teach({ id: "c", card: app }); assert.equal(see().kind, "ambiguous"); m.learned = new Learned(store); // übersteht einen Neustart
  m.learned.teach({ id: "d", card: app }); assert.equal(see().kind, "confident");
  m.learned.teach({ id: "e", card: real, wrong: app }); assert.equal(see().kind, "ambiguous"); m.learned.teach({ id: "e", card: app }); assert.equal(see().kind, "confident"); // zurückgenommen
  m.learned.clear(); assert.deepEqual(m.learned.counts, { pictures: 0, pairs: 0 }); assert.equal(saved.length, 0);
});

test("Lernen: Karte ohne Katalogbild bekommt ein eigenes Vergleichsbild", () => {
  const file = readFileSync(new URL("../data/looks.bin", import.meta.url)), load = c => new Looks(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), c), m = new Matcher(catalog); m.looks = load(m.cards); const worker = load(null);
  const card = m.cards.find(c => !m.looks.has(c.id)).id, known = "base1-4"; let saved = []; m.learned = new Learned({ get: () => saved, set: v => { saved = v; } }, id => m.looks.pictured(id));
  const image = { width: 60, height: 84, data: new Uint8ClampedArray(60 * 84 * 4).map((_, i) => (i * 7919 >> 5) % 251) }, quad = [[0, 0], [60, 0], [60, 84], [0, 84]], mark = m.looks.mark(image, quad);
  assert.ok(!m.learned.teach({ id: "1", card: known, mark })); assert.ok(m.learned.teach({ id: "2", card, mark }));
  const list = m.learned.pictures(); m.looks.learn(list); worker.learn(list); const scores = worker.compare(image, quad);
  assert.equal(scores.length, m.looks.count); assert.ok(m.looks.of(scores, card) > 0.9); assert.equal(m.looks.top(scores, 1)[0].card.id, card);
  assert.ok(!m.looks.pictured(card) && !m.looks.displayed(card) && m.looks.displayed(known) && !m.looks.displayed("sve-006") && m.looks.pictured("sve-006"));
  scores[m.looks.row.get(card)] = 0.3; assert.equal(m.looks.of(scores, card), null); // ein gelerntes Bild schließt nichts aus
  m.learned.clear(); m.looks.learn([]); assert.ok(!m.looks.has(card));
});

test("Lernen: Schon verwechselte Karte kommt nach zwei Aufnahmen mit klarem Grund zur Prüfung", () => {
  let saved = []; const id = ids(stage().show(glurak, 4))[0]; matcher.learned = new Learned({ get: () => saved, set: v => { saved = v; } });
  matcher.learned.teach({ id: "x", card: "sv06-035", wrong: id }); const out = stage().show(glurak, 4); delete matcher.learned;
  assert.deepEqual(out.map(o => [o.type, o.reason, o.attempts, o.matches[0].card.id, o.matches[1].card.id]), [["review", "Wurde schon einmal verwechselt", 2, id, "sv06-035"]]);
});

test("Lernen von selbst: nur ohne Katalogbild, höchstens dreimal, eine Korrektur ersetzt es und es zählt nicht als Bestätigung", () => {
  let saved = []; const l = new Learned({ get: () => saved, set: v => { saved = v; } }, id => id === "bild"), mark = Int8Array.from({ length: 96 }, (_, i) => i - 40);
  assert.ok(!l.teach({ id: "0", card: "bild", mark, auto: true })); assert.ok(!l.teach({ id: "0", card: "a", auto: true }));
  for (const id of ["1", "2", "3"]) assert.ok(l.teach({ id, card: "a", mark, auto: true })); assert.ok(!l.teach({ id: "4", card: "a", mark, auto: true }));
  assert.deepEqual(l.pictures().map(p => p.card), ["a"]);
  l.teach({ id: "1", card: "b", wrong: "a", mark }); assert.deepEqual(l.doubts("a"), ["b"]); assert.deepEqual(l.pictures().map(p => p.card).sort(), ["a", "b"]);
  l.teach({ id: "5", card: "a", mark, auto: true }); l.teach({ id: "6", card: "a", mark, auto: true }); assert.deepEqual(l.doubts("a"), ["b"]);
});

test("Lernen: Das Aussehen kommt aus allen Aufnahmen einer Karte", () => {
  const all = new Accumulator(), e = parse([L("Sterndu", .05)]); all.add({ ...e, mark: Int8Array.from([100, 0]) }); all.add({ ...e, mark: Int8Array.from([0, 20]) });
  assert.deepEqual([...all.merged.mark], [1, 1]);
});

test("Preise: jeden neuen Tag laden, am selben Tag nicht ständig", async () => {
  const { Cards } = await import("../lib/cards.js"), c = new Cards(new Map()), at = (d, h, m = 0) => new Date(2026, 11, d, h, m).getTime();
  assert.ok(c.isStale("a", at(29, 9))); c.known.set("a", { info: {}, fetched: at(29, 21) });
  assert.ok(!c.isStale("a", at(29, 23))); assert.ok(c.isStale("a", at(30, 7))); // neuer Tag, erst zehn Stunden her
  c.known.set("a", { info: {}, fetched: at(29, 23, 50) }); assert.ok(!c.isStale("a", at(30, 0, 10))); assert.ok(c.isStale("a", at(30, 1)));
  c.known.set("a", { info: {}, fetched: at(29, 7) }); assert.ok(!c.isStale("a", at(29, 18))); assert.ok(c.isStale("a", at(29, 20)));
  c.known.set("b", { info: null, fetched: at(29, 7) }); assert.ok(!c.isStale("b", at(30, 20))); assert.ok(!c.isStale("energie-1", at(30, 20)));
});

test("Kartentext: Attacken führen zur richtigen Karte und entlarven die falsche", async () => {
  const { Words, wordsOf } = await import("../lib/words.js"), read = f => { const b = readFileSync(new URL(`../data/${f}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
  assert.deepEqual([...wordsOf("Größe 60+ Voltschuß")], ["große", "voltschu"].map(w => w.normalize("NFD").replace(/[\u0300-\u036f]/g, "")).flatMap(w => w.match(/[a-z]{4,}/g) ?? [])); assert.deepEqual([...wordsOf("彗星パンチ")], ["彗星", "星パ", "パン", "ンチ"]);
  const m = new Matcher(catalog), words = new Words(read("words.bin"), m.cards), best = (t, id) => { const q = words.weigh(wordsOf(t)), own = q.share(m.byID.get(id)); return [own, Math.max(...m.cards.filter(c => c.id !== id && !m.byID.get(id).keys.some(k => c.keys.some(x => x.key === k.key))).map(c => q.share(c)))]; };
  // Englische Wörter stehen vereinzelt auch auf Karten anderer Sprachen; das darf nicht stören
  for (const [t, id] of [["Volley Kick During your next turn, this Pokémon can't attack", "swsh6-27"], ["Rasanter Flug Strahlenschwinge", "swsh4-168"]]) { const [own, other] = best(t, id); assert.ok(own > 0.95 && other < own, `${id} ${own} ${other}`); }
  // XY-Promos haben in der Datenbank nur englischen Text: Deutsch gelesen darf das nicht gegen sie sprechen
  assert.ok(words.weigh(wordsOf("Rasanter Flug Strahlenschwinge")).share(m.byID.get("xyp-XY131")) >= 0.6);
  assert.equal(words.weigh(wordsOf("und")), null); // zu wenig Text sagt nichts
  // Name und Nummer verlesen, aber der Text gehört zu einer anderen Karte: fragen statt zählen
  m.words = words; const seen = parse([L("Sterndu", .05), L("60 KP", .05), L("MEW DE 120/165", .95)]); assert.equal(m.recognize(seen).kind, "confident");
  const r = m.recognize({ ...seen, words: wordsOf("Rasanter Flug Strahlenschwinge Wenn du als Erster am Zug bist, kannst du diese Attacke während deines ersten Zuges einsetzen. Lege deine Handkarten auf deinen Ablagestapel") });
  assert.equal(r.kind, "ambiguous"); assert.equal(r.reason, "Kartentext passt zu einer anderen Karte"); assert.ok(r.matches.some(x => x.card.id === "swsh4-168"));
});

test("Sammlung: gleiche Karten stehen einmal da, Normal und Reverse getrennt", async () => {
  const { together } = await import("../lib/collection.js"), row = (id, card, count, variant = null, language = "de", finish = "") => ({ entry: { id, card, count, variant, language, finish } });
  const g = together([row("a", "x", 1, "n"), row("b", "y", 2), row("c", "x", 3, "n", "es"), row("d", "x", 1, "r"), row("e", "x", 1), row("f", "x", 1, null, "de", "flach")]);
  assert.deepEqual(g.map(x => [x.count, x.rows.map(r => r.entry.id).join("")]), [[4, "ac"], [2, "b"], [1, "d"], [2, "ef"]]);
  assert.deepEqual(together([row("a", "x", 1, "n"), row("b", "y", 1), row("c", "x", 1, "r")], true).map(x => x.rows[0].entry.id), ["a", "c", "b"]);
});

test("Kartenform: 63 × 88 passt, alles andere nicht", async () => {
  const { shape } = await import("../lib/edgenet.js"), card = (w, h) => [[10, 20], [10 + w, 20], [10 + w, 20 + h], [10, 20 + h]];
  assert.ok(shape(card(315, 440)) < 0.002);
  assert.ok(shape(card(315, 400)) > 0.05);
  assert.ok(shape([[0, 0], [300, 0], [300, 440], [0, 380]]) > 0.1);
});

test("Kartenkanten: ruhige Kanten gelten als sicher, bewegte nicht", async () => {
  const { EdgeNet, shape } = await import("../lib/edgenet.js"), W = 600, H = 840, data = new Uint8ClampedArray(W * H * 4), true4 = [[100, 110], [500, 110], [500, 669], [100, 669]];
  // Statt der echten Netze zwei Attrappen: Die eine meldet „sitzt“, die andere will weiter schieben. Die Genauigkeit der echten Netze prüft dieser Test nicht.
  for (let i = 0; i < data.length; i += 4) { const x = i / 4 % W, y = i / 4 / W | 0, on = x >= 100 && x < 500 && y >= 110 && y < 669; data[i] = data[i + 1] = data[i + 2] = on ? 200 : 20; data[i + 3] = 255; }
  const ort = { Tensor: class { constructor(type, values, dims) { Object.assign(this, { data: values, dims }); } } }, still = n => ({ run: async () => ({ y: { data: new Float32Array(n) } }) });
  const image = { data, width: W, height: H }, r = await new EdgeNet(ort, still(8), still(8)).find(image, image, [true4]);
  r.quad.forEach((p, k) => { assert.ok(Math.hypot(p[0] - true4[k][0], p[1] - true4[k][1]) < 0.01); }); assert.ok(r.doubt < 1 && shape(r.quad) < 0.01);
  // Bewegt sich die Kante noch, gilt die Lage nicht als sicher
  const restless = { run: async () => ({ y: { data: new Float32Array(8).fill(0.5) } }) };
  assert.ok((await new EdgeNet(ort, still(8), restless).find(image, image, [true4])).doubt > 1);
});

test("Set-Symbol: Ausschnitte sind gegen Helligkeit ausgeglichen", async () => {
  const { signs, SIDE } = await import("../lib/setsign.js"), W = 600, H = 825, make = f => { const data = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < data.length; i += 4) { const x = i / 4 % W, y = i / 4 / W | 0; data[i] = data[i + 1] = data[i + 2] = f((x / 9 | 0) + (y / 9 | 0) & 1 ? 150 : 70); data[i + 3] = 255; } return { data, width: W, height: H }; };
  const quad = [[0, 0], [W, 0], [W, H], [0, H]], a = signs(make(v => v), quad), b = signs(make(v => v * 0.6 + 30), quad);
  assert.equal(a.length, 4 * SIDE * SIDE); let worst = 0; for (let i = 0; i < a.length; i++) worst = Math.max(worst, Math.abs(a[i] - b[i])); assert.ok(worst < 0.15, `${worst}`);
});

test("Set-Symbol: Liste passt zum Katalog", () => {
  const list = JSON.parse(readFileSync(new URL("../data/signs.json", import.meta.url))), sets = new Set(JSON.parse(readFileSync(new URL("../data/catalog.json", import.meta.url))).sets.map(s => s[0]));
  assert.equal(new Set(list).size, 186); assert.ok(list.every(id => sets.has(id)));
});

test("Set-Symbol: ein unsicheres Netz gibt nie den Ausschlag", async () => {
  const { judge } = await import("../lib/fusion.js"), m = new Matcher(JSON.parse(readFileSync(new URL("../data/catalog.json", import.meta.url)))), a = m.byID.get("xy1-124"), b = m.byID.get("g1-71");
  m.looks = { top: () => [{ card: a }, { card: b }], of: (_, id) => [a.id, b.id].includes(id) ? 0.8 : null }; m.signs = new Map([["xy1", 0], ["g1", 1]]);
  const f = signs => { const l = judge(m, { looks: [], numbers: [], languageHints: [], signs }, [], new Set(), () => 0); return l.find(x => x.card === a).score - l.find(x => x.card === b).score; };
  assert.equal(f([-1.5, -6]), 0); assert.ok(f([-0.05, -6]) > 2);
  // Das Netz nennt ein Set, das keine der ähnlichen Karten hat: Dann hat es sich geirrt oder kennt das richtige nicht, und es zählt nicht.
  m.signs = new Map([["xy1", 0], ["base1", 1]]); assert.equal(f([-8, -0.01]), 0);
});

test("Energieart steht im Katalog in mehreren Schreibweisen", () => {
  const type = id => energyType(Object.values(matcher.byID.get(id).names));
  assert.deepEqual(["sve-006", "sv01-258", "mee-014", "SVB-FIG", "CSMPiC-021"].map(type), [5, 5, 5, 5, 5]);
  assert.deepEqual(["swsh4-164", "me03-087", "sv04-182", "ex13-97"].map(type), [-1, -1, -1, -1]); // Spezial-Energien, auch mit Art im Namen
  assert.ok(matcher.isBasic(matcher.byID.get("sv01-258")) && !matcher.isBasic(matcher.byID.get("sm6-117")));
});
const energyStage = () => {
  const file = readFileSync(new URL("../data/looks.bin", import.meta.url)), m = new Matcher(catalog), list = JSON.parse(readFileSync(new URL("../data/signs.json", import.meta.url)));
  m.looks = new Looks(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), m.cards); m.signs = new Map(list.map((id, i) => [id, i]));
  return ({ pictures, type = null, sign = null, sure = -0.05, texts, times = 2 }) => {
    const looks = new Float32Array(m.looks.count).fill(.2), types = Float32Array.from({ length: 27 }, (_, k) => type == null ? (k < 18 ? .5 : .11) : k < 18 ? (k % 9 === type ? .9 : .5) : k - 18 === type ? .9 : .01), a = new Accumulator();
    for (const [id, v] of Object.entries(pictures)) looks[m.looks.row.get(id)] = v;
    const signs = sign && Float32Array.from(list, id => id === sign ? sure : -6);
    for (let i = 0; i < times; i++) a.add({ ...parse(texts), looks, types, signs });
    const r = m.recognize(a.merged); return r.kind === "confident" && r.settled ? r.matches[0].card.id : "prüfen";
  };
};
test("Spezial-Energie: Name und Bild zählen wie bei jeder anderen Karte", () => {
  const see = energyStage(), name = L("Medizin-Energie", .08);
  assert.equal(see({ pictures: { "sv04-182": .81, "SV3a-062": .79 }, texts: [name, L("182/162", .95)] }), "sv04-182"); // eine Ziffer der Gesamtzahl verlesen
  assert.equal(see({ pictures: { "sv04-182": .3 }, texts: [name] }), "prüfen"); // Name ohne passendes Bild
  const plasma = { "bw8-127": .82, "bw9-106": .84, "bw10-91": .84 }; // dreimal dieselbe Karte in drei Sets
  assert.equal(see({ pictures: plasma, texts: [L("Plasma-Energie", .08)], times: 3 }), "prüfen");
  assert.equal(see({ pictures: { "hgss4-90": .75 }, texts: [L("ENERGIE", .05)], times: 3 }), "hgss4-90"); // nur das Wort lesbar, Bild unverwechselbar
});
test("Basis-Energie: Das Set entscheidet nur die Nummer oder das klare Set-Symbol", () => {
  const see = energyStage(), texts = [L("ENERGY", .05)], twins = { "col1-88": .94, "hgss1-115": .93, "xy1-132": .92 };
  assert.equal(see({ pictures: twins, type: 0, texts }), "prüfen"); // Art sicher, Set nicht
  assert.equal(see({ pictures: twins, type: 0, texts, sign: "hgss1" }), "hgss1-115");
  assert.equal(see({ pictures: twins, type: 0, texts, sign: "hgss1", times: 1 }), "prüfen"); // eine Aufnahme genügt nicht
  assert.equal(see({ pictures: twins, type: 0, texts, sign: "hgss1", sure: -.7 }), "prüfen"); // Set-Symbol unsicher
  assert.equal(see({ pictures: twins, type: 0, texts, sign: "dp2" }), "prüfen"); // Set ohne diese Energie
  assert.equal(see({ pictures: twins, type: 5, texts, sign: "hgss1" }), "prüfen"); // Symbol zeigt eine andere Art als das Bild
  assert.notEqual(see({ pictures: twins, type: 0, texts: [...texts, L("88/95", .95)], sign: "hgss1" }), "hgss1-115"); // Nummer widerspricht dem Set-Symbol
  assert.equal(see({ pictures: twins, type: 0, texts: [...texts, L("132132", .97)], sign: "hgss1" }), "prüfen"); // verstümmelte Nummer, die zu einer anderen der drei passt
  const water = { "bw1-107": .7, "tk-xy-su-1": .67 }, foot = t => [...texts, L(t, .95)];
  assert.equal(see({ pictures: water, type: 2, texts: foot("107/114"), times: 1 }), "bw1-107");
  assert.equal(see({ pictures: { "sve-001": .75, "sve-009": .75 }, type: 0, texts: foot("SVE EN 001"), times: 1 }), "prüfen"); // 001 und 009 zeigen dasselbe, eine Ziffer trennt sie
});
test("Basis-Energie: Setkürzel mit verlesener Sprache und unmögliche Nummern", () => { // echte Fotos p29 und f41
  const foot = (...lines) => { const e = parse([L("Basis--Energie", .1), ...lines]); return [e.codes, e.numbers.map(n => n.number), e.rough, e.energy]; };
  assert.deepEqual(foot(L("SVEN 001", .9)), [["SVE"], ["1"], [], true]); // nicht „SV EN 001“
  assert.deepEqual(foot(L("SVEN 01", .91)), [["SVE"], [], [], true]); // eine Ziffer fehlt: 001, 010 und 017 wären möglich
  assert.deepEqual(foot({ text: "SVEu", x: .11, y: .93 }, { text: "001", x: .17, y: .94 }), [["SVE"], ["1"], [], true]);
  assert.deepEqual(foot(L("SVE DE 005", .95)), [["SVE"], ["5"], [], true]); assert.deepEqual(foot(L("SVE 093", .95)), [["SVE"], [], ["093"], true]);
  const m = new Matcher(catalog); m.looks = { row: new Map(), of: () => null, top: () => [{ card: m.cards[0], score: 0 }] };
  const see = (type, ...feet) => { const a = new Accumulator(); for (const f of feet) a.add({ ...parse([L("Basis--Energie", .1), L(f, .95)]), looks: new Float32Array(1), types: Float32Array.from({ length: 27 }, (_, k) => k < 18 ? (k % 9 === type ? .85 : .5) : k - 18 === type ? .9 : .01) }); const r = m.recognize(a.merged); return r.kind === "confident" && r.settled ? r.matches[0].card.id : "prüfen"; };
  assert.equal(see(2, "SVE 093", "SVE 043"), "sve-003");
  assert.equal(see(2, "SVE 093"), "prüfen"); // eine Lesung genügt nicht
  assert.equal(see(5, "SVE 093", "SVE 043"), "prüfen"); // zu dieser Art passt keine Nummer
  assert.equal(see(2, "SVE 093", "SVE 091"), "prüfen"); // die Lesungen führen zu verschiedenen Karten (003 und 011)
});
test("Kamera neu gestartet: schwarze Bilder am Anfang zählen die liegende Karte nicht noch einmal", () => {
  const card = { x: .5, y: .5, area: .4, hash: [1, 2] }, lines = [L("Entwickelt sich aus Glutexo", .04), L("Glurak 120 KP", .07), L("Schwäche Resistenz Rückzugskosten", .88), L("4/102", .97), L("©1995, 96, 98 Nintendo ©1999 Wizards", .97)];
  const count = pause => {
    const e = new ScanEngine(matcher, { stand: true }), out = []; let t = 0; const show = (n, c) => { for (let i = 0; i < n; i++) if (e.observe(t += .07, c)) { const r = e.finishedReading(parse(lines)); if (r) out.push(r.type); } };
    show(12, card); t += 30; if (pause) e.pause(t + .9); show(8, null); show(20, card); show(8, null); show(12, card); return out;
  };
  assert.deepEqual(count(true), ["accepted", "accepted"], "nur das spätere Wegnehmen zählt"); assert.equal(count(false).length, 3);
});
test("Beste Bildtreffer ohne volles Sortieren: gleiche Reihenfolge, auch bei Gleichstand", () => {
  let x = 1; const next = () => (x = x * 16807 % 2147483647) / 2147483647, scores = Float32Array.from({ length: 3000 }, () => Math.round(next() * 200) / 200), view = { cards: scores, owners: scores.map((_, i) => i) };
  for (const n of [1, 4, 60, 5000]) {
    const want = Array.from(scores.keys()).sort((a, b) => scores[b] - scores[a]).slice(0, n).map(i => scores[i]), places = []; const got = Looks.prototype.top.call({ ...view, cards: new Proxy([], { get: (_, i) => (places.push(+i), 0) }) }, scores, n);
    assert.deepEqual(got.map(m => m.score), want); assert.deepEqual(places, Array.from(scores.keys()).sort((a, b) => scores[b] - scores[a]).slice(0, n));
  }
});
test("Scanbilder: aus der Liste erst heraus, wenn sie sicher abgelegt sind", async () => {
  const base = new Map(); let full = false;
  const store = { set: async (id, v) => { if (full) throw new Error("voll"); base.set(id, v); }, get: async ids => ids.map(id => base.get(id)), clean: async keep => { for (const id of base.keys()) if (!keep.has(id)) base.delete(id); } };
  const p = new Pictures(store), items = [{ id: "a", image: "bild-a" }, { id: "b", image: "bild-b" }], saved = list => JSON.parse(JSON.stringify(p.slim(list)));
  assert.equal(saved(items)[0].image, "bild-a"); await p.keep(items); assert.deepEqual(saved(items), [{ id: "a" }, { id: "b" }]);
  items[0].image = "neu-a"; assert.equal(saved(items)[0].image, "neu-a", "geändertes Bild"); full = true; await p.keep(items); assert.equal(saved(items)[0].image, "neu-a", "Datenbank voll: bleibt in der Liste");
  full = false; await p.keep(items); const later = saved(items), q = new Pictures(store); later.push({ id: "c", image: "" }); await q.fill(later); assert.deepEqual(later.map(i => i.image), ["neu-a", "bild-b", ""]);
  await q.clean(["b"]); assert.deepEqual([...base.keys()], ["b"]);
});
test("Kartenständer: zwei Karten hintereinander zu schnell weitergeschoben, keine geht still verloren", () => {
  const picture = n => ({ x: .5, y: .5, area: 1, hash: [n * 7919, n * 104729], cells: Array.from({ length: 72 }, (_, i) => Math.sin(i * n) * 1.4) }), glumanda = { lines: [L("Glumanda", .05), L("MEW DE 004/165", .95)] };
  const run = (...early) => {
    const e = new ScanEngine(matcher, { stand: true, fastAccept: true }), out = []; let t = 0, n = 1;
    const read = () => { for (let i = 0; i < 30; i++) if (e.observe(t += .07, { ...picture(n), moving: false })) break; };
    for (const [c, tag] of early) { read(); n++; e.observe(t += .07, { ...picture(n), moving: true }); assert.equal(e.finishedReading(parse(c.lines), tag), null); }
    read(); const last = e.finishedReading(parse(glurak.lines)); for (let m; (m = e.takeMissed());) out.push(`${m.outcome.type} ${m.outcome.matches[0].card.id} ${m.tag}`); return [...out, `${last.type} ${last.matches[0].card.id}`];
  };
  assert.deepEqual(run([bisasam, "Bild 1"], [glumanda, "Bild 2"]), ["accepted sv03.5-001 Bild 1", "accepted sv03.5-004 Bild 2", "accepted sv03.5-006"]);
  assert.deepEqual(run([bisasam, "Bild 1"], [bisasam, "Bild 2"]), ["accepted sv03.5-001 Bild 1", "accepted sv03.5-006"], "nur verrutscht: einmal");
});

test("Gleiches Bild in zwei Sets: Text, der nur in der Datenbank fehlt, gibt nie den Ausschlag", async () => { // im virtuellen Kartenständer falsch gezählt
  const { Words, wordsOf } = await import("../lib/words.js"), read = f => { const b = readFileSync(new URL(`../data/${f}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
  const m = new Matcher(catalog), looks = new Float32Array(m.cards.length).fill(.2); m.looks = new Looks(read("looks.bin"), m.cards); m.words = new Words(read("words.bin"), m.cards);
  looks[m.looks.row.get("2022swsh-10")] = .66; looks[m.looks.row.get("swsh4-57")] = .65;
  const words = new Set(["Schwebe", "Mini-Stromstoß", "hat es keine Rückzugskosten", "mindestens"].flatMap(t => [...wordsOf(t)]));
  const a = new Accumulator(); for (let i = 0; i < 3; i++) a.add({ ...parse([]), looks, words });
  assert.equal(m.recognize(a.merged).kind, "ambiguous");
});

test("Gezielte Prüfung der Nummer trennt Karten mit gleichem Namen und Bild", () => {
  const file = readFileSync(new URL("../data/looks.bin", import.meta.url)), m = new Matcher(catalog), looks = new Float32Array(m.cards.length).fill(.2);
  m.looks = new Looks(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), m.cards);
  looks[m.looks.row.get("sv01-137")] = .66; looks[m.looks.row.get("sv04.5-063")] = .66;
  const seen = scores => { const a = new Accumulator(), e = { ...parse([L("Mastifioso", .05)]), hp: 130, looks }; a.add(e); const texts = m.printedNumbers(a.merged); for (const s of scores) a.add({ ...e, proof: { texts, scores: texts.map(t => s[t] ?? -20) } }); return [a.merged, texts]; };
  const [first, texts] = seen([]); assert.ok(texts.includes("137/198") && texts.includes("063/091")); assert.equal(m.numberSide(first), "left"); assert.equal(m.recognize(first).kind, "ambiguous");
  const r = m.recognize(seen([{ "063/091": -2 }])[0]); assert.deepEqual([r.kind, r.matches[0].card.id], ["confident", "sv04.5-063"]);
  assert.equal(m.recognize(seen([{ "063/091": -2, "137/198": -5 }])[0]).kind, "ambiguous"); // zu knapp
  assert.equal(m.recognize(seen([{ "063/091": -9 }])[0]).kind, "ambiguous"); // Nummer passt nicht wirklich
  assert.equal(m.recognize(seen([{ "063/091": -2 }, { "137/198": -2 }])[0]).kind, "ambiguous"); // Aufnahmen widersprechen sich
});

test("Gedruckte Nummer je Generation und Seite", () => {
  const print = id => matcher.printed(matcher.byID.get(id));
  assert.deepEqual([print("sv03.5-006"), print("base1-4"), print("swsh4-57"), print("SV-P-217"), print("swshp-SWSH050")], [["006/165"], ["4/102"], ["057/185"], ["217/SV-P"], ["SWSH050"]]);
  assert.match(print("swsh12.5gg-GG01")[0] ?? "", /^GG01\/GG70$/); assert.deepEqual(print("svp-208"), []); // Promos ohne Gesamtzahl lassen sich so nicht prüfen
});

test("Zeichenkette mit der Texterkennung vergleichen", async () => {
  const { spotter } = await import("../lib/ocr.js"), characters = [..."0123456789/ab"], classes = characters.length + 1;
  const show = text => { const steps = text.length * 2 + 1, data = new Float32Array(steps * classes).fill(.001); for (let s = 0; s < steps; s++) data[s * classes + (s % 2 ? characters.indexOf(text[(s - 1) / 2]) + 1 : 0)] = .98; return spotter({ dims: [1, steps, classes], data }, characters); };
  const seen = show("ab112/167"); assert.ok(seen("112/167") > -.1); assert.ok(seen("113/167") < -5);
  assert.ok(seen("12/167") < -5); assert.ok(seen("112/16") < -5); // nur ein Teil der Nummer
  assert.equal(seen("X12/167"), -99);
});
test("Schäden beim Scannen: Fundstellen haben einen Ort, Einzelnes und Schwaches zählt nicht", async () => {
  const { places, spots, suggestion } = await import("../lib/damage.js"), map = new Float32Array(3 * 60 * 82), mark = (k, x0, y0, x1, y1, p) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) map[k * 4920 + y * 60 + x] = p; };
  assert.deepEqual(places(map), { places: [], total: 0 });
  mark(0, 55, 2, 58, 5, .95); mark(0, 20, 40, 40, 60, .3); mark(0, 30, 70, 31, 71, .95);
  const seen = places(map); assert.deepEqual(seen.places.map(p => p.slice(0, 2)), [[0, "or"]]); assert.equal(spots(seen.places), "Ecke oben rechts");
  assert.deepEqual([suggestion(seen), suggestion({ places: seen.places, total: 4 }), suggestion({ places: seen.places, total: 40 })], ["GD", "EX", "LP"]); // nie „fehlerfrei“
  const { areas } = await import("../lib/damage.js"), box = w => [0, 0, w, .1], spread = { places: [[0, "ol", box(.1)], [0, "or", box(.1)], [0, "u", box(.1)], [1, "l", box(.1)]], total: 12 };
  assert.deepEqual(areas(spread).map(a => a.slice(0, 2)), [["Ecken", "EX"], ["Kanten", "EX"], ["Flecken", "EX"]]); assert.equal(suggestion(spread), "EX"); // viele kleine Stellen machen keine schlechte Karte
  const bad = { places: [[0, "ol", box(.1)], [1, "l", box(.9)]], total: 40 }; assert.deepEqual(areas(bad).map(a => a.slice(0, 2)), [["Ecken", "EX"], ["Flecken", "LP"]]); assert.equal(suggestion(bad), "LP"); // der schwächste Bereich zählt
});

test("Schäden beim Scannen: Schatten und Farbstich gleicht die App aus, eine weiße Stelle bleibt", async () => {
  const { prepare, VIEW: [w, h] } = await import("../lib/damage.js"), original = new Uint8ClampedArray(4 * w * h).fill(120), photo = original.slice();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = 4 * (y * w + x), s = .3 + .4 * x / w; for (let c = 0; c < 3; c++) photo[o + c] = (x > 300 && x < 312 && y > 300 && y < 312 ? 230 : 120) * s * (c === 2 ? .7 : 1); }
  const { view } = prepare(photo, original), at = (x, y) => [...view.data.slice(4 * (y * w + x), 4 * (y * w + x) + 3)];
  assert.ok(at(100, 300).every(v => Math.abs(v - 120) < 20), at(100, 300).join()); assert.ok(at(306, 306).every(v => v > 190), at(306, 306).join());
});

test("Mögliche Schäden gehören zu einem Exemplar und ändern den Zustand nie von selbst", async () => {
  const { Collection } = await import("../lib/collection.js"), c = new Collection(), damage = { places: [[0, "ol", [0, 0, .1, .1]]], total: 5, at: 1, key: "k" };
  const a = c.add({ card: "base1-4", language: "de", finish: "" }); c.add({ card: "base1-4", language: "de", finish: "" });
  const e = c.harm(a.id, "base1-4", damage); assert.deepEqual([c.count, c.entries.length, e.count, e.condition], [2, 2, 1, ""]);
  assert.equal(c.add({ card: "base1-4", language: "de", finish: "" }).damage, undefined);
  const back = new Collection(Collection.parse(JSON.parse(JSON.stringify(c.export())))); assert.deepEqual(back.get(e.id).damage, damage);
  assert.equal(Collection.parse({ ...c.export(), entries: [{ ...c.get(e.id), damage: { places: [[9, "x", []]], total: 1, at: 1 } }] })[0].damage, undefined);
  c.unharm(e.id); assert.equal(c.entries.length, 1); assert.equal(c.count, 3);
});
test("Sicherung auf GitHub behält Hinweise auf Schäden und bleibt dabei gleich", () => {
  const damage = { places: [[0, "ol", [0, 0, .1, .1]]], total: 5, at: 1, key: "k" }, e = { id: "a", card: "base1-4", language: "de", finish: "", variant: null, condition: "", count: 1, added: 1, damage }, text = write([e]), back = read(text);
  assert.deepEqual(back[0].damage, damage); assert.equal(write(back), text);
});
test("Anderes Jahr aufgedruckt und keine Nummer lesbar: nachfragen statt zählen", () => { // im virtuellen Kartenständer falsch gezählt: abgeschnittene Promo
  const file = readFileSync(new URL("../data/looks.bin", import.meta.url)), m = new Matcher(catalog), looks = new Float32Array(m.cards.length).fill(.2);
  m.looks = new Looks(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), m.cards); looks[m.looks.row.get("xy5-118")] = .56;
  const see = year => { const a = new Accumulator(); for (let i = 0; i < 2; i++) a.add({ ...parse([L("Bibarel", .04), L("HP 120", .05)]), hp: 120, year, looks }); return m.recognize(a.merged); };
  assert.deepEqual([see(2015).kind, see(2015).matches[0].card.id], ["confident", "xy5-118"]); assert.equal(see(2022).kind, "ambiguous");
});
test("Schlecht eingestellter Ausschnitt: Kartenwechsel fallen beim Nachlesen auf, dieselbe Karte zählt nicht noch einmal", () => {
  const e = new ScanEngine(matcher, { stand: true }), out = []; let t = 0; const base = Array.from({ length: 64 }, (_, i) => i % 2 ? .8 : -.8);
  const show = (lines, shade, moving) => { const cells = base.map((v, i) => i < 16 ? v + shade : v); for (let i = 0; i < 14; i++) if (e.observe(t += .07, { x: .5, y: .5, area: 1, hash: [0, 0], cells, moving: moving && i < 3 })) { const r = e.finishedReading(parse(lines)); if (r) out.push(r.type + " " + r.matches[0].card.id); } };
  const a = [L("Flampivian", .05), L("KP 140", .05), L("035/167", .95)], b = [L("Knirps", .05), L("KP 70", .05), L("198/198", .95)];
  const first = () => { show(a, 0, false); }; first(); assert.equal(out.length, 1); show(a, 0, true); assert.equal(out.length, 2); assert.match(out[1], /^same /);
  show(b, .5, true); assert.equal(out.length, 3); assert.match(out[2], /^accepted /); assert.notEqual(out[2].split(" ")[1], out[0].split(" ")[1]);
  const n = out.length; show(b, .5, false); assert.equal(out.length, n); assert.equal(e.blind, 1); e.hold(); assert.equal(e.blind, 0);
});
test("Ausschnitt stellt sich von selbst nach, springt aber nicht", () => {
  const box = (x, y, w) => [[x - w / 2, y - w * .7], [x + w / 2, y - w * .7], [x + w / 2, y + w * .7], [x - w / 2, y + w * .7]], frame = { x: 500, y: 700, w: 400 }, f = new Framing();
  assert.equal(f.add(box(510, 690, 344), frame), null); assert.equal(f.add(box(510, 690, 344), frame), null); // liegt gut
  assert.equal(f.add(box(400, 700, 340), frame), null); assert.equal(f.add(box(505, 700, 340), frame), null); assert.equal(f.add(box(400, 700, 340), frame), null); // einzelne Ausreißer
  const to = f.add(box(404, 702, 338), frame); assert.ok(Math.abs(to.x - 404) < 1 && Math.abs(to.w - 338) < 1); assert.equal(f.add(box(404, 702, 338), { x: to.x, y: to.y, w: to.w / .86 }), null);
  f.reset(); f.add(box(400, 700, 340), frame); assert.equal(f.add(box(600, 700, 340), frame), null, "zwei verschiedene Lagen"); f.reset(); f.add(box(500, 700, 344), frame); f.add(box(500, 700, 240), frame); assert.ok(f.add(box(500, 700, 242), frame), "zu klein");
});
test("Wartet kurz, solange die Kamera scharfstellt", () => {
  const picture = (soft, light) => { const width = 60, data = new Uint8ClampedArray(width * width * 4); for (let i = 0; i < width * width; i++) data[i * 4 + 1] = light * (128 + 90 * Math.max(-1, Math.min(1, Math.sin(i % width * .9) / soft))); return { data, width, height: width }; };
  const s = sharpness(picture(.1, 1)); assert.ok(s > sharpness(picture(1, 1)) * 1.1); assert.ok(Math.abs(sharpness(picture(.1, .6)) / s - 1) < .05);
  const f = new Focus(); assert.equal(f.rising(0, 1), false); assert.equal(f.rising(.1, 1.05), false); assert.equal(f.rising(.2, 1.3), true); assert.equal(f.rising(.6, 1.3), false); assert.equal(f.blurred(), false); for (let i = 0; i < 3; i++) f.good(); f.reset(); f.rising(5, .4); assert.equal(f.blurred(), true); f.rising(6, .8); assert.equal(f.blurred(), false);
  const wait = focusing => { const e = new ScanEngine(matcher, { stand: true }); let t = 0; while (!e.observe(t += .07, { x: .5, y: .5, area: 1, hash: [1, 2], focusing }) && t < 3); return t; };
  assert.ok(wait(false) < .5); assert.ok(wait(true) > 1 && wait(true) < 1.3);
});

test("Basis-Energie ohne Nummer: Eine unlesbare Aufnahme dazwischen macht das Fach nicht leer", async () => { // Protokoll 30.12.: Feuer-Energie von 2020
  const { readFreely } = await import("../lib/framing.js"), good = parse([L("Basis-Energie", .04), L("ENERGIE", .05), L("©2020 Pokémon/Nintendo/Creatures/GAME FREAK", .97)]), nothing = parse([]);
  assert.equal(good.energy, true); assert.equal(good.numbers.length, 0);
  const e = new ScanEngine({ recognize: () => ({ kind: "none", matches: [] }) }, { stand: true }), card = { x: .5, y: .5, area: 1, hash: [1, 2] }; let t = 0;
  const read = lines => { for (let i = 0; i < 20; i++) if (e.observe(t += .07, card)) { e.finishedReading(lines); return e.sawCard; } };
  assert.deepEqual([read(nothing), read(good), read(nothing), read(nothing)], [false, true, true, true]);
  assert.deepEqual([0, 1, 2, 3].map(n => readFreely(n, true)), [false, true, false, true]); assert.deepEqual([0, 1].map(n => readFreely(n, null)), [true, false]);
  assert.deepEqual([readFreely(2, true, true), readFreely(3, true, false)], [true, false], "bleibt bei der Art, die lesbar war");
});
test("Ausrichten: Schon die erste Karte rückt den Ausschnitt zurecht, danach erst zwei gleiche", () => {
  const box = (x, y, w) => [[x - w / 2, y - w * .7], [x + w / 2, y - w * .7], [x + w / 2, y + w * .7], [x - w / 2, y + w * .7]], frame = { x: 500, y: 700, w: 400 }, f = new Framing();
  const to = f.add(box(420, 700, 270), frame); assert.ok(to && Math.abs(to.x - 420) < 1 && f.known); assert.equal(f.add(box(420, 700, 270), frame), null); assert.ok(f.add(box(420, 700, 270), frame));
});
test("Bericht 31.12.: Metall ohne Nummer, Feuerenergie 98/102 und Flegmon δ", () => {
  const file = readFileSync(new URL("../data/looks.bin", import.meta.url)), m = new Matcher(catalog); m.looks = new Looks(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), m.cards);
  const like = (id, by = 1) => { const { size, features, count, lengths } = m.looks, r = m.looks.row.get(id), out = new Float32Array(count); for (let i = 0; i < count; i++) { let s = 0; for (let k = 0; k < size; k++) s += features[r * size + k] * features[i * size + k]; out[i] = by * s / lengths[r] / lengths[i]; } return out; };
  const net = (type, v) => Array.from({ length: 9 }, (_, i) => i === type ? v : (1 - v) / 8), see = (lines, looks, types, times) => { const a = new Accumulator(); for (let i = 0; i < times; i++) a.add({ ...parse(lines), looks, types: Float32Array.from(types) }); return m.recognize(a.merged); };
  // Der Bildvergleich des Symbols hält Metall für Kampf, das Netz ist sich sicher
  const metal = energyType(["Metall-Energie"]), raw = Array.from({ length: 9 }, (_, i) => i === 5 ? .86 : i === 1 ? .84 : i === metal ? .7 : .8), blurred = [...raw, ...raw], foot = [L("ENERGIE", .04), L("©2020 Pokemon/Nin Nintendo", .97)];
  const wrong = Array.from({ length: 9 }, (_, i) => i === 5 ? .9 : i === metal ? .7 : .8); assert.equal(see(foot, like("swsh12.5-159", .75), [...wrong, ...wrong, ...net(metal, .9)], 3).matches[0].card.id, "energie-metall"); // auch gegen einen klar falschen Bildvergleich
  let r = see(foot, like("swsh12.5-159", .75), [...blurred, ...net(metal, .9)], 3); assert.deepEqual([r.kind, r.matches[0].card.id], ["confident", "energie-metall"]);
  assert.equal(see(foot, like("swsh12.5-159", .75), [...blurred, ...net(metal, .6)], 3).kind, "ambiguous"); // unsicheres Netz genügt nicht
  assert.equal(see(foot, like("swsh12.5-157", .75), [...blurred, ...net(metal, .9)], 3).matches[0]?.card.id === "energie-metall", false); // Kartenbild widerspricht
  r = see([L("ENERGIE", .04)], like("swsh12.5-159", .75), [...blurred, ...net(metal, .9)], 3); assert.deepEqual([r.kind, ...r.matches.slice(0, 2).map(x => x.card.id)], ["ambiguous", "energie-metall", "swsh12.5-159"]); // die gewöhnliche steht vor dem Holo
  const fire = Array.from({ length: 9 }, (_, i) => i === 1 ? .96 : .85);
  r = see([L("ENERGY", .09), L("98/102", .95)], like("gym1-128", .94), [...fire, ...fire, ...net(1, .96)], 2); assert.deepEqual([r.kind, r.matches[0].card.id], ["confident", "base1-98"]);
  m.words = { weigh: () => ({ total: 20, share: () => 0, score: new Map([[0, 20]]) }) };
  const slow = [L("Flegmon", .06), L("50 KP", .06), L("83/113", .96)], text = looks => { const a = new Accumulator(); for (let i = 0; i < 2; i++) a.add({ ...parse(slow), looks, words: new Set(["a"]) }); return m.recognize({ ...a.merged, words: new Set(["a"]) }); };
  r = text(like("ex11-83", .93)); assert.deepEqual([r.kind, r.matches[0].card.id], ["confident", "ex11-83"]); assert.equal(text(like("ex11-83", .7)).kind, "ambiguous");
});
test("Energie ohne Nummer wird nicht angelernt, gelesene Nummern stehen beim Auswählen oben", () => { // Bericht 30.12.: Feuerenergie 107/111 als „ohne Nummer“ eingetragen
  let list = [{ id: "a", card: "energie-feuer", wrong: "neo1-107" }, { id: "b", card: "base1-98", wrong: "PMCG1-098" }];
  const l = new Learned({ get: () => list, set: v => { list = v; } }, () => true);
  assert.deepEqual(l.doubts("neo1-107"), []); assert.deepEqual(l.doubts("PMCG1-098"), ["base1-98"]);
  assert.equal(l.teach({ id: "c", card: "energie-feuer", wrong: "neo1-107" }), false); assert.deepEqual(l.doubts("neo1-107"), []);
  const ids = matcher.numberedEnergies(["ENERGIE", "Illus. Keiji Kinebuchi", "107/111"]).map(c => c.id); assert.ok(ids.includes("neo1-107") && ids.every(id => !id.startsWith("energie-")) && ids.length < 5, ids.join());
  assert.deepEqual(matcher.numberedEnergies(["©2022 Pokémon"]), []);
});
test("Kartenbilder der Energien: Katalog, zweite Quelle, sonst das eigene Foto", async () => {
  const { catalogPicture, isGerman } = await import("../lib/cards.js");
  assert.equal(catalogPicture("energie-metall", null), "https://assets.tcgdex.net/de/swsh/swsh12.5/159/low.webp"); assert.equal(catalogPicture("energie-fee", null), null);
  assert.equal(catalogPicture("sve-002", { image: undefined }), "https://images.scrydex.com/pokemon/sve-2/small"); assert.equal(catalogPicture("sve-016", null, true), "https://images.scrydex.com/pokemon/sve-16/large");
  assert.equal(catalogPicture("neo1-107", { image: "https://x/neo1/107" }, true), "https://x/neo1/107/high.webp"); assert.equal(catalogPicture("SC1a-098", null), null);
  const at = (l, p) => `https://assets.tcgdex.net/${l}/${p}`, fossil = { image: at("en", "base/base3/54") }, of = (...a) => pictureSources(...a).filter(u => u.includes("tcgdex")).map(u => u.slice(26)); // die zweite Quelle hat einen eigenen Test
  assert.deepEqual(of("base3-54", fossil, false, "de"), ["de/base/base3/54/low.webp", "en/base/base3/54/low.webp"]); assert.deepEqual(of("base3-54", fossil, false, "en"), ["en/base/base3/54/low.webp"]);
  assert.deepEqual(of("base1-58", { image: at("en", "base/base1/58") }, false, "de"), ["en/base/base1/58/low.webp"], "vom Grundset gibt es kein deutsches Bild");
  assert.deepEqual(of("sv04-022", { image: at("de", "sv/sv04/022") }, false, "de"), ["de/sv/sv04/022/low.webp", "en/sv/sv04/022/low.webp"]); assert.deepEqual(pictureSources("SC1a-098", null), []);
  assert.ok(isGerman(at("de", "base/base3/54/low.webp")) && !isGerman(at("en", "base/base3/54/low.webp")) && !isGerman(at("de", "sv/sv04/022/low.webp")));
});

const { signsOf, stampName, subtypeName, foilName } = await import("../lib/variant-signs.js"), { stampInPicture, stampArea, unstamp, unnumber, repairOf } = await import("../lib/unstamp.js");
test("Ausführungen: Jede sagt, woran man sie erkennt, auf Deutsch und Englisch gleich", () => {
  const say = (info, ...v) => { const i = { category: "Pokémon", ...info, variants_detailed: v.map((x, n) => ({ variantId: `v${n}`, ...x })) }, list = variants(i); return list.map(o => ({ name: o.name, ...signsOf(o, list, i, shineOf(i, o).area) })); };
  const neo = say({ id: "neo1-81", set: { id: "neo1" } }, { type: "Normal" }, { type: "Normal", stamp: ["1. Auflage"] });
  assert.match(neo[0].text.join(), /Ohne Stempel.*Links unter dem Bild/); assert.match(neo[1].text.join(), /Mit Stempel.*links unter dem Bild/);
  assert.ok(neo[0].spot && !neo[0].has && neo[1].has && !neo[0].missing && !neo[1].missing);
  const japan = say({ id: "E1-001", set: { id: "E1" } }, { type: "Normal" }, { type: "Normal", stamp: ["1st edition"] }); assert.equal(japan[0].spot, null); assert.match(japan[1].missing, /Stempel/);
  const old = [["schattenlos", "shadowless"], ["unbegrenzt", "unlimited"], ["Copyright 1999-2000", "1999-2000-copyright"]].map(l => l.map(subtype => say({ id: "base1-4", set: { id: "base1" } }, { type: "Holo", subtype }, { type: "Holo" })[0]));
  for (const [de, en] of old) assert.deepEqual(de, en); assert.match(old[0][0].text.join(), /fehlt der Schatten/); assert.match(old[2][0].text.join(), /1999–2000/);
  assert.deepEqual([foilName("Kosmos"), foilName("cosmos"), stampName("Mitarbeiter"), stampName("staff"), stampName("worlds-2024"), subtypeName("no-rarity")], ["Kosmos-Muster", "Kosmos-Muster", "Staff", "Staff", "Weltmeisterschaft 2024", "Ohne Seltenheitszeichen"]);
  const ex = say({ id: "ex11-20", set: { id: "ex11" } }, { type: "Normal" }, { type: "Normal", stamp: ["Set-Logo"] })[1]; assert.equal(ex.name, "Holo · Set-Logo"); assert.match(ex.text.join(), /Nur das Bild glänzt.*„Reverse Holo“.*Logo des Sets/);
  for (const v of say({ id: "x-1", set: { id: "x" } }, { type: "Holo", foil: "Neu" }, { type: "Normal", stamp: ["irgendwer"] })) { assert.ok(v.text.length > 1); assert.ok(v.missing); }
});
test("Katalogbild: Stempel und Nummer verschwinden, der Rest bleibt", () => {
  assert.deepEqual([repairOf("neo1-81", true), repairOf("neo1-81", false), repairOf("gym2-107", true), repairOf("energie-metall", false), repairOf("sv01-1", true)], ["stempel", "", "", "nummer", ""]);
  assert.deepEqual([repairOf("base2-39", true, true), repairOf("base2-20", true, true), repairOf("base2-20", true)], ["stempel", "", "stempel"]); // das deutsche Bild von Blitza trägt keinen, das englische schon
  for (const id of ["base1-4", "base1-98", "neo4-113", "gym1-132"]) { const [x, y] = stampInPicture(id); assert.ok(x > 10 && x < 460 && y > 20 && y < 660, id); }
  const [, , w, h] = stampArea([22, 369], 600), data = new Uint8ClampedArray(w * h * 4), at = (x, y) => (y * w + x) * 4;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(Math.hypot(x - w / 2, y - 27 / 62 * w) < 10 ? [10, 10, 10, 255] : [200, 120 + (x * 7 + y * 3) % 5, 60, 255], at(x, y));
  assert.ok(unstamp({ data, width: w, height: h })); assert.ok(Math.abs(data[at(w >> 1, Math.round(27 / 62 * w))] - 200) < 12); assert.equal(data[0], 200);
  const W = 600, H = 825, d = new Uint8ClampedArray(W * H * 4).fill(200); for (const [x, y] of [[60, 785], [120, 790], [195, 812]]) d[(y * W + x) * 4] = 0; unnumber({ data: d, width: W }); assert.ok(d.every(v => v === 200));
});

const { pileOf } = await import("../lib/pile.js");
test("Stapelzähler: Pause, von Hand neu, unsichere zählen mit", () => {
  const at = (...seconds) => seconds.map(s => ({ at: new Date(1.8e12 - s * 1000).toISOString(), card: s % 2 ? "x" : null }));
  assert.deepEqual([pileOf([]), pileOf(at(0)), pileOf(at(0, 4, 8, 100)), pileOf(at(0, 4, 130, 134)), pileOf(at(0, 119, 238))], [0, 1, 4, 2, 3]);
  assert.equal(pileOf(at(0, 4, 8), at(6)[0].at), 2); assert.equal(pileOf(at(0, 4), at(0)[0].at), 0);
  assert.equal(pileOf(at(...Array.from({ length: 10000 }, (_, i) => i * 4))), 10000);
});
test("Hartes Licht: Normale Karten bleiben normal, weil der Stapel davor die Grenzen nachzieht (Protokoll 1.1.)", async () => {
  const { finishOf, calm, Ground } = await import("../lib/shine.js"), f = (id, pattern, match, sharp, wheel, light, base = null) => finishOf({ pattern, match, sharp, wheel, light, base }, { set: { id }, category: "Pokemon" });
  assert.deepEqual([f("swsh12", 5.91, .71, .59, .06, 196), f("swsh9", 4.89, .53, .57, .04, 202), f("sv04", 5.59, .71, .49, .02, 233), f("sv04", 4.64, .75, .51, .07, 235)], ["flach", "flach", "flach", "flach"]);
  assert.deepEqual([f("swsh12", 7.67, .81, .52, 0, 160, 5.3), f("swsh12", 10.57, .66, .42, -.02, 206, 6.1), f("swsh12", 6.45, .87, .53, -.16, 151, 5.4)], ["flach", "", "flach"]); // die ersten beiden galten als Reverse und waren normal
  assert.deepEqual([f("swsh9", 10.21, .72, .62, .06, 223, 2), f("swsh12", 14.2, .63, .5, .05, 150, 5.5), f("swsh4.5", 7.75, .79, .4, .05, 140, 1.6), f("sv04", 8.09, .87, .5, .8, 230, 5.5)], ["reverse", "reverse", "reverse", "reverse"]);
  assert.deepEqual([f("swsh4.5", 6.12, .78, .43, .04, 140, 1.6), f("sv06", 4.65, .77, .47, -.14, 141, 2.2)], ["", ""]); // echte Reverse bei ruhigem Licht: lieber offen
  assert.deepEqual([f("sv01", 13.68, .77, .39, .14, 203, 9), f("sv01", 11.92, .69, .34, 0, 185, 8), f("sv01", 12, .7, .4, .8, 185, 8)], ["flach", "flach", "reverse"]); // ohne Zahnrad nur Licht
  const g = new Ground(); assert.equal(g.level(0), null); for (const [i, p] of [5, 5.4, 5.2, 6, 10.6].entries()) g.add({ pattern: p }, "flach", { set: { id: "swsh12" } }, i); assert.equal(g.level(5), 5.4); assert.equal(g.level(21 * 60e3), null);
  for (let i = 0; i < 9; i++) g.add({ pattern: 12 }, "reverse", { set: { id: "swsh12" } }, i); assert.equal(g.level(9), 5.4, "ein Stapel Reverse hebt die Grenze nicht");
  assert.ok(calm({ pattern: 2.1, match: .9, sharp: .6, wheel: .02 }) && !calm({ pattern: 5, match: .9, sharp: .6, wheel: 0, light: 130 }) && calm({ pattern: 4.8, match: .8, sharp: .5, wheel: 0, light: 220 }));
});
test("Ohne Vergleichsbild: Normal wird angenommen, wenn ein Irrtum wenig ausmacht", async () => {
  const { assumed } = await import("../lib/collection.js"), v = (type, trend, foil, id = type + (foil ?? "")) => ({ type, foil, variantId: id, pricing: { cardmarket: { idProduct: id, trend } } });
  assert.equal(assumed({ category: "Pokemon", variants_detailed: [v("Normal", .1), v("Reverse", 1.1)] }), "Normal");
  assert.equal(assumed({ category: "Pokemon", variants_detailed: [v("Normal", 8), v("Reverse", 120)] }), null); // da lohnt die Nachfrage
  assert.equal(assumed({ category: "Pokemon", variants_detailed: [v("Normal", .1), v("Reverse", 0)] }), null); // Preis fehlt
  assert.equal(assumed({ category: "Energie", variants_detailed: [v("Normal", .02), v("Reverse", .48, "Kosmos"), v("Reverse", 0, "Pokéball")] }), "Normal");
  const c = new Collection(), a = c.add({ card: "x" }), info = { category: "Energie", variants_detailed: [v("Normal", .02), v("Reverse", .48)] };
  assert.deepEqual([c.judge(a.id, "x", "annahme", info).variant, Collection.parse(c.export())[0].finish], ["Normal", "annahme"]);
});
test("Setkürzel SVE in der Sonne als SYE gelesen", () => {
  const e = parse([L("Basis-Energie", .08), L("Basis--Energie", .13), L("SYED 001", .92)]); assert.deepEqual([e.codes, e.numbers.map(n => n.number)], [["SVE"], ["1"]]);
});
test("Sucht von selbst wieder, wenn das Handy verrutscht ist", async () => {
  const { Patience, isSlip } = await import("../lib/framing.js"), p = new Patience(); assert.equal(p.due(0, false), true);
  assert.deepEqual([p.missed(0), p.due(2, false), p.due(3.1, false), p.missed(3.1), p.missed(9)], [false, false, true, false, true]); assert.equal(p.due(200, false), true, "gibt nicht auf");
  p.reset(); assert.deepEqual([p.due(0, true), p.due(1, true)], [false, true]); p.reset(); p.doubt(); assert.equal(p.due(0, true), true); // ein leeres Fach ist meist nur leer
  const at = (x, y) => [[x - 50, y - 70], [x + 50, y - 70], [x + 50, y + 70], [x - 50, y + 70]], frame = { x: 500, y: 500, w: 120 }; assert.deepEqual([isSlip(at(550, 510), frame), isSlip(at(640, 500), frame)], [true, false]); // der Stapel daneben
});

test("Wert nach Zustand: erst der eingetragene Zustand senkt ihn, ein Verdacht nicht", async () => {
  const { SHARES, wearOf, withShare, worthOf, worthByDay, Collection } = await import("../lib/collection.js"), damage = { places: [[0, "ol", [0, 0, .1, .1]]], total: 9, at: 1 };
  assert.deepEqual(["", "MT", "NM", "EX", "GD", "LP", "PL", "PO", undefined].map(condition => worthOf(20, { condition })), [20, 20, 20, 16, 12, 9, 6, 3, 20]);
  assert.equal(worthOf(null, { condition: "GD" }), null); assert.equal(worthOf(20, { condition: "", damage }), 20); assert.equal(worthOf(20, { condition: "GD" }, { ...SHARES, GD: 50 }), 10);
  assert.deepEqual([{ damage }, { damage: { ...damage, seen: true }, condition: "GD" }, { condition: "PO" }, { condition: "NM", damage: { ...damage, seen: true } }, {}].map(wearOf), ["?", "GD", "PO", null, null]);
  assert.deepEqual(withShare(SHARES, "GD", 90), { EX: 90, GD: 90, LP: 45, PL: 30, PO: 15 }); assert.deepEqual(withShare(SHARES, "GD", 20), { EX: 80, GD: 20, LP: 20, PL: 20, PO: 15 });
  assert.deepEqual(withShare(SHARES, "GD", NaN), SHARES); assert.deepEqual(withShare(SHARES, "GD", 120), SHARES);
  assert.deepEqual(worthByDay([{ card: "a", variant: "n", count: 2, condition: "GD" }], () => null, () => ({ "2027-01-01": { n: 10 } })), [["2027-01-01", 12]]);
  const c = new Collection([{ id: "x", card: "a", language: "de", finish: "", variant: "n", condition: "", count: 3, added: 1 }]), one = c.split("x", { condition: "GD" }); assert.equal(c.count, 3); assert.deepEqual([one.count, one.condition, c.get("x").count], [1, "GD", 2]); // nur eine davon
});

test("Viele Karten auf einmal: Normal, Holo oder Reverse, nur wo es sie gibt", () => {
  const info = { x: { variants: { normal: true, reverse: true } }, y: { variants: { holo: true, reverse: true } } }, entry = (id, card, variant, more = {}) => ({ id, card, language: "de", finish: "", variant, condition: "", count: 1, added: 1, ...more });
  const c = new Collection([entry("a", "x", null, { count: 2 }), entry("b", "x", "normal"), entry("c", "y", null), entry("d", "x", "reverse")]);
  assert.deepEqual(c.markAll(["a", "b", "c", "weg"], "normal", id => info[id]), { changed: 2, left: 1 });
  assert.deepEqual(c.entries.map(e => [e.card, e.variant, e.count]).sort(), [["x", "normal", 3], ["x", "reverse", 1], ["y", null, 1]]);
  assert.deepEqual(c.markAll(["c"], "holo", id => info[id]), { changed: 1, left: 0 }); assert.equal(c.count, 5);
});
test("Zusammenlegen: Änderungen an verschiedenen Feldern derselben Karte bleiben beide", () => {
  const e = { id: "a", card: "x", language: "de", finish: "", variant: null, condition: "", count: 1, added: 1 };
  assert.deepEqual(merge([{ ...e, condition: "GD" }], [{ ...e, variant: "n" }], [e]).map(e => [e.variant, e.condition, e.count]), [["n", "GD", 1]]);
  assert.equal(merge([{ ...e, variant: "r" }], [{ ...e, variant: "n" }], [e])[0].variant, "r", "gleiches Feld: dieses Gerät");
});

test("Licht bleibt für den Stapel, wenn Karten ohne Lampe unscharf waren", async () => {
  const { Light } = await import("../lib/light.js"), l = new Light(), v = { top: 150, glare: 0 }; l.reset(0);
  assert.equal(l.update(5, v, true, false), null); assert.equal(l.need(6, v), true); assert.equal(l.on, true);
  assert.equal(l.update(60, v, true, false), "ruhe"); assert.equal(l.update(61, v, true, false), null); assert.equal(l.update(62, v, true, true), "an");
  l.update(63, { top: 200, glare: .2 }, true, false); assert.equal(l.update(65, { top: 200, glare: .2 }, true, false), "spiegelt"); assert.equal(l.need(66, v), false);
  // vier der letzten sechs Karten unlesbar
  const m = new Light(); m.reset(0); assert.deepEqual([true, false, false, true, false, false].map(r => m.look(r)), [false, false, false, false, false, true]);
  m.need(1, v); assert.equal(m.reset(2, true), true); assert.equal(m.on, true); assert.equal(m.reset(3), false); // Kamera startet neu: bleibt; von Hand geschaltet: nicht
  assert.equal(m.reset(4, true), false);
});
test("Name unter „TRAINER“ und Kartentext: eine Karte mit Name, Nummer und Bild zählt trotz abweichendem Text", () => {
  const file = f => { const b = readFileSync(new URL(f, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }, x = new Matcher(catalog); x.looks = new Looks(file("../data/looks.bin"), x.cards);
  const run = (own, other) => { const v = new Float32Array(x.looks.count).fill(.3); v[x.looks.row.get("ex11-95")] = own; v[x.looks.row.get("ecard3-98")] = other; x.words = { weigh: () => ({ total: 30, score: new Map([[0, 30]]), share: c => c.id === "ex11-95" ? 0 : 1 }), alike: () => false };
    return x.recognize({ ...parse([L("TRAINER", .06), L("Holon-Forscher", .12), L("95/113", .96)]), looks: v, words: new Set(["forscher"]) }).kind; };
  assert.equal(run(.81, .54), "confident"); assert.equal(run(.81, .7), "ambiguous"); assert.equal(run(.6, .3), "ambiguous");
});
test("EX-Serie: Reverse Holo mit Set-Logo ist eine gewöhnliche Ausführung, kein Sonderdruck", () => {
  const market = { idProduct: 276455, trend: .43, avg7: .35, avg30: .3, "trend-holo": 20.76, "avg7-holo": 21.44, "avg30-holo": 14.17 };
  for (const type of ["Reverse", "Normal"]) { // die Datenbank nennt sie je nach Set verschieden
    const info = { id: "ex8-52", category: "Pokémon", set: { id: "ex8" }, variants_detailed: [{ type: "Normal", variantId: "n", pricing: { cardmarket: market } }, { type, stamp: ["Set-Logo"], variantId: "r", pricing: { cardmarket: market } }, { type: "Normal", stamp: ["Pre-Release"], variantId: "p", pricing: { cardmarket: market } }] };
    assert.deepEqual(variants(info).map(v => [v.type, v.special]), [["normal", false], ["reverse", false], ["normal", true]]);
    assert.equal(settledVariant(info, "reverse"), "r"); assert.equal(settledVariant(info, "flach"), "n"); assert.equal(settledVariant(info), null, "nicht einfach Normal");
    assert.equal(variants(info)[1].name, "Holo · Set-Logo"); assert.equal(shineOf(info, variants(info)[1]).area, "bild");
    const c = new Collection([]), e = c.add({ card: "ex8-52", language: "de", at: 1 }); assert.deepEqual(c.markAll([e.id], "holo", () => info), { changed: 1, left: 0 }); assert.equal(c.get(e.id)?.variant ?? c.entries[0].variant, "r"); // in der App heißt sie Holo
    assert.equal(assumed(info), null, "20 € Unterschied: nachfragen"); assert.equal(priceOf(info, "r").trend, 20.76); assert.equal(priceOf(info, "n").trend, .43);
  }
});

test("EX-Serie: Das Set-Logo im Bild entscheidet über die Ausführung", () => {
  const W = 360, H = 504, flat = f => { const data = new Uint8ClampedArray(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = f(x, y), i = (y * W + x) * 4; data[i] = data[i + 1] = data[i + 2] = v; data[i + 3] = 255; } return { data, width: W, height: H }; };
  const back = (x, y) => 130 + 50 * Math.sin(x / 9) * Math.cos(y / 7), ink = (x, y) => (x >> 3) % 3 && (y >> 2) % 4 ? 220 : 10, logo = { ...flat(() => 0), width: 100, height: 30 }; logo.data = new Uint8ClampedArray(100 * 30 * 4);
  for (let y = 0; y < 30; y++) for (let x = 0; x < 100; x++) { const i = (y * 100 + x) * 4; logo.data[i] = logo.data[i + 1] = logo.data[i + 2] = ink(x, y); logo.data[i + 3] = 255; }
  const target = Float32Array.from({ length: W * H }, (_, i) => back(i % W, i / W | 0)), plain = flat(back), printed = flat((x, y) => x >= 220 && x < 320 && y >= 200 && y < 230 ? ink(x - 220, y - 200) * 0.6 + 40 : back(x, y)), info = { set: { id: "ex11" }, category: "Pokémon" };
  const a = stampOf({ card: printed, target }, logo), b = stampOf({ card: plain, target }, logo);
  assert.ok(a.over > 0.8, `mit Logo ${a.over}`); assert.ok(b.over < 0.15, `ohne Logo ${b.over}`);
  assert.deepEqual([a.over, 0.28, b.over, null].map(stamp => finishOf({ stamp, pattern: 9, wheel: 0, match: 0.9 }, info)), ["reverse", "", "flach", ""]); // unklar bleibt offen, das Muster zählt hier nicht
});

test("Live-Ansicht: sendet nur eingeschaltet und über den Speicher selten, direkt sofort und ohne doppelte Bilder", async t => {
  const { Live } = await import("../lib/live.js"), { parts, joiner } = await import("../lib/peer.js"), sent = [], fast = [], rest = ms => new Promise(r => setTimeout(r, ms)); let on = false, broken = false, hooks, reply = null, removed = 0, accepted = null;
  const live = new Live({ store: { put: async t => { if (broken) throw Object.assign(new Error("weg"), { kind: "offline" }); sent.push(JSON.parse(t)); }, answer: async () => reply, remove: async () => { removed++; } }, connect: async h => { hooks = h; return { sdp: "angebot", full: false, accept: async s => { accepted = s; h.opened(); }, close() {}, send: t => fast.push(JSON.parse(t)) }; },
    ready: () => on, status: () => ({ counted: 3 }), update: c => { c.price = "1 €"; return c.id !== "weg"; }, slow: 500, fast: 60, look: 60 });
  t.after(() => { on = false; return live.stop(); });
  live.card({ id: "a", photo: "p" }); live.line("Lesen", "x"); await rest(400); assert.equal(sent.length, 0);
  on = true; live.card({ id: "weg", photo: "p" }); for (let i = 0; i < 5; i++) live.card({ id: `k${i}`, photo: `p${i}` }); for (let i = 0; i < 100; i++) live.line(i % 2 ? "Lesen" : "Stand", `Zeile ${i}`);
  await rest(350); assert.equal(sent.length, 1); assert.deepEqual([sent[0].cards.map(c => c.id).join(), sent[0].cards.map(c => c.photo ?? "").join(), sent[0].cards[0].price, sent[0].lines.length, sent[0].offer.sdp], ["k4,k3,k2,k1,k0", "p4,p3,,,", "1 €", 50, "angebot"]);
  live.touch(); live.touch(); await rest(150); assert.equal(sent.length, 1); await rest(450); assert.equal(sent.length, 2); // gebündelt
  broken = true; await live.push(); assert.equal(live.state, "offline"); broken = false; await rest(1300); assert.equal(live.state, "gut"); // versucht es von selbst noch einmal
  reply = { to: "falsch", sdp: "x" }; await rest(150); assert.equal(accepted, null);
  reply = { to: sent.at(-1).offer.id, sdp: "antwort" }; await rest(250); assert.equal(accepted, "antwort"); assert.ok(live.direct); assert.equal(fast[0].cards.filter(c => c.photo).length, 5);
  const before = sent.length; live.card({ id: "neu", photo: "pn" }); await rest(150); assert.deepEqual(fast.at(-1).cards.map(c => c.photo ?? "").join(), "pn,,,,,"); assert.equal(sent.length, before); // direkt verbunden: GitHub bleibt frei
  hooks.closed(); assert.equal(live.direct, false); await rest(700); assert.ok(sent.length > before); on = false; await live.stop(); assert.equal(removed, 1); assert.equal(JSON.parse(live.text()).cards.length, 0);
  let got; const take = joiner(t => { got = t; }), long = "ä€😀".repeat(20000); for (const p of parts(long)) take(p); assert.equal(got, long); for (const p of parts("")) take(p); assert.equal(got, "");
});

test("Live-Ansicht: liegt auf einem eigenen Zweig, die Sammlung bleibt unberührt, zu viele Schreibvorgänge gelten nicht als falscher Schlüssel", async () => {
  const { Cloud } = await import("../lib/cloud.js"), calls = []; let there = false, limit = false;
  const answer = (status, value, h = {}) => ({ ok: status < 300, status, headers: new Map(Object.entries(h)), json: async () => value, text: async () => JSON.stringify(value) });
  const cloud = new Cloud({ store: { get: () => ({ key: "k", repo: "a/b" }), set() {} }, entries: () => [], replace() {}, name: () => "", request: async (url, o) => {
    const path = url.split("/a/b")[1], body = o.body && JSON.parse(o.body); calls.push(`${o.method} ${path}${body?.branch ? ` ${body.branch}` : ""}`); if (limit) return answer(403, { message: "You have exceeded a secondary rate limit" });
    if (path === "/git/commits") assert.deepEqual(body.parents, []); if (path === "/git/refs/heads/live" && o.method === "PATCH" && !there) return answer(422, {}); if (path === "/git/refs") there = true; if (o.method === "DELETE") return answer(204, null);
    return answer(201, { sha: "s", tree: [{ path: "live.json", sha: "f" }], content: { sha: "g" } }); } });
  await cloud.live.put("{}"); assert.equal(calls.length, 5 - 1 + 0); calls.length = 0; await cloud.live.put("{}"); await cloud.live.put("{}"); assert.deepEqual(calls, ["PUT /contents/live.json live", "PUT /contents/live.json live"]); // danach je ein Schreibvorgang
  limit = true; await assert.rejects(cloud.live.put("{}"), e => e.kind === "offline"); limit = false; await cloud.live.remove(); assert.equal(calls.at(-1), "DELETE /git/refs/heads/live"); assert.equal(cloud.state, "bereit");
});

test("FireRed & LeafGreen: Folie im Bild zählt nur, wenn sie klar zu sehen ist", async () => {
  const { foilPicture } = await import("../lib/picture-foil.js"), { finishOf } = await import("../lib/shine.js"), W = 360, H = 504, back = (x, y) => 90 + 25 * Math.sin(x / 40) * Math.cos(y / 30), card = f => { const data = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < W * H; i++) { data.fill(f(i % W, i / W | 0), i * 4, i * 4 + 3); data[i * 4 + 3] = 255; } return { data, width: W, height: H }; };
  const target = Float32Array.from({ length: W * H }, (_, i) => back(i % W, i / W | 0)), window = (x, y) => x > 40 && x < 320 && y > 60 && y < 232, info = { set: { id: "ex6" }, category: "Pokémon" };
  const matt = foilPicture({ card: card((x, y) => back(x, y) * 0.8), target }), foil = foilPicture({ card: card((x, y) => back(x, y) * 0.8 * (window(x, y) ? 1 + 0.45 * Math.sin(x / 1.8) * Math.sin(y / 1.8) : 1)), target }), hard = foilPicture({ card: card((x, y) => back(x, y) * 0.8 * (1 + 0.45 * Math.sin(x / 1.8) * Math.sin(y / 1.8))), target });
  assert.equal(finishOf({ foil, pattern: null }, info), "reverse"); for (const m of [matt, hard, null]) assert.equal(finishOf({ foil: m, pattern: null }, info), ""); // Kratzer und hartes Licht liegen auch auf dem Textfeld
  assert.equal(finishOf({ foil, pattern: null }, { ...info, set: { id: "ex4" } }), "");
});

test("EX-Serie: Set-Logo mit durchsichtigen Ecken wird gefunden, bei Energien bleibt die Ausführung offen, „Holo“ für alle klappt auch ohne Logo", async () => {
  const { stampOf, finishOf } = await import("../lib/shine.js"), { Collection, variants } = await import("../lib/collection.js"), W = 360, H = 504, lw = 120, lh = 50;
  const ring = (x, y) => ((x - 60) / 58) ** 2 + ((y - 25) / 23) ** 2 <= 1, ink = (x, y) => (x >> 3) + (y >> 3) & 1 ? 245 : 60, logo = { data: new Uint8ClampedArray(lw * lh * 4), width: lw, height: lh };
  for (let y = 0; y < lh; y++) for (let x = 0; x < lw; x++) if (ring(x, y)) { logo.data.fill(ink(x, y), (y * lw + x) * 4, (y * lw + x) * 4 + 3); logo.data[(y * lw + x) * 4 + 3] = 255; } // außerhalb: schwarz und durchsichtig
  const art = (x, y) => 150 + 40 * Math.sin(x / 9) * Math.cos(y / 7), target = Float32Array.from({ length: W * H }, (_, i) => art(i % W, i / W | 0)), card = on => { const data = new Uint8ClampedArray(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = x - 205, v = y - 178, a = on && u >= 0 && v >= 0 && u < lw && v < lh && ring(u, v) ? ink(u, v) * 0.7 + art(x, y) * 0.3 : art(x, y); data.fill(a, (y * W + x) * 4, (y * W + x) * 4 + 3); data[(y * W + x) * 4 + 3] = 255; } return { data, width: W, height: H }; };
  const on = stampOf({ card: card(true), target }, logo).over, off = stampOf({ card: card(false), target }, logo).over, ex15 = { set: { id: "ex15" }, category: "Pokémon" };
  assert.equal(finishOf({ stamp: on }, ex15), "reverse"); assert.equal(finishOf({ stamp: off }, ex15), "flach"); assert.equal(finishOf({ stamp: off }, { ...ex15, category: "Energie" }), "");
  const info = { id: "ex6-3", set: { id: "ex6" }, variants_detailed: [{ type: "normal", variantId: "n" }, { type: "holo", foil: "energy", variantId: "r" }] }, v = variants(info).find(v => v.id === "r"); assert.ok(v.inPicture && v.type === "reverse"); // die Datenbank führt sie als „holo“
  for (const type of ["holo", "reverse"]) { const c = new Collection([]), e = c.add({ card: "ex6-3", language: "de", at: 1 }); assert.deepEqual(c.markAll([e.id], type, () => info), { changed: 1, left: 0 }); }
});

test("Ein Aufdruck, den jede Ausführung trägt, ist kein Sonderdruck: 30er-Karten und Promos bekommen ihren Preis", async () => {
  const { Collection, variants, priceOf } = await import("../lib/collection.js"), price = trend => ({ cardmarket: { trend, unit: "EUR" } }), settled = info => { const c = new Collection([]); c.add({ card: info.id, language: "de", at: 1 }); c.settle(info.id, info); const v = c.entries[0].variant; return [variants(info).find(x => x.id === v)?.name ?? null, v ? priceOf(info, v)?.trend : null]; };
  assert.deepEqual(settled({ id: "30th-001", set: { id: "30th" }, variants_detailed: [{ type: "Normal", size: "Standard", stamp: ["30th-anniversary"], variantId: "a", pricing: price(0.04) }] }), ["Holo", 0.04]); // das ganze Set glänzt, die Datenbank sagt „Normal“
  assert.deepEqual(settled({ id: "mep-001", set: { id: "mep" }, variants_detailed: [{ type: "holo", stamp: ["set-logo"], variantId: "a", pricing: price(23) }, { type: "holo", stamp: ["set-logo", "staff"], variantId: "b", pricing: price(90) }] }), ["Holo", 23]);
  assert.deepEqual(settled({ id: "sv01-001", set: { id: "sv01" }, variants_detailed: [{ type: "normal", variantId: "a", pricing: price(1) }, { type: "normal", stamp: ["staff"], variantId: "b", pricing: price(50) }] }), ["Normal", 1]); // gibt es sie auch ohne, bleibt der Aufdruck etwas Besonderes
});

test("Holo aus einer Kollektion: von Hand wählbar, nie von selbst eingetragen, ohne Preis", async () => {
  const { Collection, EXTRA, variants, priceOf, valueOf, settledVariant, assumed } = await import("../lib/collection.js"), m = { cardmarket: { trend: 0.07, "trend-holo": 0.11, idProduct: 1 } };
  const info = { id: "sv01-036", set: { id: "sv01" }, pricing: m, variants_detailed: [{ type: "reverse", variantId: "r" }, { type: "normal", variantId: "n" }] }, names = i => variants(i).map(v => v.name);
  assert.deepEqual(names(info), ["Reverse Holo", "Normal", "Holo · Mirage"]); assert.equal(priceOf(info, EXTRA).trend, 0.4); const bare = { ...info, id: "sv01-037" }; assert.equal(names(bare).at(-1), "Holo · Sonderauflage"); assert.equal(priceOf(bare, EXTRA), null); assert.equal(assumed(info), "n");
  for (const f of ["glanz", "normal", "reverse", "flach", "annahme", ""]) assert.notEqual(settledVariant(info, f), EXTRA);
  const c = new Collection([]), e = c.add({ card: "sv01-036", language: "de", at: 1 }); c.change(e.id, { variant: EXTRA }); assert.equal(valueOf(info, c.entries[0]).value, 0.4); assert.equal(valueOf(bare, c.entries[0]).value, null);
  const back = Collection.parse(JSON.parse(JSON.stringify(c.export()))); assert.equal(back[0].variant, EXTRA); // übersteht die Sicherung
  const only = { id: "x-1", set: { id: "x" }, variants_detailed: [{ type: "normal", variantId: "n" }] }, d = new Collection([]); d.add({ card: "x-1", language: "de", at: 1 }); d.settle("x-1", only); assert.equal(d.entries[0].variant, "n"); // die einzige Ausführung steht weiter von selbst fest
  assert.deepEqual(names({ id: "y-1", set: { id: "y" }, variants_detailed: [{ type: "holo", variantId: "h" }, { type: "reverse", variantId: "r" }] }), ["Holo", "Reverse Holo"]); // gibt es sie ohnehin als Holo, kommt nichts dazu
});

test("Sonderauflagen: Preise des Tages kommen aus dem Speicher, Unpassendes bleibt draußen", async () => {
  const { useExtraPrices } = await import("../lib/extra-prints.js"), { EXTRA } = await import("../lib/collection.js"), info = { id: "sv01-052", variants_detailed: [{ type: "normal" }, { type: "reverse" }] }, at = n => new Date(Date.parse("2027-01-01T02:42:41+01:00") + n * 3600e3).toISOString();
  const now = Date.now; Date.now = () => Date.parse(at(72)); const price = () => priceOf(info, EXTRA), day = (n, p) => ({ updated: at(n), prices: { "sv01-052": { idProduct: 691002, trend: 0.5, low: 0.02, avg1: null, avg7: 0.5, avg30: 0.5, ...p } } });
  try {
    assert.equal(price().trend, 0.5);
    for (const bad of [null, {}, day(-24, { trend: 0.9 }), day(24, { idProduct: 1 }), day(24, { trend: 0, low: 0, avg7: 0, avg30: 0 }), day(24, { trend: "9" , idProduct: "691002" }), day(240, { trend: 0.9 }), { updated: at(24) }]) assert.equal(useExtraPrices(bad), false);
    assert.equal(price().trend, 0.5);
    assert.equal(useExtraPrices(day(24, { trend: 0.6 })), true); assert.equal(price().trend, 0.6); assert.equal(price().updated, at(24)); // gilt auch für schon geladene Karten
    assert.equal(useExtraPrices(day(23, { trend: 0.7 })), false); assert.equal(price().trend, 0.6);
  } finally { Date.now = now; }
});

test("Fehlende und falsche Preise der Datenbank: Der Preis der richtigen Karte gilt", () => {
  const list = (id, pricing, own) => ({ id, variants_detailed: [{ type: "normal", variantId: "n", ...(own ? { pricing: { cardmarket: own } } : {}) }, { type: "normal", variantId: "s", stamp: ["staff"] }], pricing });
  const wrong = { idProduct: 276777, trend: 31.08 }, trend = (info, v = "n") => priceOf(info, v)?.trend ?? null;
  const prints = readFileSync(new URL("../lib/extra-prints.js", import.meta.url), "utf8"), row = id => JSON.parse(prints.match(new RegExp(`^  "${id}": (\\{.*?\\}),?$`, "m"))[1]), fix = row("pl1-97"), gap = row("sma-SV62") ;
  const old = { ...wrong, idProduct: fix.statt };
  assert.ok(fix.trend < 1); assert.equal(trend(list("pl1-97", { cardmarket: old })), fix.trend); assert.equal(trend(list("pl1-97", {}, old)), fix.trend);
  assert.equal(trend(list("pl1-97", { cardmarket: wrong })), 31.08); // anderes Produkt: Die Datenbank hat selbst berichtigt
  assert.equal(trend(list("sma-SV62", {})), gap.trend); assert.equal(trend(list("sma-SV62", {}), "s"), null); // ein Sonderdruck bekommt nicht den Preis der normalen Karte
  assert.equal(trend(list("sma-SV62", { cardmarket: { idProduct: 1, trend: 5 } })), 5); assert.equal(trend(list("gibt-es-nicht", {})), null);
});
test("Trading Card Game Classic und verdeckter Name: Nummer und Kartentext nennen dieselbe Karte", async () => {
  const { Words, wordsOf } = await import("../lib/words.js"), { Cards } = await import("../lib/cards.js"), { variants, priceOf } = await import("../lib/collection.js");
  const m = new Matcher(catalog), b = readFileSync(new URL("../data/words.bin", import.meta.url)); m.words = new Words(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), m.cards);
  const barrier = wordsOf("Psychic Does 20 more damage for each Energy attached to your opponent's Active Pokémon. Barrier During your opponent's next turn, prevent all damage from and effects of attacks done to this Pokémon.");
  const see = (names, number, total, words = barrier) => { const r = m.recognize({ names, words, numbers: [{ number, total }], codes: [], languageHints: [], hp: null, year: null }); return r.kind === "confident" ? r.matches[0].card.id : null; };
  assert.equal(see([], "14", "34"), "clb-014"); assert.equal(see(["two"], "14", "34"), "clb-014"); // Aufkleber über dem Namen
  assert.equal(see(["Charizard"], "14", "34"), null, "ein anderer Name widerspricht"); assert.equal(see([], "13", "34"), null, "Text passt nicht zur Nummer"); assert.equal(see([], "14", "34", new Set()), null, "ohne Text keine Entscheidung");
  const part = (names, hp, seen) => { const r = m.recognize({ names, words: new Set(), numbers: [{ number: "14", total: "34", seen }], codes: [], languageHints: [], hp, year: null }); return r.kind === "confident" ? r.matches[0].card.id : null; };
  assert.deepEqual([part(["264 two"], 130, 2), part(["264 two"], 130, 1), part(["264 two"], 70, 2), part(["264 kel"], 130, 2)], ["clb-014", null, null, null]); // gelesen wie auf dem echten Foto
  const cards = new Cards(m.byID); for (const id of ["clv", "clc", "clb"].flatMap(s => Array.from({ length: 34 }, (_, i) => `${s}-${String(i + 1).padStart(3, "0")}`))) { const info = await cards.load(id), list = variants(info); assert.ok(list.length === 1 && list[0].name === "Holo" && priceOf(info, list[0].id)?.trend > 0, id); }
});
test("Strahlende Karten: Hinweis, dass der Glanz im Textfeld kein Reverse Holo ist", async () => {
  const { signsOf } = await import("../lib/variant-signs.js"), { variants } = await import("../lib/collection.js");
  const text = (rarity, type) => { const info = { id: "swsh12-120", set: { id: "swsh12" }, category: "Pokemon", rarity, variants_detailed: [{ type, size: "standard", variantId: "a" }] }, list = variants(info); return signsOf(list[0], list, info, "ganz").text.join(" "); };
  assert.match(text("Selten, Strahlend", "holo"), /Strahlende Karten/); assert.doesNotMatch(text("Selten", "holo"), /Strahlende/);
});

test("Speicher: Von gesendeten Scans bleibt auf dem Gerät nur das Nötige", async () => {
  const { lighten } = await import("../lib/pictures.js"), scan = (k, x = {}) => ({ id: k, card: "a-1", lines: [["Text", .1, 1]], looks: [], mark: "m", candidates: ["a-1", "b-2"], tongues: { "a-1": ["de", false], "c-3": ["en", true] }, image: "bild", finish: "flach", ...x });
  const list = [...Array(60)].map((_, k) => scan(k, k === 55 ? { card: null, sent: 1 } : k === 56 ? {} : { sent: 1 }));
  assert.equal(lighten(list), 8); assert.ok(list[49].lines.length && list[55].lines.length && list[56].lines.length); // die neuesten, ein offener und ein noch nicht gesendeter
  const { lines, looks, mark, image, finish, tongues } = list[57]; assert.deepEqual([lines, looks, mark, image, finish, tongues], [[], undefined, undefined, "bild", "flach", { "a-1": ["de", false] }]);
  assert.equal(lighten(list), 0); assert.equal(lighten([...Array(402)].map((_, k) => scan(k))), 2); // ohne Berichte höchstens 400
});

test("Abgleich: Wird drüben eine andere Karte eingetragen, bleibt keine fremde Ausführung hängen", () => {
  const base = { id: "a", card: "base1-4", language: "de", finish: "", variant: null, condition: "", count: 1, added: 5 }, mine = { ...base, variant: "unbegrenzt", condition: "EX" }, there = { ...base, card: "cel25cc-CC002", variant: "holo", finish: "glanz" };
  const [one] = merge([mine], [there], [base]); assert.deepEqual([one.card, one.variant, one.finish, one.condition], ["cel25cc-CC002", "holo", "glanz", "EX"]);
  const [two] = merge([there], [mine], [base]); assert.deepEqual([two.card, two.variant, two.finish, two.condition], ["cel25cc-CC002", "holo", "glanz", "EX"]);
});

test("Sammlung: Ein Zeitpunkt gehört zu einem Exemplar, und Entfernen trifft kein fremdes", () => {
  const T = 1798719475966, s = stampScan("x-1", T), e = (id, variant) => ({ id, card: "x-1", language: "de", finish: "", variant, condition: "", count: 1, added: T, scans: [s] });
  const list = Collection.parse({ app: "karten-scanner", format: 1, entries: [e("a", "h"), e("b", "r")] }); assert.deepEqual(list.map(x => x.scans?.length ?? 0), [1, 0]);
  const c = new Collection(list); c.change("b", { variant: "h" }); assert.equal(c.count, 2);
  const d = new Collection([{ ...e("a", "h") }]); assert.equal(d.remove("weg", "x-1", T + 1000), false); assert.equal(d.count, 1);
});

test("Preise: Fällt die Datenbank aus, gilt der letzte Preis weiter", async () => {
  const { rememberPrices } = await import("../lib/cards.js"), info = trend => ({ variants_detailed: [{ type: "normal", variantId: "n", pricing: trend ? { cardmarket: { trend, idProduct: 1, updated: "2026-12-31" } } : null }] });
  const now = info(null); rememberPrices(now, info(3)); assert.deepEqual([priceOf(now, "n").trend, priceOf(now, "n").updated], [3, "2026-12-31"]); const fresh = info(4); rememberPrices(fresh, info(3)); assert.equal(priceOf(fresh, "n").trend, 4);
});

test("Preise: eine Auflage nennt das Produkt, nur das Glanzfeld ist gefüllt, Ballmuster sind vertauscht", () => {
  const cm = (idProduct, x) => ({ cardmarket: { idProduct, ...x } }), of = (info, id) => priceOf(info, id);
  const gym = { id: "gym2-30", variants_detailed: [{ type: "normal", variantId: "n", subtype: "unlimited" }, { type: "normal", variantId: "e", stamp: ["1st-edition"], pricing: cm(1, { trend: 8 }) }] };
  assert.deepEqual([of(gym, "n").trend, of(gym, "e").trend], [8, 8]);
  const two = { id: "x-1", variants_detailed: [{ type: "normal", variantId: "n", subtype: "copyright 1999-2000" }, { type: "normal", variantId: "a", subtype: "unlimited", pricing: cm(1, { trend: 2 }) }, { type: "normal", variantId: "b", subtype: "shadowless", pricing: cm(2, { trend: 30 }) }] };
  assert.equal(of(two, "n").trend, 2); // späte Drucke der unbegrenzten Auflage, nicht der schattenlosen
  assert.equal(of({ id: "x-2", variants_detailed: [{ type: "holo", variantId: "h", pricing: cm(3, { trend: null, "trend-holo": 5 }) }] }, "h").trend, 5);
  const ball = (p, m) => ({ id: "x-3", variants_detailed: [{ type: "normal", variantId: "n", pricing: cm(4, { trend: .1 }) }, { type: "reverse", foil: "pokeball", variantId: "p", pricing: cm(5, { trend: p }) }, { type: "reverse", foil: "masterball", variantId: "m", pricing: cm(6, { trend: m }) }] });
  assert.deepEqual(["p", "m"].map(id => of(ball(15, .85), id).trend), [.85, 15]); assert.deepEqual(["p", "m"].map(id => of(ball(1, 9), id).trend), [1, 9]);
});

test("Kartenfotos: erst hochladen, dann vom Gerät nehmen; gelöschte Karten verlieren ihr Foto", async () => {
  const { Archive, photoName, photoTime } = await import("../lib/archive.js"), { Cloud } = await import("../lib/cloud.js"), T = 1798830248466, day = 86400000;
  assert.equal(photoTime(photoName(T, true)), T); assert.equal(photoTime("fremd.jpg"), null);
  const blobs = new Map(), trees = new Map(), commits = new Map(); let head = null, down = false, n = 0; const reply = (body, status = 200) => ({ ok: status < 400, status, headers: { get: () => null }, json: async () => body, text: async () => "" });
  const cloud = new Cloud({ store: { get: () => ({ key: "k", repo: "a/b" }), set() {} }, entries: () => [], replace: () => true, name: x => x, request: async (url, o) => {
    const path = url.split("/repos/a/b")[1], b = o.body && JSON.parse(o.body), id = `s${++n}`; if (down) throw new Error("weg");
    if (path === "/git/blobs") { blobs.set(id, b.content); return reply({ sha: id }); }
    if (path === "/git/trees") { const t = new Map(b.base_tree ? trees.get(b.base_tree) : []); for (const e of b.tree) e.sha ? t.set(e.path, e.sha) : t.delete(e.path); trees.set(id, t); return reply({ sha: id }); }
    if (path === "/git/commits") { commits.set(id, b); return reply({ sha: id }); }
    if (path.startsWith("/git/commits/")) return reply({ tree: { sha: commits.get(path.split("/").pop()).tree } });
    if (path === "/git/ref/heads/fotos") return head ? reply({ object: { sha: head } }) : reply({}, 404);
    if (path === "/git/refs" || path === "/git/refs/heads/fotos") { head = b.sha; return reply({}); }
    if (path.startsWith("/git/trees/fotos")) return head ? reply({ tree: [...trees.get(commits.get(head).tree).keys()].map(path => ({ path, type: "blob" })) }) : reply({}, 404);
    throw new Error(path);
  } });
  const kept = new Map(), base = { set: async (k, v) => void kept.set(k, v), names: async () => [...kept.keys()], get: async k => kept.get(k), remove: async k => void kept.delete(k) };
  let now = T + 1000, scans = new Set([T, T + 50]); const a = new Archive({ base, cloud, ready: () => true, scans: () => scans, pause: 1e8, now: () => now }), work = async () => { for (let i = 0; i < 9 && kept.size; i++) await a.send(); };
  const names = [photoName(T, false), photoName(T, true), photoName(T + 50, false)]; for (const name of names) await a.add(name, new Blob(["bild"]));
  down = true; await a.send(); assert.equal(a.state, "offline"); assert.equal(kept.size, 3); // ohne Netz bleibt alles auf dem Gerät
  down = false; await work(); assert.equal(kept.size, 0); assert.equal(a.waiting, 0); assert.deepEqual((await cloud.photoNames()).sort(), [...names].sort()); assert.equal(commits.size, 1); // ein Eintrag für alle
  scans = new Set([T]); assert.equal(await a.clean(), 0); now = T + 2 * day; assert.equal(await a.clean(), 1); assert.deepEqual((await cloud.photoNames()).sort(), names.slice(0, 2).sort());
  // App mittendrin geschlossen: Was schon oben liegt, wird nicht noch einmal geschickt
  let saved = null; const memo = { get: () => saved, set: v => { saved = JSON.parse(JSON.stringify(v)); } }, again = () => new Archive({ base, cloud, ready: () => true, pause: 1e8, now: () => now, memo }), b1 = again(), more = [photoName(T + 90, false), photoName(T + 90, true), photoName(T + 91, false)];
  for (const name of more) await b1.add(name, new Blob(["bild"])); const sent = blobs.size; await b1.send(); await b1.send(); b1.stop(); assert.equal(blobs.size, sent + 2); const b2 = again(); await b2.send(); b2.stop(); assert.equal(blobs.size, sent + 3); assert.equal(kept.size, 0); assert.equal((await cloud.photoNames()).length, 5); await cloud.photos([], more);
  scans = new Set(); assert.equal(await a.clean(), 0); scans = null; assert.equal(await a.clean(), 0); assert.equal((await cloud.photoNames()).length, 2); // leere oder unbekannte Sammlung: nichts löschen
  a.stop();
});

test("Sprache: ein genau gelesenes Wort zählt mehr als die Gewohnheit", () => {
  const say = (id, lines) => { const r = tongue(parse(lines.map(([text, y]) => ({ text, y, confidence: 1 }))), matcher.byID.get(id), { de: 900, en: 30 }); return r.language + (r.guessed ? "?" : ""); };
  assert.equal(say("hgss2-41", [["Tauros", .1], ["BASIC", .14], ["41/95", .95]]), "en"); assert.equal(say("hgss2-41", [["Tauros", .1], ["BASIS", .14], ["41/95", .95]]), "de");
  assert.equal(say("ex6-88", [["TRAINER", .06], ["Celio's Network", .12], ["88/112", .96]]), "en"); assert.equal(say("ex6-88", [["Celios Netzwerk", .12], ["88/112", .96]]), "de");
});

test("Bilder: japanische Karten und Trainer-Kits haben eine geprüfte Adresse, falsche Nummern keine", () => {
  const of = (id, info = null, l = "ja", large = false) => pictureSources(id, info, large, l);
  assert.deepEqual(of("M1S-074"), ["https://images.scrydex.com/pokemon/m1s_ja-74/small"]); assert.deepEqual(of("PMCG5-003"), ["https://images.scrydex.com/pokemon/gym1_ja-3/small"]);
  assert.equal(of("S6a-047", { image: "https://assets.tcgdex.net/zh-tw/S/S6a/047" })[0], "https://assets.tcgdex.net/ja/S/S6a/047/low.webp");
  for (const id of ["SI-001", "S4a-312", "ja-neo2-049", "SC1a-001", "SV4a-FIR"]) assert.deepEqual(of(id), []);
  assert.deepEqual(of("tk-bw-e-3", {}, "de", true), ["https://assets.tcgdex.net/de/tk/tk-bw-e/3/low.webp", "https://images.scrydex.com/pokemon/tk5b-3/large"]);
});

test("Ausführungen: Regeln je Set berichtigen Lücken der Datenbank", () => {
  const info = (id, list) => ({ id, set: { id: id.split("-")[0] }, variants_detailed: list.map(([type, stamp], i) => ({ type, size: "standard", variantId: `v${i}`, ...(stamp ? { stamp: [stamp] } : {}) })) }), names = (...a) => variants(info(...a)).filter(v => !v.special).map(v => v.name);
  assert.deepEqual(names("base2-61", [["normal", "1st-edition"], ["reverse"]]).sort(), ["Normal", "Normal · 1. Auflage"]); // vor 2002 kein Reverse
  assert.deepEqual(names("gym2-75", [["normal"]]).sort(), ["Normal", "Normal · 1. Auflage"]); assert.deepEqual(names("hgss2-81", [["normal"]]), ["Normal", "Reverse Holo"]); assert.deepEqual(names("swsh9tg-TG24", [["holo"], ["reverse"]]), ["Holo"]);
  const i = { id: "sv03.5-094", set: { id: "sv03.5" }, variants_detailed: [{ type: "holo", size: "standard", variantId: "h", pricing: { cardmarket: { trend: 2 } } }, { type: "holo", size: "standard", foil: "galaxy", variantId: "g", pricing: { cardmarket: { trend: 46 } } }] };
  assert.equal(dearer(i, { finish: "flach", variant: "h" })?.price, 46); assert.equal(dearer(i, { finish: "flach", variant: "h", sure: true }), null); assert.equal(dearer(i, { finish: "", variant: "h" }), null);
});

test("Iksbat G vom 1.1.2027: 30er-Nachdruck mit Nummer und Jahr des Originals von 2009", () => {
  const see = jubilee => { const a = new Accumulator(); for (const name of ["Iksbat @ 1.44", "Iksbat Q 17.44"]) a.add({ ...parse([L(name, .05), L("80 KP", .05), L("©2009 Pokémon/Nintendo", .95), L("47/127", .95)]), jubilee }); const r = matcher.recognize(a.merged); return [r.kind, r.matches[0].card.id]; };
  assert.deepEqual(see({ score: .88, kind: null, sure: true }), ["confident", "30th-c-011"]); // Zeichen gefunden, Zahl auf den Wangen nicht lesbar: Es gibt nur diesen Nachdruck
  assert.deepEqual(see({ score: .4, kind: null, sure: true }), ["confident", "pl1-47"]); assert.equal(see({ score: .4, kind: null, sure: false })[0], "ambiguous");
});

test("Neue Version: bricht das Laden ab, bleibt die alte vollständig; sonst ist die neue sofort ohne Netz da", async () => {
  const vm = await import("node:vm"), src = readFileSync(new URL("../sw.js", import.meta.url), "utf8").replace(/importScripts\(.*\n/, "\n"), stores = new Map(); let fails = () => false, version = "1.0.0";
  const path = k => new URL(k.url ?? k, "https://x").pathname, caches = { keys: async () => [...stores.keys()], delete: async n => stores.delete(n), open: async n => { if (!stores.has(n)) stores.set(n, new Map()); const m = stores.get(n); return { match: async k => m.get(path(k))?.clone(), put: async (k, r) => void m.set(path(k), r), keys: async () => [...m.keys()].map(k => ({ url: `https://x${k}` })) }; } };
  const fetch = async r => { const p = path(r); if (fails(p)) throw new TypeError("offline"); if (p === "/alt.js" && version !== "1.0.0") return new Response("", { status: 404 }); return new Response(p === "/app.js" && version !== "1.0.0" ? `import { neu } from "./lib/neu.js";\n// ${version}` : `${p} ${version}`); };
  const start = v => { const on = {}, self = { APP_VERSION: { number: v }, addEventListener: (t, f) => { on[t] = f; }, skipWaiting: async () => {}, clients: { claim: async () => {} } }; vm.runInNewContext(src, { self, caches, location: { origin: "https://x" }, URL, Headers, Response, fetch }); return on; };
  const run = (on, type) => { let work = null; on[type]({ waitUntil: p => { work = p; } }); return work; }, get = async (on, p) => { let r; const later = []; on.fetch({ request: { url: `https://x${p}`, method: "GET", mode: "cors" }, respondWith: x => { r = x; }, waitUntil: x => later.push(x) }); const text = await (await r).text(); await Promise.all(later); return text; };
  const old = start("1.0.0"); await run(old, "install"); await run(old, "activate"); for (const p of ["/", "/app.js", "/alt.js"]) await get(old, p);
  version = "1.1.0"; fails = p => p === "/lib/neu.js"; await assert.rejects(run(start("1.1.0"), "install")); fails = () => true; assert.equal(await get(old, "/app.js"), "/app.js 1.0.0");
  fails = () => false; const next = start("1.1.0"); await run(next, "install"); await run(next, "activate"); fails = () => true;
  assert.match(await get(next, "/app.js"), /1\.1\.0/); assert.equal(await get(next, "/lib/neu.js"), "/lib/neu.js 1.1.0"); assert.deepEqual([...stores.keys()], ["v1.1.0"]);
});

test("Mehrere Karten auf einmal: Sprache, Zustand und Bestätigung", () => {
  const c = new Collection([{ id: "a", card: "x-1", language: "de", guess: true, count: 2, added: 1 }, { id: "b", card: "x-2", language: "en", count: 1, added: 1 }, { id: "c", card: "x-3", language: "de", count: 1, added: 1 }].map(e => ({ finish: "flach", variant: "n", condition: "", ...e })));
  assert.deepEqual(c.setAll(["a", "b", "c"], { language: "en" }, e => e.card !== "x-3"), { changed: 2, left: 1 }); assert.equal(c.get("a").language, "en"); assert.equal(c.get("a").guess, undefined); assert.equal(c.get("c").language, "de"); assert.equal(c.count, 4);
  assert.equal(c.setAll(["a", "b"], e => ({ condition: e.card === "x-1" ? "EX" : "NM" })).changed, 3); assert.equal(c.get("a").condition, "EX");
  assert.deepEqual(c.setAll(["a"], { sure: true }), { changed: 2, left: 0 }); assert.deepEqual(c.setAll(["a"], { sure: true }), { changed: 0, left: 0 });
});

test("Ein Exemplar berichtigen: andere Karte, Scan und Zustand bleiben", () => {
  const T = 1798830198081, one = x => ({ id: "a", card: "swsh1-138", language: "de", finish: "", variant: "generated", condition: "EX", count: 1, added: T, scans: [stampScan("swsh1-138", T)], ...x });
  let c = new Collection([one({ sure: true, proof: "++??++" })]), e = c.correct("a", T, { card: "30th-c-028", language: "de", finish: "glanz", variant: "h" });
  assert.deepEqual([e.card, e.condition, e.variant, e.sure, e.proof, c.count], ["30th-c-028", "EX", "h", undefined, undefined, 1]); assert.deepEqual([readScan(e.card, e.scans[0]).at, readScan(e.card, e.scans[0]).valid], [T, true]);
  c = new Collection([one({ count: 2, scans: [stampScan("swsh1-138", T), stampScan("swsh1-138", T + 9000)] })]); e = c.correct("a", T, { card: "30th-c-028", language: "en", guess: true });
  assert.deepEqual([c.count, c.entries.length, e.card, e.guess, readScan(e.card, e.scans[0]).at, readScan("swsh1-138", c.get("a").scans[0]).at], [2, 2, "30th-c-028", true, T, T + 9000]);
  e = c.correct("a", T + 9000, { language: "en" }); assert.deepEqual([e.card, e.language, e.variant], ["swsh1-138", "en", "generated"]);
  assert.equal(read(write([{ ...one(), proof: "+-?+++", sure: true }]))[0].proof, "+-?+++"); assert.equal(read(write([{ ...one(), proof: "böse" }]))[0].proof, undefined);
});

test("Widerspruch: Nummer passt zu zwei Karten, das Bild klar zur anderen – dann fragt die App", () => {
  const file = readFileSync(new URL("../data/looks.bin", import.meta.url)), m = new Matcher(catalog); m.looks = new Looks(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), m.cards); const looks = m.looks;
  const pair = (() => { const seen = new Map(); for (const c of m.cards) { if (c.energy || c.set.region !== "intl" || !c.set.official || looks.row.get(c.id) == null) continue; const k = `${c.number}/${c.set.official}`, o = seen.get(k); if (o && o.keys[0]?.key !== c.keys[0]?.key && o.hp) return [o, c]; if (!o) seen.set(k, c); } })(), [a, b] = pair;
  const see = (x, y) => { const l = new Float32Array(looks.count); l[looks.row.get(a.id)] = x; l[looks.row.get(b.id)] = y; const acc = new Accumulator(); for (let i = 0; i < 2; i++) acc.add({ ...parse([L(a.names.de ?? a.name, .05), L(`${a.hp} KP`, .05), L(`${a.number}/${a.set.official}`, .95)]), looks: l }); const r = m.recognize(acc.merged); return [r.kind, r.matches[0].card.id]; };
  assert.deepEqual(see(.8, .3), ["confident", a.id]); assert.equal(see(.5, .9)[0], "ambiguous");
});

test("Glattes Reverse Holo: kein Muster gefunden schließt die teurere Ausführung dort nicht aus", () => {
  const info = id => ({ id, set: { id: id.split("-")[0] }, variants_detailed: [["a", "normal", 1], ["b", "reverse", 30]].map(([variantId, type, trend], i) => ({ variantId, type, size: "standard", thirdParty: { cardmarket: i + 1 }, pricing: { cardmarket: { idProduct: i + 1, trend, "trend-holo": trend } } })) });
  const of = (card, more) => dearer(info(card), { card, variant: "a", finish: "flach", ...more });
  assert.equal(of("dp3-10")?.price, 30); assert.equal(of("swsh3-10"), null); assert.equal(of("dp3-10", { sure: true }), null);
});

test("Wertvolle Karte: ein Blick genügt nur, wenn Name, Nummer und Bild sie nennen", () => {
  const file = readFileSync(new URL("../data/looks.bin", import.meta.url)), m = new Matcher(catalog); m.looks = new Looks(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), m.cards);
  const c = m.byID.get("base5-20"), look = v => { const l = new Float32Array(m.looks.count); l[m.looks.row.get(c.id)] = v; return l; }, full = { card: c, numberMatches: true, nameSimilarity: 1 };
  assert.equal(m.threefold({ looks: look(.9) }, full), true); assert.equal(m.threefold({ looks: look(.5) }, full), false); assert.equal(m.threefold({}, full), false);
  assert.equal(m.threefold({ looks: look(.9) }, { ...full, numberMatches: false }), false); assert.equal(m.threefold({ looks: look(.9) }, { ...full, nameSimilarity: .8 }), false);
});

test("Trainer als Jubiläums-Nachdruck: Zeichen, Nummer und Bild genügen, auch ohne KP und ohne lesbaren Namen", () => {
  const file = readFileSync(new URL("../data/looks.bin", import.meta.url)), m = new Matcher(catalog); m.looks = new Looks(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), m.cards);
  const look = o => { const l = new Float32Array(m.looks.count); for (const [id, v] of Object.entries(o)) l[m.looks.row.get(id)] = v; return l; }, see = (names, jubilee, looks) => { const acc = new Accumulator(); acc.add({ ...parse([...names, L("101/101", .93)]), looks, jubilee }); const r = m.recognize(acc.merged); return [r.kind, r.matches[0]?.card.id]; };
  const thirty = { score: .89, kind: "30" }, near = look({ "30th-c-021": .65, "30th-139": .59 });
  assert.deepEqual(see([], thirty, near), ["confident", "30th-c-021"]); assert.deepEqual(see([L("N", .13), L("UNTERSTÜTZER", .06), L("©2012", .93)], thirty, near), ["confident", "30th-c-021"]);
  assert.notDeepEqual(see([L("N", .13), L("UNTERSTÜTZER", .06), L("©2012", .93)], { score: 0, kind: null }, look({ "bw3-101": .85 })), ["confident", "30th-c-021"]);
  assert.notEqual(see([], thirty, look({ "sv08-040": .9 }))[0], "confident"); // Bild einer fremden Karte
});

test("Verlesene Ziffer: zeigt das Bild klar eine andere Karte aus demselben Set, zählt die Nummer nicht allein", () => {
  const file = readFileSync(new URL("../data/looks.bin", import.meta.url)), m = new Matcher(catalog); m.looks = new Looks(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), m.cards);
  const see = (numbers, looks) => { const l = new Float32Array(m.looks.count), acc = new Accumulator(); for (const [id, v] of Object.entries(looks)) l[m.looks.row.get(id)] = v; acc.add({ ...parse([L("Pikachu", .08), L("60", .07), L("BASIS", .07), ...numbers.map(t => L(t, .95))]), looks: l }); const r = m.recognize(acc.merged); return [r.kind, r.matches[0].card.id]; };
  const six = { "30th-045": .45, "30th-046": .65 };
  assert.deepEqual(see(["24/30", "045/128"], six), ["confident", "30th-046"]); assert.equal(see(["045/128"], six)[0], "ambiguous");
  assert.deepEqual(see(["23/30", "045/128"], { "30th-045": .65, "30th-046": .5 }), ["confident", "30th-045"]); assert.deepEqual(see(["24/30", "046/128"], six), ["confident", "30th-046"]);
});

test("Suche im Katalog: Name, Nummer, Set und Tippfehler", async () => {
  const { find, meant, span, compare, newest } = await import("../lib/find.js"), m = new Matcher(catalog), ids = (t, s) => find(m, t, s).cards.map(c => c.id);
  assert.deepEqual(ids("Glurak 151").sort(), ["sv03.5-006", "sv03.5-183", "sv03.5-199"]); assert.deepEqual(ids("Charizard 006/165").filter(i => !/^SV/.test(i)).sort(), ["ecard1-6", "sv03.5-006"]); assert.ok(ids("4/102").includes("base1-4")); assert.ok(!ids("4/102").some(i => i.startsWith("base4")));
  const all = find(m, "Glurak"); assert.ok(all.cards.length > 90); assert.ok(all.cards[0].name === "Glurak"); assert.ok(all.cards.every(c => c.keys.some(k => /glurak/.test(k.key))));
  const set = find(m, "151"); assert.equal(set.sets[0].id, "sv03.5"); assert.ok(set.cards.every(c => c.number === "151")); assert.equal(find(m, "Grundset").sets[0].id, "base1");
  assert.deepEqual(ids("Glurak", set.sets[0]).sort(), ["sv03.5-006", "sv03.5-183", "sv03.5-199"]); assert.deepEqual(find(m, "  "), { cards: [], sets: [] }); assert.deepEqual(find(m, "!?"), { cards: [], sets: [] });
  assert.equal(meant(m, "Glurack"), "Glurak"); assert.equal(meant(m, "xyzabc"), null); assert.ok(newest({ year: 2026, id: "me05" }, { year: 2026, id: "me04" }) < 0);
  assert.equal(span(null), null); assert.equal(compare(null), null); assert.equal(compare({ trend: 8.67, avg30: 8.42 }), "Etwa so teuer wie im letzten Monat"); assert.equal(compare({ trend: 15, avg30: 10 }), "50\u00a0% teurer als im letzten Monat"); assert.equal(compare({ trend: 5, avg30: 10 }), "50\u00a0% günstiger als im letzten Monat"); assert.equal(compare({ trend: 0.04, avg30: 0.02 }), "Etwa so teuer wie im letzten Monat");
});
test("Zweite Bildquelle: gleiche Karte, und nie die Kartenrückseite", async () => {
  const { spare, setLogo, pictureSources } = await import("../lib/cards.js"), at = i => spare(i)?.replace("https://images.scrydex.com/pokemon/", "");
  assert.deepEqual(["sv03.5-006", "base1-4", "lc-3", "sv10.5w-001", "swsh9-018", "bwp-BW04", "bwp-BW05", "bwp-BW12", "dpp-DP09", "sma-SV1", "30th-020"].map(at), ["sv3pt5-6/small", "base1-4/small", "base6-3/small", "rsv10pt5-1/small", "swsh9-18/small", "bwp-BW004/small", "bwp-BW005/small", "bwp-BW12/small", "dpp-DP09/small", "sma-SV1/small", "me55-20/small"]);
  for (const id of ["sv10.5b-060", "sv10.5b-080", "fut2020-1", "xya-1"]) assert.equal(spare(id), null, id);
  const list = pictureSources("sv03.5-006", { image: "https://assets.tcgdex.net/de/sv/sv03.5/006" }, true, "de"); assert.match(list[0], /tcgdex.*de.*high/); assert.equal(list.at(-1), "https://images.scrydex.com/pokemon/sv3pt5-6/large"); assert.deepEqual(pictureSources("sv03.5-006", null), []);
  assert.match(setLogo("sv03.5"), /sv3pt5-logo\/logo$/); assert.match(setLogo("SV2a"), /sv2a_ja-logo/); assert.equal(setLogo("E1"), null); assert.equal(setLogo("fut2020"), null);
});
