import test from "node:test"; import assert from "node:assert/strict"; import { execFileSync } from "node:child_process"; import { readFileSync } from "node:fs";
import { BASIS, scope, sizeOf } from "../tools/umfang.mjs";
const all = [...readFileSync(new URL("../tools/pruefen.mjs", import.meta.url), "utf8").match(/const steps = \{([\s\S]*?)\n\};/)[1].matchAll(/(?:^  |, )(\w+): (?:async )?(?:\(\) =>|tests|replay|cloud)/gm)].map(m => m[1]);
test("Prüfumfang: Größe folgt aus der Nummer", () => {
  assert.deepEqual([sizeOf("9.2", "9.2.1"), sizeOf("9.2.1", "9.2.2"), sizeOf("9.2.1", "9.3"), sizeOf("9.3", "10.0")], ["klein", "klein", "mittel", "gross"]);
});
test("Prüfumfang: nur was geändert wurde, Unbekanntes führt zum vollen Protokoll", () => {
  assert.equal(all.length, 28); const s = (...a) => scope(...a, all).steps;
  assert.deepEqual(s("klein", ["README.md"]).sort(), [...BASIS].sort());
  const look = s("klein", ["style.css"]); assert.ok(look.includes("startseite") && !look.includes("aufnahmen1"));
  const find = s("klein", ["lib/matcher.js"]); assert.ok(find.includes("aufnahmen2") && !find.includes("neueKarten")); assert.ok(s("mittel", ["lib/matcher.js"]).includes("neueKarten"));
  assert.ok(s("mittel", ["README.md"]).includes("scanner")); assert.deepEqual(s("gross", ["README.md"]), all); assert.deepEqual(s("klein", ["neu.js"]), all);
});
test("Prüfumfang: jede Datei des Projekts ist zugeordnet, jeder Schritt existiert", () => {
  const files = execFileSync("git", ["ls-files"], { cwd: new URL("..", import.meta.url), encoding: "utf8" }).trim().split("\n").filter(f => f !== ".nojekyll");
  assert.deepEqual(scope("klein", files, all).unknown, []); assert.deepEqual(scope("mittel", files, all).steps, all);
});
