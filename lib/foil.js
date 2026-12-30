import { logoReverse } from "./variant-signs.js";

// Stellt nach, wo und wie eine Ausführung glänzt. Echte Fotos je Ausführung liefert die Datenbank nicht.

/** Bereich des Glanzes: "" kein Glanz, "bild", "rahmen" (alles außer dem Bild) oder "ganz". */
export function shineOf(info, variant) {
  const type = variant?.type ?? "normal", foil = String(variant?.foil ?? "").toLowerCase();
  if (logoReverse(info, variant)) return { area: "rahmen", pattern: "" };
  if (type === "normal" || type === "firstedition" || type === "wpromo") return { area: "", pattern: "" };
  const whole = info?.category === "Energie" || info?.category === "Energy" || /illustration|ultra|hyper|doppel|double|geheim|secret|versteckt|promo|holografisch selten v/i.test(info?.rarity ?? "") || /^(ex|gx|v|vmax|vstar)$/i.test(info?.suffix ?? "");
  const pattern = /meister|master/.test(foil) ? "meisterball" : /pok[eé]/.test(foil) ? "pokeball" : /kosmos|cosmos/.test(foil) ? "kosmos" : /gold/.test(foil) ? "gold" : /rainbow|regenbogen/.test(foil) ? "regenbogen" : "";
  return { area: type === "reverse" && info?.category !== "Energie" ? "rahmen" : whole || /^metall?$/.test(type) ? "ganz" : "bild", pattern };
}
