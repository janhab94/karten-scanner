// Feste Regeln, welche Ausführungen es in einem Set gibt. Sie berichtigen Lücken der Kartendatenbank.
// Geprüft an 21.176 Karten gegen die Ausführungen des US-Markts und die Produktliste von Cardmarket (Januar 2027).
const has = text => { const s = new Set(text.split(" ")); return x => s.has(x); };
/** Vor 2002 und bei „30 Jahre“ gab es keine Reverse Holos. */
const noReverse = has("base1 base2 base3 base4 base5 gym1 gym2 neo1 neo2 neo3 neo4 30th 30th-c");
/** Jede Karte gab es einmal mit und einmal ohne Stempel „Edition 1“, in derselben Art. */
const twoEditions = has("base2 base3 base5 gym1 gym2 neo1 neo2 neo3 neo4");
/** Nur glänzend, genau eine Ausführung */
const onlyHolo = has("swsh9tg swsh10tg swsh11tg swsh12tg swsh12.5gg swsh4.5sv cel25"), onlyHoloCards = has("swsh4-185");
const addReverse = has("dp1-123 dp1-124 dp1-125 dp1-126 dp1-127 dp1-128 dp1-129 dp1-130 hgss1-115 hgss1-116 hgss1-117 hgss1-118 hgss1-119 hgss1-120 hgss1-121 hgss1-122 hgss2-81 hgss3-76 swsh4-153 bw4-90");
const mcdonalds2022 = has("1 6 8 9 10 11 12 13 14");
/** Sets, aus denen Karten nachweislich auch als Holo in Kollektionen und Boxen lagen */
export const boxHolo = has("bw2 dp1 dp2 dp3 dp4 dp5 dp6 dp7 dpp ex1 ex10 ex14 ex16 ex2 ex3 ex7 ex8 hgss1 hgss2 hgss3 hgss4 me01 me02 me02.5 me03 me04 np pl1 pl2 pl3 pop7 pop8 sm3 sm12 sv01 sv02 sv03 sv03.5 sv04 sv04.5 sv05 sv06 sv06.5 sv07 sv08 sv09 sv10 sv10.5b sv10.5w swsh10 swsh10.5 swsh3 swsh4 swsh4.5 swsh5 swsh6 swsh8 swshp xy12");

const kind = v => String(v.type ?? "").toLowerCase(), plain = v => !v.foil && /^standard$/i.test(v.size ?? "standard"), first = v => v.stamp?.length === 1 && /^(1st[- ]edition|1\. ?auflage)$/i.test(v.stamp[0]);
/** @param id Karten-ID @param list Ausführungen der Datenbank @returns berichtigte Liste. Vorhandene Kennungen bleiben, damit gespeicherte Karten zugeordnet sind. */
export function corrected(id, list) {
  const at = String(id ?? "").lastIndexOf("-"), set = String(id ?? "").slice(0, at), local = String(id ?? "").slice(at + 1); if (at < 0 || !list.length) return list;
  if (noReverse(set)) list = list.map(v => kind(v) === "reverse" ? { ...v, type: "normal" } : v);
  if (twoEditions(set)) {
    const stamped = list.find(v => plain(v) && first(v)), open = list.find(v => plain(v) && !v.stamp?.length && !v.subtype) ?? list.find(v => plain(v) && !v.stamp?.length);
    if (stamped && !open) list = [{ type: stamped.type, size: "standard", variantId: "unbegrenzt", pricing: stamped.pricing }, ...list];
    else if (open && !stamped) list = [...list, { type: open.type, size: "standard", stamp: ["1st-edition"], variantId: "erste-auflage", pricing: open.pricing }];
    else if (open && kind(open) !== kind(stamped)) list = list.map(v => v === open ? { ...v, type: stamped.type } : v);
  }
  if (onlyHolo(set) || onlyHoloCards(id)) { const holo = list.find(v => plain(v) && kind(v) === "holo") ?? list.find(plain); if (holo) list = list.filter(v => v === holo || !plain(v) || v.stamp?.length && v !== holo).map(v => v === holo ? { ...v, type: "holo" } : v); }
  if (set === "2022swsh" && list.length === 1) list = [{ ...list[0], type: mcdonalds2022(local) ? "normal" : "holo" }];
  if (addReverse(id) && !list.some(v => kind(v) === "reverse")) list = [...list, { type: "reverse", size: "standard", variantId: "reverse-ergaenzt", pricing: list[0].pricing }];
  return list;
}
