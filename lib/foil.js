import { foilName, shinesInPicture } from "./variant-signs.js";

// Stellt nach, wo und wie eine Ausführung glänzt. Echte Fotos je Ausführung liefert die Datenbank nicht.

// Nachdrucke der 30er-Serie, deren Bild die ganze Karte füllt. Die Datenbank nennt bei ihnen keine Seltenheit.
const FULL = /^30th-c-(009|019|020|021|026|027|030)$/;
/** Füllt das Bild die ganze Karte? Nur, wo Set und Seltenheit das sicher sagen; sonst false. */
export function fullArt(info) {
  const set = info?.set?.id ?? "", rarity = info?.rarity ?? "", over = parseInt(String(info?.localId ?? "").replace(/^\D+/, ""), 10) > (info?.set?.cardCount?.official || Infinity);
  if (FULL.test(info?.id ?? "") || /^swsh[\d.]+(tg|gg)$/.test(set) || /^(TG|GG)\d/.test(info?.localId ?? "") || /vollkunst|full art|illustration|character (super )?rare/i.test(rarity)) return true;
  // Bei älteren Sets heißen auch gewöhnliche ex, EX und GX „Ultra Selten“.
  return /^swsh/.test(set) && /^ultra (selten|rare)$/i.test(rarity) || over && /^(swsh|sv|me|S|SV|M)\d/.test(set) && /ultra|hyper|versteckt|geheim|secret/i.test(rarity);
}

/** Bereich des Glanzes: "" kein Glanz, "bild", "rahmen" (alles außer dem Bild) oder "ganz". */
export function shineOf(info, variant) {
  const type = variant?.type ?? "normal", foil = String(variant?.foil ?? "").toLowerCase();
  if (shinesInPicture(info, variant)) return { area: "bild", pattern: "" };
  if (type === "normal" || type === "firstedition" || type === "wpromo") return { area: "", pattern: "" };
  const whole = fullArt(info) || info?.category === "Energie" || info?.category === "Energy" || /illustration|ultra|hyper|doppel|double|geheim|secret|versteckt|promo|holografisch selten v/i.test(info?.rarity ?? "") || /^(ex|gx|v|vmax|vstar)$/i.test(info?.suffix ?? "");
  const pattern = /meister|master/.test(foil) ? "meisterball" : /pok[eé]/.test(foil) ? "pokeball" : /kosmos|cosmos/.test(foil) ? "kosmos" : /gold/.test(foil) ? "gold" : /rainbow|regenbogen/.test(foil) ? "regenbogen" : "";
  return { area: type === "reverse" && info?.category !== "Energie" ? "rahmen" : whole || /^metall?$/.test(type) ? "ganz" : "bild", pattern };
}

/** Etikett am Etui: kurzer Text und Farbe ("holo", "reverse", "gold", "normal"). Ohne Ausführung `null`. */
export function labelOf(info, variant) {
  if (!variant) return null;
  const type = variant.type ?? "", { area, pattern } = shineOf(info, variant), tone = type === "reverse" && !shinesInPicture(info, variant) ? "reverse" : "holo";
  if (/^metall?$/.test(type)) return { text: "Metall", tone: "gold" };
  if (!area) return { text: "Normal", tone: "normal" };
  if (pattern === "gold") return { text: "Gold", tone: "gold" };
  if (variant.foil && pattern !== "regenbogen") { const name = foilName(variant.foil).replace(/^Muster |[- ]Muster$/g, ""); if (name.length <= 12) return { text: name, tone }; }
  return tone === "reverse" ? { text: "Reverse Holo", tone } : fullArt(info) ? { text: "Vollbild", tone: "gold" } : { text: "Holo", tone };
}
