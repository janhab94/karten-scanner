// Stellt nach, wo und wie eine Ausführung glänzt. Echte Fotos je Ausführung liefert die Datenbank nicht.

/** Bereich des Glanzes: "" kein Glanz, "bild", "rahmen" (alles außer dem Bild) oder "ganz". */
export function shineOf(info, variant) {
  const type = variant?.type ?? "normal", foil = String(variant?.foil ?? "").toLowerCase();
  if (type === "normal" || type === "firstedition" || type === "wpromo") return { area: "", pattern: "" };
  const whole = info?.category === "Energie" || info?.category === "Energy" || /illustration|ultra|hyper|doppel|double|geheim|secret|versteckt|promo|holografisch selten v/i.test(info?.rarity ?? "") || /^(ex|gx|v|vmax|vstar)$/i.test(info?.suffix ?? "");
  const pattern = /meister|master/.test(foil) ? "meisterball" : /pok/.test(foil) ? "pokeball" : /kosmos|cosmos/.test(foil) ? "kosmos" : /gold/.test(foil) ? "gold" : /rainbow|regenbogen/.test(foil) ? "regenbogen" : "";
  return { area: type === "reverse" && info?.category !== "Energie" ? "rahmen" : whole || type === "metall" ? "ganz" : "bild", pattern };
}

export function describeShine({ area, pattern }, foil) {
  if (!area) return "Kein Glanz. Die ganze Karte ist gleichmäßig matt oder lackiert.";
  const where = { bild: "Nur das Bild glänzt, der Rest der Karte nicht.", rahmen: "Alles rund um das Bild glänzt, das Bild selbst nicht.", ganz: "Die ganze Vorderseite glänzt." }[area];
  const how = { pokeball: "Im Glanz sind viele kleine Pokébälle zu sehen.", meisterball: "Im Glanz sind viele kleine Meisterbälle mit einem M zu sehen.", kosmos: "Im Glanz sind runde Punkte und Wirbel wie in einem Sternennebel zu sehen.", gold: "Der Glanz ist goldfarben.", regenbogen: "Der Glanz schimmert in Regenbogenfarben." }[pattern] ?? (foil ? `Besonderes Muster: ${foil}.` : "");
  return `${where} ${how}`.trim();
}
