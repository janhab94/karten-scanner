// Bilder asiatischer Karten, die die Kartendatenbank nicht nennt. Jede Adresse ist abgefragt, Platzhalter sind ausgeschlossen.
const ALIAS = { "M-P": "mp", "S-P": "swshp", "SV-P": "svp", PMCG1: "base1", PMCG2: "base2", PMCG3: "base3", PMCG4: "base4", PMCG5: "gym1", PMCG6: "gym2" };
const SETS = /^(M-P|S-P|SV-P|M\da?|M1[LS]|MBG|MC|MF|S\d+[a-zA-Z]?|SM\d+[a-zA-Z]?|SV\d+[a-zA-Z]?|SVLN|SVLS|WCS23|CP[12]|E[1-5]|ADV1|PCG\d|PMCG[1-6]|VS1|web1|ja-neo[1-4])$/;
/** Hier gibt es kein Bild oder ein falsches. */
const WITHOUT = { "M-P": "155 164", "S-P": "134 197 198 199 200 202 203 204 205 206 207 222", "SV-P": "56 056", S4a: "312 313", SM2L: "056 057 058 059 060 061 062", "ja-neo2": "049 057" };
const split = id => { const at = id.lastIndexOf("-"); return [id.slice(0, at), id.slice(at + 1)]; };
/** Kennung in der zweiten Bildquelle oder null */
export function japanese(id) {
  const [set, local] = split(id); if (!SETS.test(set) || WITHOUT[set]?.split(" ").includes(local) || !/^\d+$/.test(local) && !/^M6a-[RGB]$/.test(id)) return null;
  if (id === "ja-neo4-229") return "neo4_ja-24"; // im Katalog falsch nummeriert
  const code = ALIAS[set] ?? (/^E\d$/.test(set) ? `ecard${set[1]}` : /^S\d/.test(set) ? `swsh${set.slice(1).toLowerCase()}` : set.replace("ja-", "").toLowerCase());
  return `${code}_ja-${local.replace(/^0+(?=\d)/, "")}`;
}
/** Japanische Bilder der ersten Quelle, die in den Kartendaten fehlen */
const UNNAMED = {"SH": "021 022 023 024 025 026 027 028 029 030 031 032 033 034 035 036 037 038 039 040 041 042 043 044 045 046 047 048 049 050 051 052 053 DAR FIG FIR GRA LIG WAT", "SK": "021 022 023 024 025 026 027 028 029 030", "SLD": "DAR", "SLL": "021 FIG", "SN": "021 022 023 024 LIG", "SPD": "PSY", "SPZ": "LIG", "SVAL": "021 LIG", "SVAM": "021 022 023 FIG", "SVAW": "021 022 023 PSY", "SVB": "021 022 023 024 025 026 027 028", "SVC": "021 LIG", "SVEL": "FIR", "SVEM": "PSY", "SVF": "021 022 023 024 025 026 027 028 029 030 031 032 033 034 035 036 037 038 MET"};
export function unnamed(id) { const [set, local] = split(id); return Object.hasOwn(UNNAMED, set) && UNNAMED[set].split(" ").includes(local) ? `https://assets.tcgdex.net/ja/${set.startsWith("SV") ? "SV" : "S"}/${set}/${local}` : null; }
/** Die Kartendaten nennen bei japanischen Karten teils das chinesische Bild. Das japanische liegt daneben, außer bei vier Karten, die dort andere sind. */
export const inJapanese = (id, url) => /^(SVHK|SVHM)-02[12]$/.test(id) ? url : url.replace(/net\/zh-(tw|cn)\//, "net/ja/");
