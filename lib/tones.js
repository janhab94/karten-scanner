// Töne beim Scannen, nach Art alter Handheld-Spiele und im Gerät erzeugt. Alle Tonfolgen sind eigens erfunden.
// Stimmen: h = Puls 50 %, p = Puls 25 %, t = Dreieck (Unterstimme)
// klang: obertoene = Zahl der Teiltöne (begrenzt die Schärfe), tief = Tiefpass (Hz), an = Anschlagzeit (s), raum = Anteil der Echos
// stufen: d = Gesamtdauer (s), v = Pegel (je Fassung), t = Fassungen, von denen je Aufruf eine erklingt; Töne als [Start, Hz, Länge, Stärke, Stimme]
//         arp = schnelle Tonwechsel [Beginn, Ende, Schritt, Stärke am Anfang, am Ende, Stimme, Tonhöhen]
export const SOUND = {
  klang: { obertoene: 5, tief: 1700, an: 0.012, raum: 0.3 }, // auf Wunsch weniger Höhen (vorher 7 und 2600)
  stufen: {
    // Meldungen zum Scan: erkannt, zweites Exemplar, bitte prüfen
    high: { d: 0.2, v: 0.2, t: [[[0, 1175, 0.16, 1, "t"]]] },
    double: { d: 0.32, v: 0.2, t: [[[0, 1175, 0.12, 1, "t"], [0.12, 1568, 0.17, 1, "t"]]] },
    low: { d: 0.24, v: 0.2, t: [[[0, 330, 0.2, 1, "p"]]] },
    // Schutzstufen
    ohne: { d: 0.25, v: [0.06, 0.128, 0.067], t: [[[0, 784, 0.2, 1, "h"]], [[0, 784, 0.2, 0.8, "p"], [0, 784, 0.2, 0.3, "t"]], [[0, 659, 0.2, 1, "h"]]] },
    huelle: { d: 0.6, v: [0.128, 0.132, 0.11], t: [[[0, 784, 0.12, 0.8, "h"], [0.17, 880, 0.4, 1, "h"]], [[0, 784, 0.12, 0.8, "h"], [0.17, 988, 0.4, 1, "h"]],
      [[0, 659, 0.12, 0.8, "h"], [0.17, 784, 0.4, 1, "h"]]] },
    // zwei Stimmen im Terzabstand, Schluss auf G
    toploader: { d: 1.3, v: 0.206, t: [[[0, 988, 0.16, 0.8, "p"], [0, 784, 0.16, 0.6, "h"], [0.19, 1175, 0.09, 0.75, "p"], [0.19, 988, 0.09, 0.5, "h"],
      [0.3, 1047, 0.11, 0.75, "p"], [0.3, 880, 0.11, 0.5, "h"], [0.43, 880, 0.16, 0.8, "p"], [0.43, 740, 0.16, 0.6, "h"], [0.43, 587, 0.16, 0.6, "t"],
      [0.63, 988, 0.66, 0.9, "p"], [0.63, 1175, 0.66, 0.4, "h"], [0.63, 784, 0.66, 0.8, "t"]]] },
    // weiches Wiegen (C, D) schwillt an, Luftholen, vier Melodietöne, offener G-Dur-Klang
    premium: { d: 2.8, v: 0.25, t: [[[0, 523, 0.46, 0.3, "t"], [0.48, 587, 0.44, 0.5, "t"],
      [1.04, 988, 0.19, 0.8, "p"], [1.04, 784, 0.19, 0.6, "t"], [1.26, 880, 0.09, 0.75, "p"], [1.37, 1175, 0.11, 0.85, "p"], [1.26, 587, 0.2, 0.6, "t"],
      [1.5, 1568, 1.26, 0.8, "h"], [1.5, 1175, 1.26, 0.45, "p"], [1.5, 988, 1.26, 0.45, "p"], [1.5, 784, 1.26, 0.9, "t"]]],
      arp: [[0, 0.48, 0.06, 0.2, 0.4, "p", [523, 988, 659, 784]], [0.48, 0.96, 0.06, 0.4, 0.7, "p", [587, 1047, 880, 740]],
        [1.68, 2.5, 0.08, 0.24, 0.04, "h", [1976, 1568, 2349, 1760]]] },
  },
};

// Wellenformen aus begrenzt vielen Teiltönen, je Kontext nur einmal erzeugt
const wellen = new WeakMap();
function welle(ctx, stimme, n) {
  if (!wellen.has(ctx)) wellen.set(ctx, {});
  const w = wellen.get(ctx), key = stimme + n;
  if (w[key]) return w[key];
  const re = new Float32Array(n + 1), im = new Float32Array(n + 1), breite = { h: 0.5, p: 0.25 }[stimme];
  for (let k = 1; k <= n; k++) {
    const weich = Math.sin(Math.PI * k / (n + 1)) / (Math.PI * k / (n + 1)); // hohe Teiltöne sanft auslaufen lassen
    if (stimme === "t") im[k] = k % 2 ? (k % 4 === 1 ? 1 : -1) / (k * k) : 0;
    else re[k] = Math.sin(Math.PI * k * breite) / k * weich;
  }
  return w[key] = ctx.createPeriodicWave(re, im);
}

const letzte = {}; // zuletzt gespielte Fassung, damit nie zweimal dieselbe folgt

/** @param level Schutzstufe ("ohne", "huelle", "toploader", "premium") oder Meldung ("high", "double", "low") @returns Dauer in Sekunden */
export function play(ctx, level, at = ctx.currentTime, out = ctx.destination) {
  const { klang: K, stufen } = SOUND, S = stufen[level], t0 = Math.max(at, ctx.currentTime), ende = t0 + S.d;
  const key = level, n = S.t.length;
  const wahl = letzte[key] = n === 1 ? 0 : key in letzte ? (letzte[key] + 1 + Math.floor(Math.random() * (n - 1))) % n : 0;
  const summe = ctx.createBiquadFilter(), aus = ctx.createGain(), blende = Math.min(0.5, S.d * 0.25), v = [S.v].flat()[wahl];
  summe.frequency.value = K.tief;
  summe.Q.value = -3; // ohne Überhöhung
  aus.gain.setValueAtTime(v, t0);
  aus.gain.setValueAtTime(v, ende - blende);
  aus.gain.linearRampToValueAtTime(0, ende - 0.005);
  summe.connect(aus).connect(out);
  // Raum: drei leiser werdende Echos
  const echos = K.raum ? [[0.061, 1], [0.107, 0.7], [0.173, 0.45]].map(([s, g]) => {
    const e = ctx.createDelay(0.2), l = ctx.createGain();
    e.delayTime.value = s;
    l.gain.value = g * K.raum;
    summe.connect(e).connect(l).connect(aus);
    return l;
  }) : [];

  const ton = (start, hz, len, g, stimme) => {
    const t = t0 + start, e = t + len, o = ctx.createOscillator(), h = ctx.createGain();
    o.setPeriodicWave(welle(ctx, stimme, K.obertoene));
    o.frequency.value = hz;
    if (len > 0.35) { // lange Töne: kurzes Vibrato, das einsetzt und wieder abklingt
      const lfo = ctx.createOscillator(), tiefe = ctx.createGain();
      lfo.frequency.value = 6;
      tiefe.gain.setValueAtTime(0, t + 0.12);
      tiefe.gain.linearRampToValueAtTime(stimme === "t" ? 5 : 14, t + 0.25);
      tiefe.gain.linearRampToValueAtTime(0, Math.min(e, t + 0.9));
      lfo.connect(tiefe).connect(o.detune);
      lfo.start(t);
      lfo.stop(e);
    }
    h.gain.setValueAtTime(0, t);
    h.gain.linearRampToValueAtTime(g, t + K.an);
    h.gain.exponentialRampToValueAtTime(g * (len > 0.35 ? 0.12 : 0.45), e - Math.min(0.025, len * 0.4));
    h.gain.linearRampToValueAtTime(0, e);
    o.connect(h).connect(summe);
    o.start(t);
    o.stop(e + 0.01);
  };
  S.t[wahl].forEach((x) => ton(...x));
  for (const [von, bis, schritt, g1, g2, stimme, hoehen] of S.arp || []) {
    const zahl = Math.round((bis - von) / schritt);
    for (let i = 0; i < zahl; i++) ton(von + i * schritt, hoehen[i % hoehen.length], schritt * 1.15, g1 + (g2 - g1) * i / zahl, stimme);
  }
  // Danach alles abhängen, auch nach hunderten Karten bleibt nichts liegen
  const uhr = ctx.createConstantSource();
  uhr.onended = () => [aus, summe, ...echos].forEach((k) => k.disconnect());
  uhr.start(t0);
  uhr.stop(ende);
  return S.d;
}
