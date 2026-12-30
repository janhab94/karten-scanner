// Gesamturteil: Alle Merkmale einer Aufnahme (Bild, Name, Nummer, Gesamtzahl, Setkürzel, KP, Jahr, Sprache) stimmen gemeinsam über jede Karte ab.
// Die Gewichte sind an nachgestellten Aufnahmen im Kartenständer gelernt, quer durch alle Generationen und Sprachen (siehe README).

export const FEATURES = ["bild", "name", "nameGenau", "nummer", "nummerFast", "gesamt", "gesamtFast", "beides", "kuerzel", "kuerzelFremd", "kp", "kpFremd", "jahr", "jahrFremd", "sprache", "spracheFremd", "text", "symbol"];
export const WEIGHTS = [30.55, 3.4, 2.47, 2.93, 1.43, 1.59, 0.61, 2.02, 3, -2, 2.79, -2.25, 1, -1, 1.91, -1.91, 8, 0.5];

/** Nur wenn das Netz ein Set mit mindestens 60 % Wahrscheinlichkeit nennt, zählt das Set-Symbol. Ein verdecktes oder unlesbares Symbol darf zwischen Nachdrucken nicht den Ausschlag geben. */
const SURE = Math.log(0.6);

/** Genau ein Zeichen verlesen, bei gleicher Länge. */
export const near = (a, b) => { if (a.length !== b.length || a.length < 2) return false; let d = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && ++d > 1) return false; return d === 1; };

/** Merkmale einer Karte. image: Ähnlichkeit mit ihrem Katalogbild. */
export function features(c, e, names, codes, image, nameOf, text = null, sign = null) {
  const f = new Float32Array(FEATURES.length), set = c.set, total = String(set.official || "");
  let s = 0; for (const k of c.keys) for (const n of names) s = Math.max(s, nameOf(n, k.key));
  f[0] = image; f[1] = Math.max(0, (s - 0.6) / 0.4); f[2] = s >= 0.95 ? 1 : 0;
  for (const n of e.numbers) {
    const often = (n.seen ?? 1) >= 2 ? 1 : 0.7, same = n.number === c.number, t = n.total == null ? 0 : n.total === total || /^[A-Z]/.test(c.number) && n.total.startsWith(c.number.match(/^[A-Z]*/)[0]) ? 1 : 0;
    if (same) f[3] = Math.max(f[3], often); else if (near(n.number, c.number)) f[4] = Math.max(f[4], often);
    if (t) f[5] = Math.max(f[5], often); else if (n.total && near(n.total, total)) f[6] = Math.max(f[6], often);
    if (same && t) f[7] = Math.max(f[7], often);
  }
  if (codes.size && set.abbreviation) codes.has(set.abbreviation) ? f[8] = 1 : f[9] = 1;
  if (e.hp && c.hp) e.hp === c.hp ? f[10] = 1 : f[11] = 1;
  if (e.year && set.year) Math.abs(e.year - set.year) <= 1 ? f[12] = 1 : f[13] = 1;
  const l = e.languageCode ?? (e.languageHints.length === 1 ? e.languageHints[0] : null);
  if (l) c.names[l] ? f[14] = 1 : f[15] = 1;
  if (text) f[16] = text.share(c) * Math.min(1, text.total / 30); // Attacken und Kartentext: je mehr lesbar, desto wichtiger
  if (sign) f[17] = sign(set.id); // Set-Symbol: 0 = passt am besten, negativ = passt schlechter
  return f;
}

/** Karten, die nach Bild, Name oder Nummer überhaupt infrage kommen, samt Wahrscheinlichkeit. Die wahrscheinlichste zuerst. */
export function judge(matcher, e, names, codes, nameOf, weights = WEIGHTS) {
  const text = e.words?.size ? matcher.words?.weigh(e.words) ?? null : null;
  // Sets, die das Netz nicht kennt, werden dadurch nicht schlechter gestellt als das beste.
  const seen = e.signs && matcher.signs ? Math.max(...e.signs) : 0, sign = e.signs && matcher.signs && seen >= SURE ? id => { const i = matcher.signs.get(id); return i == null ? 0 : Math.max(-8, e.signs[i] - seen); } : null;
  const looks = matcher.looks, pool = new Set(looks.top(e.looks, 60).map(m => m.card));
  for (const n of names) for (const c of matcher.byName.get(n) ?? []) pool.add(c);
  if (names.length) for (const [k, v] of matcher.fuzzyNames(names)) if (v >= 0.75) for (const c of matcher.byName.get(k)) pool.add(c);
  for (const n of e.numbers) for (const c of matcher.byNumber.get(n.number) ?? []) if (n.total == null || +n.total === c.set.official || near(n.total, String(c.set.official))) pool.add(c);
  if (text) for (const [c] of [...text.score].sort((a, b) => b[1] - a[1]).slice(0, 40)) pool.add(matcher.cards[c]);
  const best = Math.max(...[...pool].map(c => { return looks.of(e.looks, c.id) ?? 0; }));
  // Ohne Vergleichsbild gilt eine Karte vorsichtshalber als fast so ähnlich wie die beste. Passt deren Bild nach drei Aufnahmen hervorragend, ist das unwahrscheinlich.
  const unknown = (e.frames ?? 1) >= 3 && best >= 0.85 ? 0.16 : 0.05;
  // Spezial-Energien haben wie Trainer einen eigenen Namen und ein eigenes Bild; ohne Vergleichsbild stünden sie nur anderen Karten im Weg. Basis-Energien gleichen sich über viele Sets und kommen nur infrage, wenn „Energie“ dasteht.
  const list = [...pool].filter(c => !c.energy || e.energy || !matcher.isBasic(c) && looks.of(e.looks, c.id) != null).map(card => {
    const own = looks.of(e.looks, card.id), image = own ?? best - unknown, f = features(card, e, names, codes, image, nameOf, text, sign);
    let score = 0; for (let i = 0; i < f.length; i++) score += f[i] * weights[i];
    return { card, f, score, image: own, read: text ? text.share(card) : null, amount: text?.total ?? 0 };
  }).sort((a, b) => b.score - a.score);
  if (sign) { // Nennt das Netz ein Set, aus dem keine der sonst passenden Karten stammt, irrt es sich oder kennt das richtige nicht. Dann zählt es nicht.
    const plain = m => m.score - m.f[17] * weights[17], high = Math.max(...list.map(plain)), named = e.signs.indexOf(seen);
    if (!list.some(m => matcher.signs.get(m.card.set.id) === named && plain(m) > high - 6)) { for (const m of list) { m.score = plain(m); m.f[17] = 0; } list.sort((a, b) => b.score - a.score); }
  }
  const top = list[0]?.score ?? 0; let sum = 0; for (const m of list) sum += m.p = Math.exp(m.score - top); for (const m of list) m.p /= sum;
  return list;
}

/** Wie viele voneinander unabhängige Merkmale sprechen klar für diese Karte? */
export const witnesses = m => (m.f[1] >= 0.75 ? 1 : 0) + (m.f[3] ? 1 : 0) + (m.f[5] || m.f[8] ? 1 : 0) + (m.f[10] ? 1 : 0) + (m.image >= 0.62 ? 1 : 0) + (m.read >= 0.7 && m.amount >= 10 ? 1 : 0);

/** Gleichnamige Karte, die nur das Bild von der besten trennt? Nachdrucke tragen oft dasselbe Motiv, dann genügt ein kleiner Vorsprung beim Bild nicht. */
export function twin(list, reprinted, weights = WEIGHTS) {
  const best = list[0], names = new Set(best.card.keys.map(k => k.key));
  // Sehen beide praktisch gleich aus, ist es derselbe Druck in zwei Sets. Dann steht auch derselbe Text darauf, und ein Unterschied käme nur aus der Datenbank.
  const text = (m, same) => m.score - m.f[0] * weights[0] - (same ? m.f[16] * weights[16] : 0);
  return list.some(m => { const gap = best.f[0] - m.f[0], same = gap < 0.05; return m !== best && m.card.set.region === best.card.set.region && m.card.keys.some(k => names.has(k.key)) && text(best, same) - text(m, same) < 2.5 && gap < (reprinted(best.card, m.card) ? 0.25 : 0.12); });
}
