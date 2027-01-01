import { said } from "./tongue.js";
// Gelesene Zeilen → Merkmale einer Pokémon-Karte. Übertragen aus der iPhone-App (TextNormalizer, PokemonTextParser).

/** Vergleichsform für Namen: ohne Akzente, Leer- und Satzzeichen, klein. */
export function key(s) {
  // Dakuten (U+3099/309A) unterscheiden im Japanischen Wörter und müssen bleiben.
  return s.replaceAll("ß", "ss").normalize("NFKD").toLowerCase().replace(/[^\p{Alphabetic}\p{N}\u3099\u309A]/gu, "");
}

/** Vergleichsform für Kartennummern: „006“ → „6“, „TG01“ → „TG1“. */
export function number(s) {
  const clean = s.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const prefix = clean.match(/^[A-Z]*/)[0], rest = clean.slice(prefix.length), stripped = rest.replace(/^0+/, "");
  return prefix + (/^[0-9]/.test(stripped) ? stripped : rest === "" ? "" : "0" + stripped);
}

/** Ähnlichkeit 0…1 auf Basis der Levenshtein-Distanz. */
export function similarity(a, b) {
  if (a === b) return a ? 1 : 0;
  const x = [...a], y = [...b];
  if (!x.length || !y.length) return 0;
  const row = Array.from({ length: y.length + 1 }, (_, i) => i);
  for (let i = 1; i <= x.length; i++) {
    let diagonal = row[0];
    row[0] = i;
    for (let j = 1; j <= y.length; j++) {
      const next = Math.min(row[j] + 1, row[j - 1] + 1, diagonal + (x[i - 1] === y[j - 1] ? 0 : 1));
      diagonal = row[j];
      row[j] = next;
    }
  }
  return 1 - row[y.length] / Math.max(x.length, y.length);
}

const D = "[0-9OQIl|SB]";
const fraction = new RegExp(`(?<![A-Za-z0-9])([A-Z]{0,4}${D}{1,3}[a-d]?)\\s*[/⁄]\\s*([A-Z]{0,4}${D}{1,3})(?![0-9])`, "g");
const coded = /(?<![A-Za-z0-9])([A-Z0-9]{2,5}?)\s?(DE|EN|FR|IT|ES|PT)(?![A-Za-z])\s*([0-9]{1,3})?(?!\s*[0-9/])/g;
const codedLoose = /(?<![A-Za-z0-9])([A-Z0-9]{2,5}?)\s?(DE|EN|FR|IT|ES|PT)(?![A-Za-z])/g;
const promo = /(?<![A-Za-z0-9])(SWSH|SM|XY|BW|HGSS|DP)\s?([0-9]{2,3}[a-d]?)(?![0-9A-Za-z/])/gi;
// Neuere Promos ohne lesbares Sprachkürzel: „SVP 081“, „SVPE 081“.
const starPromo = /(?<![A-Za-z0-9])(SVP|MEP)\s?[DO0]?E?\s?([0-9]{3})(?![0-9/])/g;
const asiaCode = /(?<![A-Za-z0-9])((?:SV|SM|S|M|XY|BW|CSV|CS|CSM)[0-9]{1,2}[a-zA-Z+]?)(?![A-Za-z0-9])/g;
// Japanische Promos zählen ohne Gesamtzahl: „001/SV-P“. Das S liest die Texterkennung auch als 5.
const asiaPromo = /(?<![0-9A-Za-z])([0-9OQIl|SB]{3})\s*[/⁄]\s*(M|SV|S[MN]?|5V|5M|5|XY|BW|DP|DPt|L)\s*[-–—一ー]\s*P(?![A-Za-z])/g;
// Seltene Untersets drucken nur „SL11“, „AR2“ oder „RT5“.
const loneCode = /(?<![A-Za-z0-9])((?:SL|AR|RT)[0-9]{1,2}|ARI)(?![0-9A-Za-z/])/g;
// Kürzel japanischer Startersets ohne Ziffer; davor klebt oft der Regulationsbuchstabe („GSVLN“).
const starterCode = /(?<![A-Za-z0-9])[A-J]?(SV[A-Z]{1,2}|S[A-Z]{2})(?![A-Za-z0-9])/g;
const hpBefore = /(?:KP|HP|PV|PS)\s*([0-9]{2,3})(?![0-9])/gi;
const hpAfter = /(?<![0-9])([0-9]{2,3})\s*(?:KP|HP|PV|PS)(?![A-Za-z])/gi;
// Moderne Karten: Regulationsbuchstabe oder Setsymbol klebt an der Nummer („E145/203“, „30C083/128“).
const glued = /([0-9]{3})\s*[/⁄:]\s*([0-9]{3})(?![0-9])/g;
// Seltenheitszeichen ● als 0 gelesen („68/950“, „13/1190“). So große Sets gibt es nicht. Auch das Kürzel davor kann ankleben („Graphics13/124“).
const dotAsZero = /(?<![A-Z0-9])([0-9]{1,3})\s*[/⁄]\s*([0-9]{2,3})[0O](?![0-9])/g;
const afterWord = /(?<=[a-z])([0-9]{1,3})\s*[/⁄]\s*([0-9]{2,3})(?![0-9])/g;
// Schrägstrich als 1 gelesen („21182“ statt „21/82“): nur, wenn die Zeile sonst nichts enthält.
const slashAsOne = /^[^0-9A-Za-z]*([0-9]{4,7})[^0-9A-Za-z]*$/;
const yearRe = /(?<![0-9])((?:19|20)[0-9]{2})(?![0-9])/g;

// Zeilen mit dem Namen der Vorentwicklung würden sonst als Kartenname gelesen.
const evolution = ["entwickelt sich aus", "evolves from", "évolution de", "evolution de", "si evolve da", "evoluciona de", "evolui de",
  "entwickelt sich", "から進化", "에서 진화", "進化而來", "进化而来"];
const evolutionKeys = evolution.map(key);
const noise = ["basis-pokémon", "basic pokémon", "basis", "basic", "phase 1", "phase 2", "phase-1", "phase-2", "stage 1", "stage 2",
  "trainer", "dresseur", "entrenador", "allenatore", "treinador", "unterstützer", "supporter", "item", "stadion", "stadium",
  "niveau 1", "niveau 2", "de base", "básico", "base", "energie", "energy", "tera"];
const noiseKeys = new Set(noise.map(key));
const hints = {
  de: ["schwäche", "schwache", "resistenz", "rückzug", "ruckzug", "entwickelt sich", "schadenspunkte", "deines gegners", "dein"],
  en: ["weakness", "resistance", "retreat", "evolves from", "opponent", "damage"],
  fr: ["faiblesse", "résistance", "retraite", "évolution", "dégâts", "adversaire"],
  it: ["debolezza", "resistenza", "ritirata", "si evolve", "avversario"],
  es: ["debilidad", "resistencia", "retirada", "evoluciona", "daño"],
  pt: ["fraqueza", "resistência", "recuo", "evolui", "oponente"],
  ja: ["弱点", "抵抗力", "にげる", "ワザ"],
  ko: ["약점", "저항력", "후퇴"],
  "zh-tw": ["弱點", "撤退", "抵抗力"],
  "zh-cn": ["弱点", "撤退"],
};

// Häufige kleine Wörter, die es nur in einer Sprache gibt. Hilft bei Namen, die überall gleich sind (Lapras).
const common = Object.fromEntries(Object.entries({
  de: "und|der|das|dem|den|ein|eine|einem|einen|nicht|wenn|mit|sich|auf|auch|ist|seine|ihre|gut|für|von|zu|dieses|während",
  en: "the|and|with|its|this|when|your|you|is|it|of|to|from|that|during|are", fr: "le|les|des|et|une|est|dans|votre|vous|avec|ce|cette|pendant|du",
  it: "il|gli|della|con|che|questo|tuo|tua|di|sono|durante|nel", es: "el|los|las|y|con|este|cuando|tu|del|durante|una", pt: "o|os|das|dos|com|este|quando|seu|sua|você|durante|não|uma",
}).map(([l, w]) => [l, new RegExp(`(?<!\\p{L})(?:${w})(?!\\p{L})`, "giu")]));

const energyWord = /^ener(?:gi?)?$|energi[ea]?|energy|エネルギー|에너지|能量/, allEnergy = new RegExp(energyWord, "g"), basicWord = /basis|basic|base|basico|基本|기본/;
const prefixes = ["TG", "GG", "SV", "RC", "SH", "SL", "AR", "H", "CC", "BW", "XY", "SM", "SWSH", "HGSS", "DP"];
const confusions = { O: "0", Q: "0", I: "1", l: "1", "|": "1", S: "5", B: "8" };
/** Korrigiert typische Lesefehler im Ziffernteil, lässt Präfixe wie „TG“ unverändert. */
function fix(raw) {
  const prefix = prefixes.filter(p => raw.startsWith(p) && /[0-9]/.test(raw.slice(p.length))).sort((a, b) => b.length - a.length)[0] ?? "";
  return number(prefix + [...raw.slice(prefix.length)].map(c => confusions[c] ?? c).join(""));
}

/** Setkürzel einer Basis-Energie ab 2023, von der winzigen Sprache dahinter ist höchstens ein Buchstabe gelesen: „SVEN“, „SVEu“ */
const looseCode = /^\W*(?:SVE|MEE)\s?[A-Za-z]?\W*$/;

/** Namen, die in zwei Stücken gelesen wurden: nebeneinander („Guardevoir“ „VMAX“) oder umbrochen („Agoyon &“ „Schlingking“). */
function joined(lines) {
  const head = lines.filter(l => l.y < 0.15 && l.x != null && /\p{L}{2}/u.test(l.text)), result = [];
  for (const a of head) for (const b of head) {
    if (a === b) continue;
    if ((b.x > a.x && Math.abs(a.y - b.y) < 0.02) || (/&\s*$/.test(a.text) && b.y > a.y && b.y - a.y < 0.05)) result.push({ text: `${a.text} ${b.text}`, y: a.y });
  }
  // Set-Code und Nummer getrennt gelesen: „SVEDE“ „008“
  const foot = lines.filter(l => l.y > 0.8 && l.x != null);
  for (const a of foot) for (const b of foot) if (b.x > a.x && b.x - a.x < 0.2 && Math.abs(a.y - b.y) < 0.02 && looseCode.test(a.text) && /^\W*0[0-9]{2}\W*$/.test(b.text)) result.push({ text: `${a.text.match(/SVE|MEE/)[0]} ${b.text.match(/[0-9]{3}/)[0]}`, y: a.y });
    else if (b.x > a.x && Math.abs(a.y - b.y) < 0.02 && /(DE|EN|FR|IT|ES|PT)\s*$/.test(a.text) && /^\s*[0-9]{3}(?![0-9])/.test(b.text)) result.push({ text: `${a.text} ${b.text}`, y: a.y });
  return result;
}

/** @param {{text:string,y:number}[]} lines y relativ zur entzerrten Karte, 0 = oben @param body Zeilen aus der Mitte der Karte, sie zählen nur für die Sprache */
export function parse(lines, body = []) {
  const e = { numbers: [], names: [], codes: [], languageCode: null, languageHints: [], hp: null, year: null, energy: false, modern: false, rough: [] };
  const add = (list, v) => { if (!list.includes(v)) list.push(v); };
  const addNumber = (n, total = null) => { if (!e.numbers.some(x => x.number === n && x.total === total)) e.numbers.push({ number: n, total }); };
  // Nummer einer Basis-Energie: immer drei Ziffern, sonst fehlt eine. So hoch wie „093“ zählt kein Energie-Set, da ist eine Ziffer verlesen.
  const addEnergy = n => { if (n.length !== 3) return; if (n < "030") addNumber(number(n)); else add(e.rough, n); };
  const hits = {}, kana = lines.some(l => /[\u3041-\u3096\u30A1-\u30FA]/.test(l.text)); // Silbenschrift gibt es nur auf japanischen Karten
  for (const { text: raw, y } of [...lines, ...joined(lines)]) {
    const text = y > 0.8 ? raw.replace(/^\W*S[YUW]E(?=\s?[A-Z]{0,2}\s*0[0-9]{2}\W*$)/, "SVE").replace(/^\W*[O0](?=20[0-9]{2}(?![0-9]))/, "©").replace(/(?<=[A-Z0-9]{2,4}\s?)(?:[O0]E|[DO0]3|D(?=\s))(?=\s*[0-9]{3}(?![0-9]))/, "DE").replace(/^\W*(SVE|MEE)\s?[A-Za-z]?\s*(?=[0-9]{1,3}\W*$)/, "$1 ") : raw; // „SVEN 001“ ist nicht „SV EN 001“; „MEPOE 017“, „SVED3 008“, „PRED 120/137“
    const lower = text.toLowerCase();
    for (const [language, words] of Object.entries(hints)) hits[language] = (hits[language] ?? 0) + 2 * words.filter(w => lower.includes(w)).length;
    for (const [language, words] of Object.entries(common)) hits[language] += lower.match(words)?.length ?? 0;
    if (y < 0.2 && /^(?:basis-*)?energie$/i.test(text.trim())) hits.de += 2; // französisch wäre „ÉNERGIE“
    if (y < 0.2 && /(?<![A-Za-z])KP(?![A-Za-z])/.test(text)) hits.de += 1; // „KP“ steht nur auf deutschen Karten, „HP“ auf englischen
    if (!kana && y < 0.2 && /(?<![A-Za-z])HP(?![A-Za-z])/.test(text)) hits.en += 1;
    if (y >= 0.5) {
      const promos = y > 0.8 ? [...text.matchAll(asiaPromo)] : [];
      for (const m of promos) { addNumber(fix(m[1])); add(e.codes, m[2].replace("5", "S").replace("SN", "SM") + "-P"); }
      let fractions = promos.length ? [] : [...text.matchAll(fraction)];
      const dots = [...text.matchAll(dotAsZero)].filter(m => +`${m[2]}0` > 300 && +m[1] <= +m[2] + 120);
      for (const m of dots) addNumber(number(m[1]), number(m[2]));
      if (dots.length) fractions = [];
      else if (!fractions.length && !promos.length) { fractions = [...text.matchAll(glued)]; if (!fractions.length) fractions = [...text.matchAll(afterWord)]; }
      if (y > 0.85 && !fractions.length && !dots.length) for (const m of text.matchAll(loneCode)) addNumber(number(m[1].replace("ARI", "AR1")));
      const one = !fractions.length && y > 0.9 && text.match(slashAsOne)?.[1];
      if (one) for (let i = 1; i < one.length - 1; i++) if (one[i] === "1" && i <= 3 && one.length - i - 1 <= 3) addNumber(number(one.slice(0, i)), number(one.slice(i + 1)));
      for (const m of fractions) {
        // „E145/203“, „WF159/189“: Regulationsbuchstabe klebt an der Nummer. Echte Präfixe stehen auch im zweiten Teil („SV032/SV122“).
        const total = fix(m[2]), n = /^[0-9]/.test(total) ? m[1].replace(/^[A-Z]+(?=[0-9]{3})/, "") : m[1];
        addNumber(fix(n), total);
        if (/^17[0-9]$/.test(total) && +fix(n) <= 17) addNumber(fix(n), "17"); // POP-Serien: Das Setzeichen neben „12/17“ sieht aus wie eine Ziffer
      }
      for (const m of text.matchAll(codedLoose)) { add(e.codes, m[1]); e.languageCode ??= m[2].toLowerCase(); }
      if (!fractions.length) for (const m of text.matchAll(coded)) if (m[3]) /^(SVE|MEE)$/.test(m[1]) ? addEnergy(m[3]) : addNumber(number(m[3]));
      for (const m of text.matchAll(promo)) addNumber(number(m[1] + m[2]));
      const plain = y > 0.85 && text.match(/^(SVE|MEE) (0[0-9]{2})\W*$/); // Basis-Energie, Sprache dahinter nicht lesbar
      if (plain) { add(e.codes, plain[1]); addEnergy(plain[2]); }
      if (y > 0.8) for (const m of text.matchAll(starPromo)) { add(e.codes, m[1]); addNumber(number(m[2])); }
      for (const m of text.matchAll(asiaCode)) add(e.codes, m[1].toUpperCase());
      if (kana && y > 0.85) for (const m of text.matchAll(starterCode)) add(e.codes, m[1]);
      if (y > 0.8) for (const m of text.matchAll(yearRe)) e.year = Math.max(e.year ?? 0, +m[1]);
    }
    if (y < 0.2) {
      const hp = [...text.matchAll(hpBefore)][0] ?? [...text.matchAll(hpAfter)][0];
      if (e.hp == null && hp && +hp[1] <= 400) e.hp = +hp[1];
      const flat = key(text);
      if (!evolutionKeys.some(w => flat.includes(w))) {
        let name = text.replace(hpBefore, " ").replace(hpAfter, " ").trim();
        const prefix = noise.find(n => name.toLowerCase().startsWith(n + " "));
        if (prefix) {
          // „Energy Switch“, „Item Finder“: Das Wort kann auch zum Kartennamen gehören.
          if (/\p{L}{2}|\d/u.test(name.slice(prefix.length + 1)) && /^(?:energ|item|stadi|entren|allen|trein)/i.test(prefix)) add(e.names, name);
          name = name.slice(prefix.length + 1);
        }
        const k = key(name), cjk = /[\u2E80-\uFFFF]/.test(k);
        if (!noiseKeys.has(k) && !/^ener(?:gi?)?$/.test(k) && ([...k].length >= (cjk ? 1 : 2) || name === "N") && /\p{L}/u.test(k)) add(e.names, name);
      }
    }
  }
  // „KP“ und die Zahl stehen manchmal als zwei Stücke da.
  const top = lines.filter(l => l.y < 0.2).map(l => l.text.trim()), alone = top.filter(t => /^[1-9][0-9]?0$/.test(t) && +t <= 400);
  if (e.hp == null && alone.length === 1 && top.some(t => /^[KH]P$/i.test(t))) e.hp = +alone[0];
  // Nur eindeutige Hinweise behalten; einzelne Wörter kommen in mehreren Sprachen vor.
  if (kana) hits.ja = (hits.ja ?? 0) + 3;
  const best = Math.max(0, ...Object.values(hits));
  if (best > 0) e.languageHints = Object.keys(hits).filter(l => hits[l] === best);
  // Das Wort steht oft doppelt („Basis-Energie ENERGIE“) oder ist abgeschnitten („Basis-Energi“).
  // Basis-Energien nennen ihre Art nur als Symbol („Basis-◯-Energie“ oder bloß „ENERGIE“). Steht oben kein anderer Name, reicht das Wort Energie.
  const head = lines.filter(l => l.y < 0.2).map(l => key(l.text));
  // Spiegelt die Lampe, ist das Wort verlesen („Enengie“, „inergie“). Mindestens einmal muss es aber richtig dastehen.
  const rest = n => key(n).replace(allEnergy, "").replace(basicWord, "").replace(/^[0-9]+/, "");
  // „Basis-Energie“ im Kopf und darunter „Basis-🔥-Energie“: So sehen Basis-Energien erst ab 2023 aus. Vom Setkürzel ist oft nur der Anfang lesbar.
  e.modern = e.hp == null && lines.some(l => l.y < 0.2 && /^Basis-.{0,3}-\s?Energi/i.test(l.text));
  const start = e.modern && !e.codes.length && lines.find(l => l.y > 0.8 && /^\W*(SVE|MEE)/.test(l.text)); if (start) add(e.codes, start.text.match(/SVE|MEE/)[0]);
  e.energy = e.hp == null && head.some(k => energyWord.test(k)) && e.names.every(n => { const r = rest(n); return [...r].length <= 3 || similarity(r, "energie") >= 0.7; });
  // Vom Stapel schaut oben die Karte darunter heraus („TRAINER Pokémon-Ausrüstung“). Neues Motiv, Setkürzel und Nummer ohne Gesamtzahl gibt es nur bei Basis-Energien.
  // Auch ohne lesbares Setkürzel: „Basis-◯-Energie“ steht sonst auf keiner Karte.
  if (e.modern && !e.numbers.some(n => n.total != null)) e.energy = true;
  // Die Buchstaben „KP“ sind winzig und gehen im Halbdunkel verloren. Die große Zahl oben rechts reicht, auch mit angehängtem Energiesymbol („1806“, „804“) oder am Namen klebend („Mimigma170“).
  if (e.hp == null && !e.energy) for (const l of lines) {
    if (l.x == null || l.y > 0.17 || (l.confidence ?? 1) < 0.7) continue;
    const digits = l.x >= 0.55 ? l.text.match(/^[^0-9]{0,3}([0-9]{2,4})/)?.[1] : l.text.match(/\p{L}{3}\s?([0-9]{2,3})$/u)?.[1];
    const value = digits && [digits.slice(0, 3), digits.slice(0, 2)].map(Number).find(v => v % 10 === 0 && v >= 30 && v <= 380);
    if (value) { e.hp = value; break; }
  }
  // Kleinste Schrift der Karte. Ist sie lesbar, wäre es eine Kartennummer auch.
  e.said = said(lines, body);
  e.copyright = lines.some(l => l.y > 0.8 && /nintendo|creatures|game\s?freak/i.test(l.text));
  return e;
}
