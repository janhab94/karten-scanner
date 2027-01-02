// Welche Prüfschritte braucht eine Version? Das ergibt sich aus der Nummer und den geänderten Dateien. Erklärung in PRUEFPROTOKOLL.md.
export const BASIS = ["version", "programm", "privat", "start", "regeln"];
const recognition = ["katalog", "aufnahmen1", "aufnahmen2", "scanner"], backup = ["sicherung1", "sicherung2", "sicherung3"];
const areas = [
  [/^(README|PRUEFPROTOKOLL)\.md$|^tests\/|^tools\/|^version\.js$|^package\.json$|^\.gitignore$|LICENSE|^sw\.js$|^manifest|^icon/, []], // dafür genügt die Basis
  [/^(style\.css|index\.html)$/, ["startseite", "suche", "sammlung", "scanner"]],
  [/^(search-view|lib\/find)\.js$/, ["startseite", "suche"]],
  [/^home-view\.js$/, ["startseite"]],
  [/^collection-view\.js$/, ["startseite", "suche", "sammlung", "handgriffe", "zustand", "doppelte", "preise", ...backup]],
  [/^lib\/(collection|cards|pictures|unstamp|variant-signs|variant-rules|proof|extra-prints|asia-pictures)\.js$/, ["startseite", "suche", "sammlung", "doppelte", "preise", ...backup]],
  [/^lib\/(cloud|archive)\.js$/, [...backup, "analyse"]],
  [/^lib\/(reports|testlog)\.js$/, ["testmodus"]],
  [/^analyse\/|^lib\/(live|peer)\.js$/, ["analyse"]],
  [/^app\.js$/, ["startseite", "suche", "sammlung", "handgriffe", "zustand", "scanner", "stapel", "rueckkehr", "glanz", "ausschnitt", "verrutscht", "rand", "testmodus", "lernen", "analyse"]],
  [/^lib\/(engine|framing|light|pile|tones)\.js$/, ["scanner", "stapel", "ausschnitt", "verrutscht", "rand", "glanz", "testmodus"]],
  [/^lib\/tilt\.js$/, ["sammlung"]],
  [/^lib\/(foil|picture-foil|shine|wheel|stamp)\.js$/, ["glanz", "scanner"]],
  [/^(training|lib\/learned)\.js$/, ["lernen"]],
  [/^(damage-check|damage-worker|check-worker)\.js$|^lib\/(damage|creases|edgenet|condition)\.js$|^data\/(damage|edge|side)\.onnx$/, ["schaeden", "sammlung"]],
  [/^worker\.js$|^lib\/(vision|locate|jubilee)\.js$|^(models|vendor)\//, [...recognition, "ausschnitt", "glanz", "lernen", "neueKarten"]],
  [/^lib\/(fusion|looks|matcher|ocr|setsign|symbol|text|tongue|tongue-data|words)\.js$|^data\//, [...recognition, "lernen", "neueKarten"]],
];
/** @param old veröffentlichte Nummer @param mine neue Nummer @returns "klein" (9.2.1), "mittel" (9.3) oder "gross" (10.0) */
export const sizeOf = (old, mine) => { const [a, b] = [old, mine].map(v => v.split(".").map(Number)); return a[0] !== b[0] ? "gross" : (a[1] ?? 0) !== (b[1] ?? 0) ? "mittel" : "klein"; };
/** @returns {{steps:string[], unknown:string[]}} unbekannte Dateien führen zum vollen Protokoll, damit nichts durchrutscht */
export function scope(size, files, all) {
  const unknown = files.filter(f => !areas.some(([r]) => r.test(f)));
  if (size === "gross" || unknown.length) return { steps: all, unknown };
  const wanted = new Set([...BASIS, ...files.flatMap(f => areas.find(([r]) => r.test(f))[1])]);
  if (size === "mittel") for (const s of ["startseite", "sammlung", "scanner"]) wanted.add(s); // einmal durch alle Ansichten
  if (size === "klein") wanted.delete("neueKarten"); // die 4.000 alten Aufnahmen genügen
  return { steps: all.filter(s => wanted.has(s)), unknown };
}
