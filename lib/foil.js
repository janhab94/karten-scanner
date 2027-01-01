import { shinesInPicture } from "./variant-signs.js";

// Stellt nach, wo und wie eine Ausführung glänzt. Echte Fotos je Ausführung liefert die Datenbank nicht.

// Bildfenster je Kartengeneration: links, oben, rechts, unten in Prozent der Karte. Ausgemessen an je sechs Pokémon- und drei Trainerkarten aus 19 Sets.
const WINDOWS = [
  [/^(sv|me|swsh|cel|s\d|s-|m\d)/i, [7.7, 9.7, 92.6, 47.4], [7.8, 14.3, 92.8, 51.7]],
  [/^(sm|det)/i, [5.7, 8.4, 94.6, 48], [5.5, 13, 94.6, 52]],
  [/^(bw|xy|g1|dc1|dv1|cp)/i, [8.6, 9.9, 91.4, 49.9], [9.6, 16, 90.2, 51]],
  [/^(hgss|col|l\d|ll)/i, [3.7, 8.3, 96, 52.9], [6.5, 13.6, 93.2, 54.4]],
  [/^(dp|pl|pt|ru|pop[6-9])/i, [6.9, 9.2, 93.3, 50.4], [8.8, 14, 91, 50.2]],
  [/^(ex|pop|np|tk|adv|pcg)/i, [7.3, 9.3, 92.7, 46.8], [8.8, 14.2, 91.2, 49.2]],
  [/^(ecard|bog|e\d)/i, [9.8, 11.4, 96.3, 48.7], [9.6, 15.7, 90.2, 51]],
  [/./, [10.6, 11.4, 89.3, 51.4], [9.8, 22.7, 90.2, 55.7]],
];
/** Wo auf dieser Karte das Bild sitzt, als [links, oben, rechts, unten] in Prozent */
export function windowOf(info) {
  const id = info?.set?.id ?? String(info?.id ?? "sv").split("-")[0], [, pokemon, trainer] = WINDOWS.find(([r]) => r.test(id || "sv"));
  return /^(trainer|energ)/i.test(info?.category ?? "") ? trainer : pokemon;
}

/** Bereich des Glanzes: "" kein Glanz, "bild", "rahmen" (alles außer dem Bild) oder "ganz". */
export function shineOf(info, variant) {
  const type = variant?.type ?? "normal", foil = String(variant?.foil ?? "").toLowerCase();
  if (shinesInPicture(info, variant)) return { area: "bild", pattern: "" };
  if (type === "normal" || type === "firstedition" || type === "wpromo") return { area: "", pattern: "" };
  // Galerien (TG, GG) und Vollbild-Trainer: Das Bild füllt die ganze Karte, und sie glänzt überall.
  const gallery = /^swsh[\d.]+(tg|gg)$/.test(info?.set?.id ?? "") || /^(TG|GG)\d/.test(info?.localId ?? "") || /vollkunst|full art/i.test(info?.rarity ?? "");
  const whole = gallery || info?.category === "Energie" || info?.category === "Energy" || /illustration|ultra|hyper|doppel|double|geheim|secret|versteckt|promo|holografisch selten v/i.test(info?.rarity ?? "") || /^(ex|gx|v|vmax|vstar)$/i.test(info?.suffix ?? "");
  const pattern = /meister|master/.test(foil) ? "meisterball" : /pok[eé]/.test(foil) ? "pokeball" : /kosmos|cosmos/.test(foil) ? "kosmos" : /gold/.test(foil) ? "gold" : /rainbow|regenbogen/.test(foil) ? "regenbogen" : "";
  return { area: type === "reverse" && info?.category !== "Energie" ? "rahmen" : whole || /^metall?$/.test(type) ? "ganz" : "bild", pattern };
}
