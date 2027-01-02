// Kartendaten und Preise von TCGdex (enthält die täglichen Cardmarket-Werte), gespeichert auf dem Gerät.
import { inJapanese, japanese, unnamed } from "./asia-pictures.js";
import { addDay } from "./collection.js";

const API = "https://api.tcgdex.net/v2", STALE = 12 * 3600e3, MISSING = 7 * 24 * 3600e3;

const database = new Promise((resolve, reject) => {
  const r = indexedDB.open("kartendaten", 1);
  r.onupgradeneeded = () => { for (const s of ["cards", "sets"]) r.result.createObjectStore(s); };
  r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error);
});
database.catch(() => {});
const wait = r => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
const put = async (store, key, value) => { try { await wait((await database).transaction(store, "readwrite").objectStore(store).put(value, key)); } catch { /* voller oder gesperrter Speicher: gilt dann nur bis zum Schließen */ } };

/** Deutscher Name eines Pokémon auf einer asiatischen Karte, über seine Pokédex-Nummer. Trainer und Energien haben keine. */
export async function germanName(info, load = fetch, japanese = null) {
  try {
    if (!info.dexId?.length && info.category === "Pokemon" && japanese) { // Karte ohne Pokédex-Nummer: eine andere mit demselben Namen fragen
      const list = await load(`${API}/ja/cards?name=eq:${encodeURIComponent(japanese)}`, { signal: AbortSignal.timeout(15000) }), other = list.ok && (await list.json())[0];
      const r = other && await load(`${API}/ja/cards/${encodeURIComponent(other.id)}`, { signal: AbortSignal.timeout(15000) });
      if (r?.ok) info = { ...info, name: japanese, dexId: (await r.json()).dexId };
    }
    if (info.dexId?.length !== 1) return null;
    const r = await load(`${API}/de/cards?dexId=eq:${+info.dexId[0]}`, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) return null;
    const names = (await r.json()).map(c => c.name).filter(Boolean), base = names.sort((a, b) => a.length - b.length)[0], form = info.name?.match(/(ex|EX|GX|VMAX|VSTAR|V)$/)?.[1];
    return base ? base + (!form || base.endsWith(form) ? "" : (/^V/.test(form) ? " " : "-") + form) : null;
  } catch { return null; }
}

/** Energien ohne Nummer gibt es dort nicht. Ein Set von 2023 zeigt dasselbe Motiv wie die Ausgabe von 2022; für Fee fehlt es. */
const PLAIN = ["pflanze", "feuer", "wasser", "elektro", "psycho", "kampf", "finsternis", "metall"];
/** Promokarten mit deutschem Bild, das die Kartendaten nicht nennen: Set → [Serie, Nummern von bis]. Jede Adresse ist abgefragt. */
const PROMO = {
  basep: ["base", [[1, 6], [9], [14], [21, 26], [29, 33], [35, 39]]], mep: ["me", [[1, 5], [6, 27], [29, 67], [69, 70]]],
  svp: ["sv", [[130], [135], [142], [156], [174], [178, 184], [187, 189], [193, 195], [197, 198], [206, 207]]],
  swshp: ["swsh", [[54], [85], [107], [152, 153], [163], [178], [185, 250], [252, 281], [285, 286], [291], [294, 298]]],
};
/** Trainer-Kits mit deutschem Bild, hinter dem Strich die einzigen Nummern */
const KITS = /^tk-(bw-[ez]|xy-(b|latia|latio|n|p|su|sy|w))-([1-9]|[12]\d|30)$|^tk-sm-l-(1|4|5|1[1-68]|19|2[1-357]|29|30)$|^tk-sm-r-(2|4|6|11|1[3-9]|2[0-356]|29|30)$/;
function germanPromo(id) { if (KITS.test(id)) { const at = id.lastIndexOf("-"); return `https://assets.tcgdex.net/de/tk/${id.slice(0, at)}/${id.slice(at + 1)}`; } const [, set, local] = id.match(/^(basep|mep|svp|swshp)-(.+)$/) ?? [], n = parseInt(local?.replace(/^SWSH/, ""), 10); return set && PROMO[set][1].some(([from, to = from]) => n >= from && n <= to) ? `https://assets.tcgdex.net/de/${PROMO[set][0]}/${set}/${local}` : null; }
/** Die 25 Nachdrucke von 2021 mit dem Jubiläums-Pikachu, in der Reihenfolge CC001 bis CC025: So heißen sie in der zweiten Bildquelle. Jedes Bild ist angesehen. */
const CLASSICS = "2_A 4_A 15_A1 73_A 8_A 15_A2 15_A3 24_A 20_A 66_A 9_A 86_A 88_A 93_A 17_A 15_A4 109_A 145_A 107_A 113_A 114_A 54_A 97_A 76_A 60_A".split(" ");
/** Ebenso die 30 Nachdrucke von 2026, in der Reihenfolge 001 bis 030. Jede Adresse ist abgefragt. */
const THIRTY = "4 5 11 11g 18 19 25 33 41 43 47 50 57 58 69 85 89 94 99 100 101 106p 106m 106 108 114 123 138 149 203".split(" ");
/** Sets, zu denen die Kartendatenbank keine Bilder nennt, in der zweiten Bildquelle: Set → [Kürzel dort, führende Nullen weglassen?, nur diese Nummern]. Jede Adresse ist abgefragt, Name und Nummer sind verglichen. */
const SECOND = {
  "2011bw": ["mcd11", false],
  "2012bw": ["mcd12", false],
  "2014xy": ["mcd14", false],
  "2015xy": ["mcd15", false],
  "2016xy": ["mcd16", false],
  "2017sm": ["mcd17", false],
  "2018sm": ["mcd18", false],
  "2019sm": ["mcd19", false],
  "2021swsh": ["mcd21", false],
  "2022swsh": ["mcd22", false],
  "bog": ["bp", false],
  "cel25": ["cel25", false, "25"],
  "ecard2": ["ecard2", true, "H01 H02 H03 H04 H05 H06 H07 H08 H09 H10 H11 H12 H13 H14 H15 H16 H17 H18 H19 H20 H21 H22 H23 H24 H25 H26 H27 H28 H29 H30 H31 H32"],
  "ecard3": ["ecard3", true, "H01 H02 H03 H04 H05 H06 H07 H08 H09 H10 H11 H12 H13 H14 H15 H16 H17 H18 H19 H20 H21 H22 H23 H24 H25 H26 H27 H28 H29 H30 H31 H32"],
  "exu": ["ex10", false, "! A B C D E F G H I J K L M N O P Q R S T U V W X Y Z"],
  "hgssp": ["hsp", false, "HGSS17 HGSS19 HGSS20 HGSS21 HGSS22 HGSS23 HGSS24 HGSS25"],
  "pl2": ["pl2", false, "84"],
  "pop6": ["pop6", false, "13 17"],
  "sm10": ["sm10", false, "195a"],
  "sm7.5": ["sm75", false],
  "smp": ["smp", false, "SM125 SM135 SM136 SM144 SM146 SM147 SM155 SM156 SM167 SM168 SM169 SM170 SM179 SM180 SM181 SM182 SM183 SM184 SM185 SM186 SM188 SM189 SM190 SM191 SM192 SM193 SM194 SM195 SM196 SM197 SM198 SM199 SM200 SM218 SM219 SM220 SM221 SM222 SM223 SM224 SM225 SM226 SM227 SM228 SM229 SM230 SM231 SM232 SM233 SM234 SM235 SM236 SM237 SM238 SM239 SM240 SM241 SM242 SM243 SM244 SM245 SM246 SM247 SM248 SM89 SM90 SM93"],
  "svp": ["svp", true, "085 102 175 176 190 191 192 196 199 200 201 202 203 204 205 208 209 210 211 212 213 214 215 216 217 218 219 220 221 222 223 224 225"],
  "swsh10tg": ["swsh10tg", false],
  "swsh11tg": ["swsh11tg", false],
  "swsh12.5gg": ["swsh12pt5gg", false],
  "swsh12tg": ["swsh12tg", false],
  "swsh4.5sv": ["swsh45sv", false],
  "swsh9tg": ["swsh9tg", false],
  "swshp": ["swshp", false, "SWSH074 SWSH075 SWSH177 SWSH251 SWSH282 SWSH283 SWSH284 SWSH287 SWSH288 SWSH289 SWSH290 SWSH292 SWSH293 SWSH302 SWSH303 SWSH304 SWSH305 SWSH306 SWSH307 SWSH299 SWSH300 SWSH301"],
  "tk-ex-latia": ["tk1a", false],
  "tk-ex-latio": ["tk1b", false],
  "tk-ex-m": ["tk2b", false],
  "tk-ex-p": ["tk2a", false],
  "xyp": ["xyp", false, "XY39 XY46 XY68"],
  "tk-bw-e": ["tk5b", true],
  "tk-bw-z": ["tk5a", true],
  "tk-dp-l": ["tk3b", true],
  "tk-dp-m": ["tk3a", true],
  "tk-hs-g": ["tk4b", true],
  "tk-hs-r": ["tk4a", true],
  "tk-sm-l": ["tk10a", true, "1 4 5 11 12 13 14 15 16 18 19 21 22 23 25 27 29 30"],
  "tk-sm-r": ["tk10b", true],
  "tk-xy-n": ["tk6b", true],
  "tk-xy-sy": ["tk6a", true],
  "tk-xy-b": ["tk7b", true],
  "tk-xy-w": ["tk7a", true],
  "tk-xy-latia": ["tk8b", true],
  "tk-xy-latio": ["tk8a", true],
  "tk-xy-p": ["tk9b", true],
  "tk-xy-su": ["tk9a", true],
  "2023sv": ["mcd23", true],
  "2024sv": ["mcd24", true],
  "mep": ["mep", true, "005 006 018 019 028 068 071 072 073 074 075 076 077 078 079 080 081 082 083 084 085 086 087 088 089 090 091 092 093 094 095 096 097 098 099 100 101 102 103 104 105 106 107 108 109 110 111 112 113 114 115 116 117 120"],
  "miscp": ["miscp", true, "001"],
  "clv": ["clv", true, "001 002 003 004 005 006 007 008 009 010 011 012 013 014 015 016 017 018 019 020 021 022 023 024 025 026 027 028 029 030 031 032 033 034"],
  "clc": ["clc", true, "001 002 003 004 005 006 007 008 009 010 011 012 013 014 015 016 017 018 019 020 021 022 023 024 025 026 027 028 029 030 031 032 033 034"],
  "clb": ["clb", true, "001 002 003 004 005 006 007 008 009 010 011 012 013 014 015 016 017 018 019 020 021 022 023 024 025 026 027 028 029 030 031 032 033 034"],
};
const SINGLE = {"bwp-BW04": "bwp-BW004", "bwp-BW05": "bwp-BW005", "bwp-BW96": "bwp-BW96", "xya-24a": "xy4-24a", "xya-28a": "g1-28a", "xya-54a": "xy10-54a", "xya-55a": "xy3-55a", "xya-92a": "xy6-92a", "xya-107a": "xy9-107a", "exu-%3F": "ex10-?", "pl3-AR1": "pl4-AR1", "pl3-AR2": "pl4-AR2", "pl3-AR3": "pl4-AR3", "pl3-AR4": "pl4-AR4", "pl3-AR5": "pl4-AR5", "pl3-AR6": "pl4-AR6", "pl3-AR7": "pl4-AR7", "pl3-AR8": "pl4-AR8", "pl3-AR9": "pl4-AR9", "ex7-88": "ex7-88"};
function second(id) {
  if (japanese(id)) return japanese(id);
  const at = id.lastIndexOf("-"), set = id.slice(0, at), local = id.slice(at + 1), [code, short, only] = Object.hasOwn(SECOND, set) ? SECOND[set] : []; if (Object.hasOwn(SINGLE, id)) return SINGLE[id];
  return code && (!only || only.split(" ").includes(local)) ? `${code}-${short ? local.replace(/^([A-Z]*)0+(?=\d)/, "$1") : local}` : null;
}
/** Alle übrigen Sets in der zweiten Quelle, falls die erste ausfällt. Name und Nummer jeder Karte sind mit deren Kartenliste abgeglichen; zu einer unbekannten Adresse liefert sie die Kartenrückseite. */
const SPARE = new Set("base1 base2 base3 base4 base5 basep bw1 bw10 bw11 bw2 bw3 bw4 bw5 bw6 bw7 bw8 bw9 bwp col1 dc1 det1 dp1 dp2 dp3 dp4 dp5 dp6 dp7 dpp dv1 ecard1 ex1 ex10 ex11 ex12 ex13 ex14 ex15 ex16 ex2 ex3 ex4 ex5 ex6 ex7 ex8 ex9 g1 gym1 gym2 hgss1 hgss2 hgss3 hgss4 me01 me02 me02.5 me03 me04 me05 me06 neo1 neo2 neo3 neo4 np pl1 pl3 pl4 pop1 pop2 pop3 pop4 pop5 pop7 pop8 pop9 ru1 si1 sm1 sm11 sm115 sm12 sm2 sm3 sm4 sm5 sm6 sm7 sm8 sm9 sma sv01 sv02 sv03 sv03.5 sv04 sv04.5 sv05 sv06 sv06.5 sv07 sv08 sv08.5 sv09 sv10 swsh1 swsh10 swsh11 swsh12 swsh12.5 swsh2 swsh3 swsh4 swsh5 swsh6 swsh7 swsh8 swsh9 xy0 xy1 xy10 xy11 xy12 xy2 xy3 xy4 xy5 xy6 xy7 xy8 xy9".split(" ")), RENAMED = { lc: "base6", "sm3.5": "sm35", "sv10.5b": "zsv10pt5", "sv10.5w": "rsv10pt5", "swsh10.5": "pgo", "swsh3.5": "swsh35", "swsh4.5": "swsh45", "30th": "me55" };
const spareCode = set => RENAMED[set] ?? (SPARE.has(set) ? set.replace(/^(sv|me)0(?=\d)/, "$1").replace(".5", "pt5") : null);
/** Dieselbe Karte in der zweiten Bildquelle oder null. Nur auf Englisch, deshalb erst nach den Bildern der ersten. */
export function spare(id, large = false) {
  const at = id.lastIndexOf("-"), set = id.slice(0, at), local = id.slice(at + 1), code = spareCode(set), known = second(id) ?? (code && !/^(sv10\.5b-0[68]0|pl3-AR\d)$/.test(id) ? `${code}-${/^(bwp|dpp)$/.test(set) ? local : local.replace(/^([A-Z]*)0+(?=\d)/, "$1")}` : null);
  return known && `https://images.scrydex.com/pokemon/${encodeURIComponent(known)}/${large ? "large" : "small"}`;
}
/** Logo eines Sets oder null, wenn es keines gibt (alle abgefragt). */
export function setLogo(set) {
  if (/^(ADV1|E\d|PCG\d|PMCG[2-6]|SV\ds|ja-neo[124])$/.test(set)) return null;
  const code = { "30th": "me55", "30th-c": "me55c", cel25cc: "cel25c", sve: "sve", mee: "mee" }[set] ?? (Object.hasOwn(SECOND, set) ? SECOND[set][0] : spareCode(set)) ?? japanese(`${set}-1`)?.replace(/-1$/, "");
  return code ? `https://images.scrydex.com/pokemon/${code}-logo/logo` : null;
}
/** Liefert die Datenbank zu einer Ausführung heute keinen Preis, gilt der letzte weiter. Sein Datum steht dabei. */
export function rememberPrices(info, old) {
  const has = m => m && [m.trend, m["trend-holo"], m.avg30].some(x => x > 0);
  if (!has(info.pricing?.cardmarket) && has(old.pricing?.cardmarket)) info.pricing = { ...info.pricing, cardmarket: old.pricing.cardmarket };
  for (const v of info.variants_detailed ?? []) { const before = old.variants_detailed?.find(o => o.variantId === v.variantId)?.pricing?.cardmarket; if (!has(v.pricing?.cardmarket) && has(before)) v.pricing = { ...v.pricing, cardmarket: before }; }
}
/** Adresse des Katalogbilds oder null. Zu den Basis-Energien ab 2023 hat die Kartendatenbank keines, eine zweite Quelle zeigt sie auf Englisch. */
export function catalogPicture(id, info, large = false) {
  const plain = id.startsWith("energie-") ? PLAIN.indexOf(id.slice(8)) : -1, size = large ? "high" : "low";
  if (plain >= 0) return `https://assets.tcgdex.net/de/swsh/swsh12.5/${152 + plain}/${size}.webp`;
  if (info?.image) return `${info.image}/${size}.webp`;
  if (unnamed(id)) return `${unnamed(id)}/${size}.webp`;
  if (info && germanPromo(id)) return `${germanPromo(id)}/${KITS.test(id) ? "low" : size}.webp`; // die großen Bilder der Trainer-Kits liefert der Server nicht
  if (second(id)) return `https://images.scrydex.com/pokemon/${encodeURIComponent(second(id))}/${large ? "large" : "small"}`;
  const thirty = THIRTY[id.match(/^30th-c-(\d{3})$/)?.[1] - 1]; if (thirty) return `https://images.scrydex.com/pokemon/me55c-${thirty}/${large ? "large" : "small"}`;
  const classic = CLASSICS[id.match(/^cel25cc-CC(\d{3})$/)?.[1] - 1]; if (classic) return `https://images.scrydex.com/pokemon/cel25c-${classic}/${large ? "large" : "small"}`;
  const energy = id.match(/^(sve|mee)-0*([0-9]+)$/);
  return energy ? `https://images.scrydex.com/pokemon/${energy[1]}-${energy[2]}/${large ? "large" : "small"}` : null;
}

/** Diese alten Sets haben deutsche Bilder, obwohl die Kartendaten keine nennen (alle 209 nachgesehen). */
const germanPicture = /\/(de|en)\/base\/base[235]\//;
export const isGerman = url => germanPicture.test(url) && url.includes("/de/");
/** Adressen, die der Reihe nach versucht werden: Bild in der Sprache der Karte, das aus den Kartendaten, das englische. Manche Adresse in den Kartendaten führt ins Leere. */
export function pictureSources(id, info, large = false, language = null) {
  const first = catalogPicture(id, info, large) ?? (info ? spare(id, large) : null); if (!first) return [];
  const other = spare(id, large), all = own(id, info, large, language, /^(zh|ko|th|id)/.test(language ?? "") ? first : inJapanese(id, first));
  return [...new Set([...all, first, ...other ? [other] : []])]; // fällt eine Adresse aus, gilt die nächste
}
function own(id, info, large, language, url) {
  const promo = language === "de" && germanPromo(id); if (promo) return [...new Set([`${promo}/${large && !KITS.test(id) ? "high" : "low"}.webp`, url])];
  if (!info?.image || !/^https:\/\/assets\.tcgdex\.net\/(de|en)\//.test(url)) return [url];
  const as = l => url.replace(/net\/(de|en)\//, `net/${l}/`);
  return [...new Set([language === "en" ? as("en") : language === "de" && germanPicture.test(url) ? as("de") : url, url, as("en")])];
}

/** „Trading Card Game Classic“ fehlt in der Kartendatenbank. Was auf den Karten steht, kennt der Katalog, die Preise stehen in extra-prints.js. Alle Karten glänzen. */
function classic(card) {
  if (card?.set.serie !== "classic") return null;
  return { id: card.id, localId: card.local, name: card.name, category: card.energy ? "Energie" : undefined, set: { id: card.set.id, name: card.set.name, cardCount: { official: card.set.official, total: card.set.official } }, variants_detailed: [{ type: "holo", size: "standard", variantId: "classic" }] };
}

export class Cards {
  /** card-ID → { info, fetched, history } */
  known = new Map(); sets = new Map(); loading = new Map();
  constructor(byID) { this.byID = byID; }

  async restore() {
    try {
      const db = await database;
      for (const [store, map] of [["cards", this.known], ["sets", this.sets]]) {
        const s = db.transaction(store).objectStore(store), [keys, values] = await Promise.all([wait(s.getAllKeys()), wait(s.getAll())]);
        keys.forEach((k, i) => map.set(k, values[i]));
        if (map === this.known) keys.forEach(k => this.#translate(k));
      }
    } catch { /* ohne Speicher wird neu geladen */ }
  }
  info(id) { return this.known.get(id)?.info ?? null; }
  /** Gespeicherte Tagespreise dieser Karten, nach Monaten getrennt: Monat → Karte → Ausführung → { Tag: Preis } */
  prices(ids) {
    const months = {};
    for (const id of [...new Set(ids)].sort()) for (const [day, values] of Object.entries(this.known.get(id)?.history ?? {}).sort()) for (const [v, price] of Object.entries(values).sort()) (((months[day.slice(0, 7)] ??= {})[id] ??= {})[v] ??= {})[day.slice(8)] = price;
    return months;
  }
  /** Nimmt gesicherte Tagespreise auf, ergänzt nur Fehlendes. Alles andere als Preise bekannter Karten wird übergangen. */
  async addPrices(months) {
    const changed = new Set();
    for (const [month, cards] of Object.entries(months ?? {})) if (/^\d{4}-\d\d$/.test(month)) for (const [id, list] of Object.entries(cards ?? {})) if (this.byID.has(id)) for (const [v, days] of Object.entries(list ?? {})) for (const [day, price] of Object.entries(days ?? {})) {
      if (!/^\d\d$/.test(day) || !(price > 0)) continue;
      const k = this.known.get(id) ?? { info: null, fetched: 0, history: {} }, date = `${month}-${day}`; if (k.history?.[date]?.[v] != null) continue;
      k.history = { ...k.history, [date]: { [v]: +price, ...k.history?.[date] } }; this.known.set(id, k); changed.add(id);
    }
    for (const id of changed) await put("cards", id, this.known.get(id));
    return changed.size;
  }
  /** Preise gelten einen Kalendertag, höchstens aber 12 Stunden. Am neuen Tag wird nach einer Stunde Abstand wieder geladen. */
  isStale(id, now = Date.now()) {
    const k = this.known.get(id); if (id.startsWith("energie-")) return false; if (!k) return true;
    const age = now - k.fetched; return k.info ? age > STALE || age > 3600e3 && new Date(now).toDateString() !== new Date(k.fetched).toDateString() : age > MISSING;
  }

  /** Sprache, in der die Datenbank die Karte kennt: Deutsch zuerst, sonst die erste vorhandene. */
  languages(id) { const n = Object.keys(this.byID.get(id)?.names ?? {}); return [...new Set(["de", "en", "ja", ...n].filter(l => n.includes(l)))].slice(0, 3); }

  /** store: auch auf dem Gerät ablegen. Die Suche lässt es weg, sonst sammeln sich Tausende Karten an, die niemand besitzt. */
  load(id, store = true) {
    if (this.loading.has(id)) return this.loading.get(id);
    const job = this.#load(id, store).finally(() => this.loading.delete(id));
    this.loading.set(id, job);
    return job;
  }
  async #load(id, store) {
    let info = classic(this.byID.get(id));
    if (!info) for (const l of this.languages(id)) {
      const r = await fetch(`${API}/${l}/cards/${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(15000), cache: "no-cache" });
      if (r.status === 404) continue;
      if (!r.ok) throw new Error(`Kartendaten: Fehler ${r.status}`);
      const d = await r.json();
      if (d?.id) { info = d; break; }
    }
    if (info && this.byID.get(id)?.set.region === "asia") info.german = this.known.get(id)?.info?.german ?? await germanName(info, fetch, this.byID.get(id).names.ja);
    // Von vielen alten Karten gibt es kein deutsches Bild. Das englische zeigt dieselbe Karte.
    if (info && !info.image && this.byID.get(id)?.names.en && !classic(this.byID.get(id))) try {
      const r = await fetch(`${API}/en/cards/${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(15000) });
      if (r.ok) info.image = (await r.json()).image;
    } catch { /* dann eben ohne Bild */ }
    const old = this.known.get(id); if (info && old?.info) rememberPrices(info, old.info); const entry = { info: info ?? old?.info ?? null, fetched: Date.now(), history: addDay(old?.history ?? {}, info) };
    this.known.set(id, entry); this.#translate(id);
    if (store) await put("cards", id, entry);
    return entry.info;
  }
  /** „ヤドン“ wird zu „Flegmon (ヤドン)“. */
  #translate(id) {
    const card = this.byID.get(id), german = this.known.get(id)?.info?.german;
    if (german && card) { card.original ??= card.name; card.name = `${german} (${card.original})`; }
  }
  async loadSet(info) {
    const id = info?.set?.id;
    if (!id) return null;
    if (this.sets.has(id)) return this.sets.get(id);
    if (classic(this.byID.get(info.id))) return null;
    const r = await fetch(`${API}/${this.byID.get(info.id)?.set.region === "asia" ? "ja" : "de"}/sets/${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) return null;
    const { cards, ...set } = await r.json();
    this.sets.set(id, set); await put("sets", id, set);
    return set;
  }

  /** Lädt fehlende und veraltete Karten, höchstens sechs gleichzeitig. Meldet jede fertige. Gibt die Zahl der Fehlschläge zurück. */
  async refresh(ids, done, { store = () => true, stop = () => false } = {}) {
    const queue = [...new Set(ids)].filter(id => this.isStale(id)), total = queue.length;
    let failed = 0, finished = 0, loaded = 0;
    await Promise.all(Array.from({ length: Math.min(6, total) }, async () => {
      for (let id; !stop() && (id = queue.shift());) {
        try { await this.load(id, store(id)); loaded++; } catch { failed++; if (failed >= 8 && !loaded) queue.length = 0; } // offline: nicht hundertfach versuchen
        done?.(id, ++finished, total);
      }
    }));
    return failed;
  }
}
