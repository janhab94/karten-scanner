// Was an einer Karte geprüft wurde. Je Merkmal ein Zeichen: „+“ passt, „-“ widerspricht, „?“ nicht gelesen. So bleibt es beim Exemplar in der Sammlung.
export const FEATURES = ["Name", "Nummer", "Set", "Bild", "KP", "Jahr"];
/** @param match die erkannte Karte mit ihren Treffern @param e alles Gelesene @param look Ähnlichkeit mit dem Katalogbild */
export function proofOf(match, e, look = match?.looks) {
  const c = match?.card; if (!c) return null; const say = (known, fits) => !known ? "?" : fits ? "+" : "-";
  const years = [c.set.year - 1, c.set.year, c.set.year + 1], jubilee = e.jubilee?.seen > 0 || /^(cel25cc|30th-c|clb|clc|clv)$/.test(c.set.id); // Nachdrucke tragen das Jahr des Originals
  return [
    say(e.names?.length && match.nameSimilarity >= 0.3, match.nameSimilarity >= 0.8).replace("-", "?"), // schlecht gelesen ist kein Widerspruch
    say(e.numbers?.length, match.numberMatches), match.setConfirmed ? "+" : "?",
    look == null ? "?" : look >= 0.6 ? "+" : look < 0.45 ? "-" : "?",
    say(e.hp && c.hp, +e.hp === +c.hp), say(e.year && c.set.year && !jubilee, years.includes(+e.year)),
  ].join("");
}
export const valid = p => typeof p === "string" && /^[+?-]{6}$/.test(p);
/** Zeilen für die Detailansicht: [Merkmal, Ergebnis, Zeichen] */
export const describe = p => valid(p) ? FEATURES.map((f, i) => [f, { "+": "passt", "-": "passt nicht", "?": "nicht geprüft" }[p[i]], p[i]]) : [];
