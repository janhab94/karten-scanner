import test from "node:test";
import assert from "node:assert/strict";
import { changeOf } from "../home-view.js";
import { worthByDay } from "../lib/collection.js";

const today = new Date(2026, 11, 30, 12);
test("Startseite: Veränderung zum letzten Tag davor", () => {
  assert.deepEqual(changeOf([["2026-12-28", 5], ["2026-12-29", 10], ["2026-12-30", 12.5]], today), { amount: 2.5, since: "seit gestern" });
  assert.deepEqual(changeOf([["2026-12-20", 10], ["2026-12-30", 8]], today), { amount: -2, since: "seit 20.12.2026" });
});
test("Startseite: ohne zweiten Tag oder ohne Änderung steht nichts da", () => {
  assert.equal(changeOf([["2026-12-30", 10]], today), null);
  assert.equal(changeOf([["2026-12-29", 10], ["2026-12-30", 10]], today), null);
  assert.equal(changeOf([["2026-12-29", undefined], ["2026-12-30", undefined]], today), null);
});
test("Wertverlauf: eine Karte ohne Preis macht die Summe nicht kaputt", () => {
  const history = { a: { "2026-12-29": { n: 2 }, "2026-12-30": { n: 3 } }, b: { "2026-12-29": { x: 9 }, "2026-12-30": { x: 9 } } };
  assert.deepEqual(worthByDay([{ card: "a", variant: "n", count: 2 }, { card: "b", variant: "n", count: 1 }], () => null, id => history[id]), [["2026-12-29", 4], ["2026-12-30", 6]]);
});
