import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse, number, key } from "../lib/text.js";
import { Matcher } from "../lib/matcher.js";
import { ScanEngine } from "../lib/engine.js";

const matcher = new Matcher(JSON.parse(readFileSync(new URL("../data/catalog.json", import.meta.url))));
const L = (text, y) => ({ text, y });
const sure = lines => { const r = matcher.recognize(parse(lines)); assert.equal(r.kind, "confident", JSON.stringify([r.reason, r.matches.map(m => [m.card.id, m.score])])); return r.matches[0]; };

test("moderne deutsche Karte", () => {
  const m = sure([L("Phase 2", .03), L("Glurak-ex", .05), L("KP 330", .05), L("Entwickelt sich aus Glutexo", .09), L("Schwäche", .85), L("G MEW DE 006/165", .95), L("©2023 Pokémon / Nintendo", .97)]);
  assert.deepEqual([m.card.id, m.language], ["sv03.5-006", "de"]);
});
test("alte Karte deutsch und englisch", () => {
  const de = sure([L("Entwickelt sich aus Glutexo", .04), L("Glurak 120 KP", .07), L("Schwäche Resistenz Rückzugskosten", .88), L("4/102", .97)]);
  assert.deepEqual([de.card.id, de.language], ["base1-4", "de"]);
  assert.equal(sure([L("Charizard 120 HP", .07), L("weakness resistance retreat cost", .88), L("4/102 ★", .97)]).language, "en");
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
test("spätes Ergebnis der vorigen Karte wird verworfen", () => {
  const { engine, show } = stage(); const at = c => ({ x: .5, y: .5, area: .4, hash: c.hash });
  let t = 0; while (!engine.observe(t += .1, at(glurak)));
  for (let i = 0; i < 10; i++) engine.observe(t += .1, at(bisasam));
  assert.equal(engine.finishedReading(parse(glurak.lines)), null);
});
