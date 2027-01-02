// Prüfprotokoll vor jeder Veröffentlichung, Erklärung in PRUEFPROTOKOLL.md.
// Aufruf: node tools/pruefen.mjs <Materialordner> [Schritt,Schritt | alles]   Welche Schritte nötig sind, bestimmt umfang.mjs.   Danach: node tools/pruefen.mjs online
// Nur wenn am Ende „FREIGABE“ steht, darf veröffentlicht werden. Fehlt Prüfmaterial, gilt der Schritt als nicht bestanden.
import { spawn, execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { scope, sizeOf } from "./umfang.mjs";
const app = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, ""), [first, only] = process.argv.slice(2), git = (...a) => execFileSync("git", ["-C", app, ...a], { encoding: "utf8", maxBuffer: 1e9 });
const version = text => text.match(/number: "([\d.]+)"/)?.[1], mine = version(readFileSync(app + "/version.js", "utf8"));

if (first === "online") { // nach dem Hochladen: Ist genau dieser Stand veröffentlicht?
  const r = ((await (await fetch("https://api.github.com/repos/janhab94/karten-scanner/actions/runs?per_page=5")).json()).workflow_runs ?? []).find(r => r.head_sha === git("rev-parse", "HEAD").trim());
  console.log(`Version ${mine}: ${r ? r.status + ", " + r.conclusion : "noch nicht begonnen"}`); process.exit(r?.conclusion === "success" ? 0 : 1);
}

const M = first?.replace(/\/$/, ""), run = (cmd, args, cwd = app, seconds = 240) => new Promise(done => {
  const p = spawn(cmd, args, { cwd, env: { P: "8483", ...process.env, APP: app } }); let text = ""; const t = setTimeout(() => { text += "\nZEIT ABGELAUFEN"; p.kill(); }, seconds * 1000);
  p.stdout.on("data", d => text += d); p.stderr.on("data", d => text += d); p.on("close", code => { clearTimeout(t); done({ code, text }); });
});
const page = async (file, args, check, seconds) => { const r = await run("node", [file, ...args], M + "/npm", seconds), bad = /FEHLER|Error:|ZEIT ABGELAUFEN/.exec(r.text); return bad ? "Fehlermeldung: " + r.text.slice(bad.index, bad.index + 160) : check(r.text) ? "" : "unerwartetes Ergebnis: " + r.text.slice(-300); };
const tests = args => async () => { const r = await run("node", ["--test", ...args]), n = +r.text.match(/^# pass (\d+)/m)?.[1]; return r.code || !n ? r.text.match(/not ok.*/)?.[0] ?? "keine Tests gelaufen" : ""; };
const cloud = part => async () => { const r = await run("node", ["cloudui.mjs", app, part], M + "/agenten/daten"); return /alles gut/.test(r.text) ? "" : r.text.match(/ABBRUCH.*|FEHLT.*|falsch.*/i)?.[0] ?? r.text.slice(-300); };
// Alte Aufnahmen neu auswerten: keine falsche Karte, und höchstens 1 % weniger gezählt als beim bisher besten Stand.
const replay = (list, out, before) => async () => {
  const T = M + "/agenten/turm2000"; if (!existsSync(`${T}/${out}`)) return "Aufnahmen fehlen";
  const r = await run("env", [`LIST=${T}/${list}.json`, `OUT=${T}/${out}`, `STAND=${T}/pruef_${out}.json`, "node", "auswertung.mjs", "kurz"], T), m = r.text.match(/(\d+) von (\d+): gezählt (\d+), zur Prüfung \d+, FALSCH (\d+)/);
  if (!m) return r.text.slice(-200); console.log("     ", m[0]); return m[1] !== m[2] ? "nicht alle Karten gelesen" : +m[4] ? m[4] + " falsch" : before && +m[3] < before * .99 ? `nur ${m[3]} statt ${before} gezählt` : "";
};
const steps = {
  version: async () => { const old = version(git("show", "origin/main:version.js")), n = v => [0, 1, 2].reduce((s, i) => s * 1000 + +(v.split(".")[i] ?? 0), 0); /* 9.3 zählt wie 9.3.0 */ return n(mine) > n(old) ? "" : `Version ${mine} ist nicht neuer als ${old}`; },
  programm: async () => { for (const f of git("ls-files", "--cached", "--others", "--exclude-standard").split("\n").filter(f => /^(lib\/|tools\/|[^/]+$).*\.m?js$/.test(f) && existsSync(app + "/" + f))) { const r = await run("node", ["--check", f]); if (r.code) return f + ": " + r.text.slice(0, 200); } return ""; },
  start: async () => { const r = await run("node", ["tools/pruefen-offline.mjs"]); return /in Ordnung/.test(r.text) ? "" : r.text.slice(-400); },
  privat: async () => { // Das Repository ist öffentlich: keine Schlüssel, keine Adressen, keine Fotos, keine Sammlung.
    const added = git("diff", "origin/main").split("\n").filter(l => l.startsWith("+")).join("\n"), fresh = [...new Set((git("diff", "--name-only", "--diff-filter=A", "origin/main") + git("ls-files", "--others", "--exclude-standard")).split("\n").filter(Boolean))];
    const text = added + fresh.filter(f => /\.(m?js|md|json|py|html|css|txt)$/.test(f)).map(f => readFileSync(app + "/" + f, "utf8")).join("\n");
    if (/gh[pousr]_[A-Za-z0-9]{30}|github_pat_[A-Za-z0-9_]{40}/.test(text)) return "sieht nach einem GitHub-Schlüssel aus"; if (/[\w.+-]+@(?:gmail|gmx|web|icloud|outlook|hotmail|yahoo|t-online)\.\w+/i.test(text)) return "private E-Mail-Adresse";
    const photo = fresh.filter(f => /\.(jpe?g|png|webp|heic|mjpeg|mp4)$/i.test(f) || /sammlung\.json|protokoll/i.test(f) && !f.endsWith(".md")); return photo.length ? "neue Bilder oder Daten bitte ansehen: " + photo.join(", ") : ""; },
  regeln: tests(["--test-skip-pattern=Knicke|ganzer Katalog"]), schaeden: tests(["--test-name-pattern=Knicke"]), katalog: tests(["--test-name-pattern=ganzer Katalog"]),
  aufnahmen1: replay("liste2000", "aus2000", 1839), aufnahmen2: replay("liste2000b", "aus2000b", 1849),
  neueKarten: async () => { const T = M + "/agenten/turm2000", name = process.env.NEU; if (!name) return "NEU=<Name der Liste mit 100 unbenutzten Karten> fehlt"; const r = await run("env", [`LIST=${T}/liste${name}.json`, `OUT=${T}/aus${name}`, "./lauf2.sh", "2", "70"], T, 3000); return /FERTIG/.test(r.text) ? replay("liste" + name, "aus" + name, 85)() : r.text.slice(-200); },
  scanner: () => page("p_stand.mjs", ["stand", "32"], t => { const c = [...t.matchAll(/^  (\S+) \d+x \d+ms/gm)].map(m => m[1]), good = ["sv01-198", "base5-20", "sv06-035", "neo4-39"]; return good.every(x => c.includes(x)) && c.every(x => good.includes(x)) && /base5-20,base5-20,sv06-035,sv06-035/.test(c.join()); }),
  stapel: () => page("p_stapel.mjs", ["stand", "32", "schwer"], t => { const c = [...t.matchAll(/^  (\S+) \d+x \d+ms/gm)].map(m => m[1]), n = id => c.filter(x => x === id).length; const asked = [...t.matchAll(/^  PRÜFEN (.*?) \[(\S+?)[\],]/gm)], once = asked.length === 1 && asked[0][1] === "Zu schnell durchgeschoben" && asked[0][2] === "sv06-035" && n("sv06-035") === 1; /* auf einem langsamen Rechner darf sie nach einer der beiden fragen, aber keine verlieren */ return (once || !asked.length && n("sv06-035") === 2 && /1568Hz/.test(t)) && n("sv01-198") === 1 && n("base5-20") === 1 && n("neo4-39") >= 1 && c.length === n("sv06-035") + 2 + n("neo4-39"); }), // hängende, schnelle und doppelte Karten
  rueckkehr: () => page("p_rueckkehr.mjs", [app], t => /zurück \[ \d+, 'live'/.test(t) && /abgewürgt \[ \d+, 'live'/.test(t) && /Prozesse 2/.test(t) && /Knopf da true/.test(t)),
  handgriffe: () => page("p_hand.mjs", [app], t => /ALLES GUT/.test(t) && !/✗/.test(t)),
  glanz: () => page("p_shine.mjs", ["f3", "8396"], t => /sv04-134 \| Reverse/.test(t) && /swsh6-86 \| Normal/.test(t) && !/PRÜFEN/.test(t)),
  startseite: () => page("heim.mjs", [], t => (t.match(/Breite ok true/g) ?? []).length === 6 && ["Einzelansicht true", "Kamera läuft [ true, true ]", "Prüfen true", "Prüfdialog true", "Tipps true", "Kopf true", "Alle true true"].every(x => t.includes(x)) && !t.includes("FEHLER")),
  suche: () => page("p_suche.mjs", [app], t => /ALLES GUT/.test(t) && !/✗/.test(t)),
  sammlung: () => page("p_ui.mjs", ["390"], t => { const [, n, m] = t.match(/gewählt gelöscht (\d+) → (\d+)/) ?? []; return n > 2 && n - m === 2 && t.includes(`zurück ${n}\n`) && /geleert \[ 0, 0, \d+ \]/.test(t) && /Breite ok: true/.test(t); }),
  doppelte: () => page("p_doppelt.mjs", [], t => /×2 \| Felori/.test(t) && /Karten gesamt 6/.test(t) && /zurück 2/.test(t)),
  testmodus: () => page("p_testmodus.mjs", ["auto"], t => /echt: 0, test: \d/.test(t) && !/echt: 0, test: 0,/.test(t) && /danach \{ sammlung: false/.test(t)),
  analyse: () => page("p_live.mjs", [app], t => /ALLES GUT/.test(t) && !/✗/.test(t)),
  lernen: () => page("p_lernen.mjs", ["auto"], t => /Schon einmal verwechselt|schon einmal verwechselt/.test(t) && /Noch keine gemerkt/.test(t)),
  ausschnitt: () => page("p_schief.mjs", ["auto"], t => { const c = [...t.matchAll(/^(\S+) \|/gm)].map(m => m[1]).reverse().join(); return /base5-20,base5-20,sv06-035,sv06-035/.test(c) && /neo4-39,sv01-198/.test(c); }),
  verrutscht: () => page("p_rutsch.mjs", ["stand", "55", "film_ruhig", "0.16", "26"], t => { const c = [...t.matchAll(/^  (\S+) \d+x \d+ms/gm)].map(m => m[1]), x = +t.match(/shiftX\\?":(-?[\d.]+)/)?.[1]; return c.length >= 3 && Math.abs(x + 0.25) < 0.03 && c.every(k => ["sv01-198", "base5-20", "sv06-035", "neo4-39"].includes(k)) && c.indexOf("neo4-39") > 0; }),
  rand: () => page("p_rand.mjs", [], t => (t.match(/^✓/gm) ?? []).length === 8 && !/✗/.test(t)),
  zustand: () => page("p_zustand.mjs", [], t => (t.match(/^✓/gm) ?? []).length === 10 && !/✗/.test(t)),
  preise: () => page("p_preise.mjs", ["f3", "8399"], t => /Preise von gestern, neu geöffnet: [1-9]/.test(t) && /noch einmal geöffnet: 0 Abrufe/.test(t)),
  sicherung1: cloud("neuinstallation,speicherweg,geloescht,leeresGeraet,netz"), sicherung2: cloud("schliessen,zwei,dateien"), sicherung3: cloud("kaputt,voll"),
};
const old = version(git("show", "origin/main:version.js")), size = sizeOf(old, mine), files = [...new Set([...git("diff", "--name-only", "origin/main").split("\n"), ...git("ls-files", "--others", "--exclude-standard").split("\n")])].filter(Boolean);
const plan = scope(size, files, Object.keys(steps)), full = !only || only === "alles";
if (full) console.log(`Version ${mine} (${size}, bisher ${old}), geändert: ${files.join(", ") || "nichts"}${plan.unknown.length ? `\nNicht zugeordnet, deshalb alles: ${plan.unknown.join(", ")}` : ""}`);
const needs = new Set(["aufnahmen1", "aufnahmen2", "neueKarten", "scanner", "stapel", "rueckkehr", "handgriffe", "glanz", "startseite", "suche", "sammlung", "doppelte", "testmodus", "analyse", "lernen", "ausschnitt", "verrutscht", "rand", "zustand", "preise", "sicherung1", "sicherung2", "sicherung3"]), chosen = !only ? plan.steps : only === "alles" ? Object.keys(steps) : Object.keys(steps).filter(k => only.split(",").includes(k)), result = [];
// Ein vergessener Testserver würde still eine andere Fassung der App ausliefern
let stale = ""; try { stale = execFileSync("pgrep", ["-af", "node sv[0-9]+\\.mjs"]).toString().trim(); } catch { /* keiner da */ }
if (stale) { console.log(`Es laufen noch Testserver, erst beenden:\n${stale}`); process.exit(1); }
for (const k of chosen) { // nacheinander: Überlastung führt zu falschen Fehlern
  const t = Date.now(); let why; try { why = needs.has(k) && !(M && existsSync(M)) ? "Prüfmaterial fehlt" : await steps[k](); } catch (e) { why = e.message.slice(0, 300); }
  result.push([k, why]); console.log(why ? "✗" : "✓", k, `${Math.round((Date.now() - t) / 1000)} s`, why);
}
const bad = result.filter(r => r[1]).length; console.log(bad ? `\n${bad} von ${result.length} nicht bestanden: NICHT VERÖFFENTLICHEN` : !full ? "\nTeilprüfung bestanden, keine Freigabe" : `\nVersion ${mine}: alle ${result.length} nötigen Punkte bestanden, FREIGABE`); process.exit(bad ? 1 : 0);
