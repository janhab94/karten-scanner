import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Matcher } from "../lib/matcher.js";
import { Words } from "../lib/words.js";

test("Kartentext: gleiche Texte gelten als Nachdruck, verschiedene nicht", () => {
  const m = new Matcher(JSON.parse(readFileSync(new URL("../data/catalog.json", import.meta.url)))), b = readFileSync(new URL("../data/words.bin", import.meta.url));
  const words = new Words(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), m.cards), card = id => m.byID.get(id);
  assert.equal(words.alike(card("swsh3-44"), card("swsh4.5sv-SV024")), true);
  assert.equal(words.alike(card("swsh3-44"), card("swsh3-45")), false);
});
