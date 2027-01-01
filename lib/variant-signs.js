// Woran man eine Ausführung erkennt. Die Datenbank nennt nur Kürzel wie „set-logo“ oder „cosmos“, hier stehen Namen und Merkmale auf Deutsch.
import { stampInPicture } from "./unstamp.js";

const FOILS = { // Name, Merkmal
  pokeball: ["Pokéball-Muster", "Im Glanz ist ein Pokéball zu sehen, je nach Set ein großer oder viele kleine. Ein M ist nicht darauf."], masterball: ["Meisterball-Muster", "Im Glanz ist ein Meisterball mit einem M zu sehen, je nach Set ein großer oder viele kleine."], greatball: ["Superball-Muster", "Im Glanz sind viele kleine Superbälle zu sehen."],
  loveball: ["Sympaball-Muster", "Im Glanz sind viele kleine Sympabälle mit einem Herz zu sehen."], quickball: ["Flottball-Muster", "Im Glanz sind viele kleine Flottbälle zu sehen."], duskball: ["Finsterball-Muster", "Im Glanz sind viele kleine Finsterbälle zu sehen."], friendball: ["Freundesball-Muster", "Im Glanz sind viele kleine Freundesbälle zu sehen."],
  "team-rocket": ["Team-Rocket-Muster", "Im Glanz ist immer wieder das R von Team Rocket zu sehen."], energy: ["Energie-Muster", "Im Glanz sind viele kleine Energiesymbole zu sehen."], cosmos: ["Kosmos-Muster", "Im Glanz sind runde Punkte und Wirbel wie in einem Sternennebel zu sehen."], galaxy: ["Galaxie-Muster", "Der Glanz erinnert an einen Sternenhimmel."],
  firework: ["Feuerwerk-Muster", "Der Glanz strahlt sternförmig nach außen, wie ein Feuerwerk."], "cracked-ice": ["Eissplitter-Muster", "Der Glanz ist in eckige Splitter geteilt, wie gesprungenes Eis."], tinsel: ["Lametta-Muster", "Der Glanz besteht aus feinen, kurzen Strichen, wie Lametta."], league: ["Liga-Muster", "Der Glanz trägt das Muster der Pokémon-Liga."],
  gold: ["Gold", "Der Glanz ist goldfarben."], rainbow: ["Regenbogen", "Der Glanz schimmert in Regenbogenfarben."], glitter: ["Glitzer", "Der Glanz besteht aus feinem Glitzer."], mirror: ["Spiegelglanz", "Die Fläche spiegelt glatt, ohne Muster."], crosshatch: ["Gitter-Muster", "Der Glanz zeigt ein Gitter aus gekreuzten Linien."], starlight: ["Sternen-Muster", "Im Glanz sind viele kleine Sterne zu sehen."],
};
const STAMPS = {
  "pre-release": "Prerelease", staff: "Staff", winner: "Winner", finalist: "Finalist", "semi-finalist": "Semi-Finalist", "quarter-finalist": "Quarter-Finalist", champion: "Champion", "player-rewards-program": "Player Rewards", "professor-program": "Professor Program", "30th-anniversary": "30 Jahre Pokémon", "25th-celebration": "25 Jahre Pokémon", "10th-anniversary": "10 Jahre Pokémon",
  "pokemon-center": "Pokémon Center", "pokemon-day": "Pokémon Day", snowflake: "Schneeflocke", "countdown-calendar": "Schneeflocke aus dem Adventskalender", mcdonalds: "McDonald’s", "pokemon-center-ny": "Pokémon Center New York", "w-promo": "W", wotc: "Wizards", "trick-or-trade": "Kürbis (Trick or Trade)", "toys-r-us": "Toys “R” Us", "eb-games": "EB Games", gamestop: "GameStop",
};
// Dieselben Angaben kommen je nach Abfrage auf Deutsch oder Englisch. Hier zählt immer das englische Kürzel.
const SAME = {
  "pokéball": "pokeball", meisterball: "masterball", kosmos: "cosmos", galaxie: "galaxy", sternenlicht: "starlight", energie: "energy", sympaball: "loveball", freundesball: "friendball", flottball: "quickball", finsterball: "duskball", regenbogen: "rainbow", glitzer: "glitter",
  "1. auflage": "1st-edition", "1st edition": "1st-edition", "vorveröffentlichung": "pre-release", "pokémon-center": "pokemon-center", "pokémon-center ny": "pokemon-center-ny", mitarbeiter: "staff", gewinner: "winner", "25. jubiläum": "25th-celebration", professorenprogramm: "professor-program", schneeflocke: "snowflake", richter: "judge", "toys r us": "toys-r-us",
  schattenlos: "shadowless", unbegrenzt: "unlimited", "fehlendes erweiterungssymbol": "missing-expansion-symbol", "goldener rand": "gold-border", "japanische rückseite": "japanese-back", "kein e-reader": "no-e-reader", hochglanz: "glossy", "schattenlose rote wange": "shadowless-red-cheek", "ohne seltenheit": "no-rarity", "abziehbares ditto": "peelable-ditto", "fehlende kp": "missing-hp", "fehlende rückzugskosten": "missing-retreat-cost", "verschobene energiekosten": "shifted-energy-cost",
};
/** Einheitliches Kürzel für Muster, Aufdruck oder Merkmal */
export const code = s => { const t = String(s ?? "").trim().toLowerCase(), year = t.match(/^copyright ([0-9-]+)$/); return year ? `${year[1]}-copyright` : SAME[t] ?? t.replace(/\s+/g, "-"); };
const nice = s => String(s).replace(/[-_]+/g, " ").replace(/(^|\s)\p{L}/gu, c => c.toUpperCase());
const first = s => code(s) === "1st-edition", west = /^(base[1235]|gym[12]|neo[1-4])$/;
export const foilName = f => f ? FOILS[code(f)]?.[0] ?? `Muster ${nice(f)}` : null;
export const stampName = s => first(s) ? "1. Auflage" : code(s) === "set-logo" ? "Set-Logo" : STAMPS[code(s)] ?? (/^worlds-\d{4}$/.test(code(s)) ? `Weltmeisterschaft ${code(s).slice(7)}` : nice(s));
const SUB = { unlimited: "Unbegrenzt", shadowless: "Schattenlos", "no-rarity": "Ohne Seltenheitszeichen", "no-e-reader": "Ohne Punktestreifen", "missing-expansion-symbol": "Ohne Set-Zeichen", "blue-border": "Blauer Rand", "gold-border": "Goldener Rand", "japanese-back": "Japanische Rückseite", "missing-hp": "Ohne KP-Angabe", "missing-retreat-cost": "Ohne Rückzugskosten", glossy: "Glänzend lackiert", "peelable-ditto": "Ditto zum Abziehen", "shadowless-red-cheek": "Schattenlos, rote Backen" };
export const subtypeName = v => { const s = code(v); return !s ? null : SUB[s] ?? (/copyright$/.test(s) ? `Jahr ${s.replace(/-copyright$/, "").replace("-", "–")}` : `Fehldruck ${nice(String(v).replace(/[- ]?(error|fehler)$/i, ""))}`); };

/** EX-Serie: Reverse-Karten tragen das Logo des Sets im Bild. Die Datenbank nennt sie oft „normal“ oder „holo“. */
export const logoReverse = (info, v) => /^ex([7-9]|1[0-6])$/.test(info?.set?.id ?? "") && (v?.stamps ?? v?.stamp ?? []).map(code).join() === "set-logo";
/** EX-Serie ab FireRed & LeafGreen: Bei diesen Reverse-Karten glänzt das Bild, nicht der Rest der Karte. In der Hand sehen sie aus wie Holos, im Handel heißen sie „Reverse Holo“. */
export const shinesInPicture = (info, v) => logoReverse(info, v) || info?.set?.id === "ex6" && (/^reverse$/i.test(v?.type ?? "") || code(v?.foil) === "energy"); // zwei Karten aus ex6 führt die Datenbank mit Energie-Muster als „holo“
const subtypeSign = (raw, info, s = code(raw)) => ({
  unlimited: info?.set?.id === "base1" ? "Rechts am Bildrahmen liegt ein Schatten." : "", shadowless: "Rechts am Bildrahmen fehlt der Schatten.", "shadowless-red-cheek": "Rechts am Bildrahmen fehlt der Schatten, und Pikachus Backen sind rot statt gelb.",
  "no-rarity": "Unten rechts fehlt das Zeichen für die Seltenheit (Kreis, Raute oder Stern).", "no-e-reader": "Am Rand fehlt der Streifen aus winzigen Punkten.", "missing-expansion-symbol": "Rechts unter dem Bild fehlt das Zeichen des Sets.",
  "blue-border": "Der Rand ist blau.", "gold-border": "Der Rand ist goldfarben.", "japanese-back": "Die Rückseite sieht aus wie bei japanischen Karten.", glossy: "Die Oberfläche ist glänzend lackiert.", "missing-hp": "Die Angabe der KP fehlt.", "missing-retreat-cost": "Unten fehlen die Rückzugskosten.", "peelable-ditto": "Vorn klebt eine Folie, darunter steckt Ditto.",
}[s] ?? (/copyright$/.test(s) ? `Unten in der kleinen Zeile steht ${s.replace(/-copyright$/, "").replace("-", "–")}.` : `Seltener ${subtypeName(raw)}.`));

/** @param v Ausführung @param list alle Ausführungen der Karte @param area Bereich des Glanzes
 *  @returns {{ text: string[], spot: [number, number]|null, has: boolean, missing: string }} Merkmale; Stelle des Stempels in Anteilen der Karte und ob er dort sitzt; was das Bild nicht zeigt */
export function signsOf(v, list, info, area, german = false) {
  const text = [], lost = [], set = info?.set?.id ?? "", at = stampInPicture(info?.id ?? "", german), usual = stampInPicture(info?.id ?? ""), kind = String(info?.category ?? "");
  if (list.some(o => o !== v && o.name === v.name)) text.push("Die Datenbank führt diese Ausführung doppelt.");
  text.push(v.stamps.includes("30th-anniversary") && v.type === "holo" ? "Die Karte glänzt. In diesem Set gibt es sie nur so." : /^metall?$/.test(v.type) ? "Die Karte ist aus Metall." : v.type === "lenticular" ? "Das Bild bewegt sich beim Kippen." : { "": "Kein Glanz, die Karte ist überall gleich matt.", bild: "Nur das Bild glänzt.", rahmen: "Alles rund um das Bild glänzt, das Bild selbst nicht.", ganz: "Die ganze Vorderseite glänzt." }[area] ?? "");
  if (v.foil) { const known = FOILS[code(v.foil)]; text.push(known ? known[1] : `Der Glanz hat ein besonderes Muster: ${nice(v.foil)}.`); if (!["pokeball", "masterball", "cosmos", "gold", "rainbow"].includes(code(v.foil))) lost.push("Muster"); }
  if (v.type === "holo" && /strahlend|radiant/i.test(info?.rarity ?? "")) text.push("Strahlende Karten glänzen auch im Textfeld und sehen deshalb wie Reverse Holo aus. Es gibt sie aber nur so.");
  if (v.extra) text.push(`Sie lag einer Kollektion oder Box bei.${v.market ? "" : " In der Datenbank fehlt sie, deshalb gibt es hier keinen Preis."}`);
  if (shinesInPicture(info, v)) text.push("Im Handel heißt sie „Reverse Holo“, und dieser Preis gilt.");
  const editions = list.some(o => o.first), place = !west.test(set) ? "" : /^pok/i.test(kind) ? "links unter dem Bild" : /^energ/i.test(kind) && usual?.[1] < 200 ? "oben rechts" : "unten links";
  if (editions) text.push(v.first ? `Mit Stempel „Edition 1“${place ? `: ein kleiner schwarzer Kreis mit einer 1, ${place}` : ""}.` : `Ohne Stempel „Edition 1“${place ? `: ${place[0].toUpperCase()}${place.slice(1)} ist kein kleiner Kreis mit einer 1` : ""}.`);
  if (v.first && !at) lost.push("Stempel");
  for (const s of v.stamps) if (!first(s)) { text.push(code(s) === "set-logo" ? logoReverse(info, v) ? "Unten rechts im Bild ist das Logo des Sets aufgedruckt." : "Auf der Karte ist das Logo des Sets aufgedruckt." : `Zusätzlicher Aufdruck: ${stampName(s)}.`); if (!(code(s) === "set-logo" && logoReverse(info, v))) lost.push("Aufdruck"); }
  if (v.subtype) { const s = subtypeSign(v.subtype, info); if (s) { text.push(s); const sub = code(v.subtype); /* Die Fotos vom Grundset zeigen die Fassung ohne Schatten */ if (/copyright$/.test(sub)) lost.push("Jahreszahl"); else if (sub === "unlimited") { if (set === "base1") lost.push("Schatten"); } else if (!(sub === "shadowless" && set === "base1")) lost.push("Besonderheit"); } }
  if (v.size && v.size !== "standard") text.push(v.size === "jumbo" ? "Übergroße Karte, etwa so groß wie ein Blatt Papier." : `Andere Größe: ${nice(v.size)}.`);
  const what = [...new Set(lost)];
  return { text: text.filter(Boolean), spot: editions && at ? [(at[0] + 22) / 500, (at[1] + 18) / 698] : null, has: v.first, missing: what.length ? `Auf dem Bild hier nicht zu sehen: ${what.join(", ")}.` : "" };
}
