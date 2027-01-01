// Übersetzt die Protokollzeilen der App in kurze, einfache Sätze. null: für den Zuschauer unwichtig.
const KINDS = ["weiße Stellen", "Flecken oder Schmutz"], PLACES = { ol: "Ecke oben links", or: "Ecke oben rechts", ur: "Ecke unten rechts", ul: "Ecke unten links", o: "Rand oben", r: "Rand rechts", u: "Rand unten", l: "Rand links", bild: "obere Hälfte", text: "untere Hälfte" };

/** Grund der App → [was los ist, was man tun kann] */
const WHY = {
  "Nummer nicht lesbar": ["Die Kartennummer war nicht zu lesen.", "Mehr Licht hilft oft."],
  "Kartennummer nicht lesbar": ["Die Kartennummer war nicht zu lesen.", "Mehr Licht hilft oft."],
  "Nummer nur einmal lesbar": ["Die Nummer war nur auf einem Bild lesbar.", "Lass die Karte etwas länger liegen."],
  "Zweites Exemplar? Nummer nicht lesbar": ["Vielleicht dieselbe Karte noch einmal, aber die Nummer war nicht zu lesen.", "Entscheide am iPhone, ob sie zählt."],
  "Set nicht eindeutig": ["Das Set war nicht sicher zu erkennen.", "Wähle am iPhone das richtige Set."],
  "Name weicht ab": ["Der gelesene Name passt nicht ganz zur Karte.", "Prüfe am iPhone, ob es die richtige ist."],
  "Mehrere sehr ähnliche Karten": ["Mehrere Karten sehen fast gleich aus.", "Wähle am iPhone die richtige."],
  "Nicht sicher erkennbar": ["Die Karte war nicht sicher zu erkennen.", "Wähle am iPhone die richtige."],
  "Kein lesbarer Text": ["Auf der Karte war keine Schrift zu lesen.", "Mehr Licht oder gerade hinlegen hilft."],
  "Nummer bekannt, aber kein passender Name": ["Nummer und Name passen nicht zusammen.", "Prüfe am iPhone, welche Karte es ist."],
  "Keine passende Karte im Katalog": ["Dazu gibt es keine passende Karte in der Datenbank.", "Suche sie am iPhone von Hand."],
  "Original oder Nachdruck, Jahr nicht lesbar": ["Original oder Nachdruck? Das Jahr unten war nicht zu lesen.", "Wähle am iPhone die richtige."],
  "Zwei gleiche Karten, nur der Buchstabe trennt sie": ["Es gibt zwei gleiche Karten, nur ein Buchstabe ist anders.", "Wähle am iPhone die richtige."],
  "Wurde schon einmal verwechselt": ["Diese Karte wurde schon einmal verwechselt.", "Schau am iPhone kurz nach, ob sie stimmt."],
  "Kartentext passt zu einer anderen Karte": ["Der Text auf der Karte passt zu einer anderen Karte.", "Wähle am iPhone die richtige."],
  "Zu schnell durchgeschoben": ["Die Karte war zu schnell wieder weg.", "Leg sie noch einmal hin."],
  "Karte nicht ganz im Bild. Etwas weiter weg halten": ["Die Karte war nicht ganz im Bild.", "Halte das iPhone etwas weiter weg."],
};
export const why = reason => Object.hasOwn(WHY, reason ?? "") ? WHY[reason] : [reason ? `${reason.replace(/\.$/, "")}.` : "Die Karte war nicht sicher zu erkennen.", "Schau am iPhone nach."];

const dot = s => /[.!?…]$/.test(s) ? s : `${s}.`;
const talks = {
  Lesen(t) {
    if (/^nächste Karte wartet/.test(t)) return "Die nächste Karte liegt schon da, es geht schneller weiter.";
    if (!/^Aufnahme \d+/.test(t)) return null;
    const part = k => t.match(new RegExp(` · ${k} (.*?)(?= · |$)`))?.[1]?.replace(/ \(vergrößert.*/, "") ?? "–", number = part("Nummern").split(" ")[0].replace(/\/\?$/, ""), name = part("Namen") !== "–";
    if (number !== "–" && number) return name ? `Name und Nummer ${number} gelesen.` : `Nummer ${number} gelesen, Name noch nicht.`;
    return name ? "Name gelesen, Nummer noch nicht." : "Noch keine Schrift gelesen.";
  },
  Ergebnis(t) {
    const m = t.match(/^(gezählt|dieselbe Karte, nicht noch einmal gezählt|zur Prüfung): (?:–|\S+ (.*?))(?: \[(.*)\])?, \d+ Aufnahmen, \d+ ms$/); if (!m) return null;
    const name = m[2] || "Karte"; // Name ohne Kürzel wie „ex11-34“
    return m[1] === "gezählt" ? `${name}: gezählt.` : m[1] === "zur Prüfung" ? `${m[2] ? `${name}?` : "Nicht erkannt."} Bitte prüfen. ${why(m[3])[0]}` : `${name}: liegt noch da, nicht doppelt gezählt.`;
  },
  Ausführung(t, name) {
    const s = t.replace(/^\S+: /, ""), say = x => `${name}${x}`; let m;
    if (m = s.match(/^(.+), andere Ausführungen gibt es nicht$/)) return say(`${m[1]}, etwas anderes gibt es nicht.`);
    if (m = s.match(/, ([^,]+) angenommen$/)) return say(`vermutlich ${m[1]}.`);
    if (/^nicht bestimmt/.test(s)) return say("Ausführung ließ sich nicht prüfen.");
    if (/^offen, /.test(s)) return say("Ausführung offen, das Vergleichsbild fehlt.");
    if (m = s.match(/^(.+, Auflage offen) \(/)) return say(`${m[1]}.`);
    m = s.match(/ → (.+)$/); if (!m) return null;
    if (m[1] === "reverse") return say(/Set-Logo/.test(s) ? "Set-Logo im Bild erkannt." : "Reverse Holo erkannt.");
    return say({ flach: "kein Reverse Holo.", annahme: "vermutlich die gewöhnliche Ausführung.", offen: "Ausführung nicht sicher erkannt." }[m[1]] ?? dot(m[1]));
  },
  Schäden(t, name) {
    const s = t.replace(/^\S+: /, "").replace(/, \d+ ms$/, "");
    if (s === "nichts Auffälliges") return `${name}keine Schäden aufgefallen.`;
    if (s === "nicht vergleichbar") return `${name}Schäden ließen sich nicht prüfen.`;
    const found = [...s.matchAll(/(?:^| )([01])(ol|or|ur|ul|o|r|u|l|bild|text)(?= |$)/g)]; if (!found.length) return null;
    return `${name}vielleicht beschädigt. ${KINDS.map((k, i) => [k, [...new Set(found.filter(f => +f[1] === i).map(f => PLACES[f[2]]))]]).filter(([, p]) => p.length).map(([k, p]) => `${k[0].toUpperCase()}${k.slice(1)}: ${p.join(", ")}`).join(". ")}.`;
  },
  Lage(t, name) { const m = t.match(/nachher (-?[\d.]+)$/); return m && +m[1] < 0.4 ? `${name}liegt vielleicht nicht richtig im Rahmen.` : null; }, // dieselbe Grenze wie in der App
  Lampe(t, name) { return /lässt sich nicht schalten/.test(t) ? "Die Lampe lässt sich nicht einschalten." : /Karte bewegt/.test(t) ? `${name}zu früh bewegt, der Glanz ließ sich nicht messen.` : null; },
  Licht: t => /^Nummern oft unscharf/.test(t) ? "Die Schrift ist schlecht zu lesen, das Licht bleibt an." : null, // an und aus steht schon oben
  Leer: () => "Keine Karte zu sehen.",
  Suche: t => /^Karte neben/.test(t) ? "Die Karte liegt neben dem Rahmen." : /^zu weit weg/.test(t) ? "Die Karte liegt zu weit daneben. Leg sie ins Fach." : null,
  Ausschnitt: t => /^von selbst/.test(t) ? "Das Bild wurde auf die Karte ausgerichtet." : null,
  Ausrichten: t => /^gefunden: /.test(t) ? `Ausgerichtet an: ${t.slice(10)}.` : /^keine Karte sicher/.test(t) ? "Ausrichten hat nicht geklappt, nichts verstellt." : null,
  Nachtrag: t => /trotzdem gezählt$/.test(t) ? "Die Karte war schnell weg, wurde aber gezählt." : null, // alles andere sagt „Ergebnis“
  Anlernen: t => { const m = t.match(/^\S+ als (.+?), (?:un)?sicher, /); return m ? `Bild zum Lernen gespeichert (${m[1]}).` : null; },
  Gelernt: t => / war in Wirklichkeit /.test(t) ? "Verwechslung gemerkt." : / bestätigt$/.test(t) ? "Bestätigung gemerkt." : null,
  Meldung: t => /^Bitte prüfen: /.test(t) ? null : /^Texterkennung/.test(t) ? "Das Lesen startet neu." : /^Speicher voll/.test(t) ? "Der Speicher am iPhone ist voll." : dot(t), // schon einfach formuliert
  Fehler: t => /^(Lesen|Kamera|Neustart|Teilen): |, Neustart$/.test(t) ? null : /^Laden: /.test(t) ? "Foliant konnte nicht laden. Prüfe das Internet am iPhone." : "In der App gab es einen kleinen Fehler.", // die ersten meldet schon „Meldung“
  Seite: t => t === "in den Hintergrund" ? "Foliant ist am iPhone nicht mehr im Vordergrund." : "Foliant ist am iPhone wieder offen.",
};
/** @param nameOf card-ID → Name oder nichts; ohne ihn steht der Satz allein */
export function plain(kind, text, nameOf = () => null) {
  if (!Object.hasOwn(talks, kind)) return null;
  const t = String(text ?? ""), id = t.match(/^(\S+): /)?.[1], name = id && nameOf(id), s = talks[kind](t, name ? `${name}: ` : "");
  return s ? s[0].toUpperCase() + s.slice(1) : null;
}
