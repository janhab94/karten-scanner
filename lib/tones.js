// Töne für die vier Schutzstufen, im Gerät erzeugt. FAMILY ist die gewählte Klangfamilie.
// teile: [Vielfaches der Grundfrequenz, Anteil, Ausklang relativ zur Tonlänge]
// klopf: [Filterfrequenz, Länge, Stärke] = kurzes Anschlaggeräusch je Ton
// stufen: d = Gesamtdauer (s), v = Pegel, t = Töne [Start, Hz, Länge, Stärke, Start-Hz?],
//         r = Rauschen [Start, Filterfrequenz, Länge, Stärke]
export const FAMILIES = {
  a: {
    name: "Klar", an: 0.006, halt: 0.3, teile: [[1, 1, 1], [2, 0.3, 0.7], [3, 0.1, 0.4]],
    stufen: {
      1: { d: 0.18, v: 0.13, t: [[0, 587, 0.17, 1]] },
      2: { d: 0.42, v: 0.2, t: [[0, 698, 0.13, 1], [0.19, 698, 0.22, 1]] },
      3: { d: 0.88, v: 0.21, t: [[0, 880, 0.1, 1], [0.14, 880, 0.1, 1], [0.32, 1319, 0.55, 1], [0.32, 880, 0.55, 0.5]] },
      4: { d: 1.78, v: 0.26, t: [[0, 698, 0.3, 0.9], [0.24, 1047, 0.3, 1], [0.48, 880, 0.24, 1],
        [0.72, 698, 1.05, 0.6], [0.72, 1047, 1.05, 0.7], [0.72, 1397, 1.05, 0.7],
        [1.02, 2093, 0.4, 0.35], [1.26, 1760, 0.5, 0.3]] },
    },
  },
  b: {
    name: "Holz", an: 0.003, halt: 0, teile: [[1, 1, 1], [3.93, 0.22, 0.3], [9.2, 0.07, 0.12]], klopf: [1800, 0.03, 0.5],
    stufen: {
      1: { d: 0.18, v: 0.26, t: [[0, 523, 0.17, 1]] },
      2: { d: 0.42, v: 0.38, t: [[0, 784, 0.14, 0.8], [0.09, 587, 0.32, 1]] },
      3: { d: 0.88, v: 0.36, t: [[0, 587, 0.2, 0.9], [0.18, 784, 0.16, 0.8], [0.27, 784, 0.16, 0.9],
        [0.45, 988, 0.42, 1], [0.45, 587, 0.42, 0.6]] },
      4: { d: 1.78, v: 0.39, t: [[0, 587, 0.2, 0.5], [0.15, 784, 0.2, 0.55], [0.28, 587, 0.2, 0.65], [0.39, 784, 0.2, 0.75],
        [0.48, 587, 0.2, 0.85], [0.56, 784, 0.2, 0.95], [0.7, 587, 0.35, 0.6], [0.7, 880, 0.35, 0.8],
        [0.98, 659, 0.35, 0.6], [0.98, 988, 0.35, 0.8], [1.2, 587, 0.57, 0.55], [1.2, 880, 0.57, 0.6], [1.2, 1175, 0.57, 0.6]] },
    },
  },
  c: {
    name: "Funkeln", an: 0.004, halt: 0, teile: [[1, 1, 1], [2, 0.35, 0.6], [5.4, 0.12, 0.25]],
    stufen: {
      1: { d: 0.16, v: 0.22, t: [[0, 784, 0.15, 1, 587]] },
      2: { d: 0.42, v: 0.28, t: [[0, 784, 0.12, 0.8], [0.07, 988, 0.12, 0.9], [0.14, 1319, 0.27, 1]] },
      3: { d: 0.88, v: 0.42, t: [[0, 784, 0.12, 0.8], [0.07, 988, 0.12, 0.9], [0.14, 1319, 0.24, 1],
        [0.38, 880, 0.12, 0.8], [0.45, 1109, 0.12, 0.9], [0.52, 1480, 0.35, 1]], r: [[0.5, 6000, 0.35, 0.25]] },
      4: { d: 1.78, v: 0.37, t: [[0, 784, 0.2, 0.7], [0.1, 988, 0.2, 0.75], [0.2, 880, 0.2, 0.8], [0.3, 1109, 0.2, 0.85],
        [0.4, 988, 0.2, 0.9], [0.5, 1319, 0.3, 1], [0.74, 784, 1, 0.55], [0.74, 1175, 1, 0.55], [0.74, 1480, 1, 0.6],
        [0.96, 2349, 0.3, 0.3], [1.08, 1976, 0.3, 0.3], [1.2, 2349, 0.3, 0.28], [1.32, 2960, 0.44, 0.25]],
        r: [[0.2, 5000, 0.5, 0.15], [0.72, 6000, 0.9, 0.35]] },
    },
  },
};

export const LEVELS = { ohne: 1, huelle: 2, toploader: 3, premium: 4 }, FAMILY = "a";
/** @param level "ohne", "huelle", "toploader" oder "premium" @returns Dauer in Sekunden */
export function play(ctx, level, at = ctx.currentTime, out = ctx.destination) {
  const F = FAMILIES[FAMILY], S = F.stufen[LEVELS[level]], t0 = Math.max(at, ctx.currentTime);
  const sum = ctx.createGain();
  sum.gain.value = S.v;
  sum.connect(out);
  // Hüllkurve: weich an, halten, ausklingen, sauber auf null
  const spiele = (src, t, len, g, an, halt) => {
    const h = ctx.createGain(), ende = t + len;
    h.gain.setValueAtTime(0, t);
    h.gain.linearRampToValueAtTime(g, t + an);
    h.gain.setValueAtTime(g, t + an + halt * (len - an));
    h.gain.exponentialRampToValueAtTime(g * 0.002, ende - 0.004);
    h.gain.linearRampToValueAtTime(0, ende);
    src.connect(h).connect(sum);
  };
  const rauschen = (t, hz, len, g, an) => {
    const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * len), ctx.sampleRate), x = buf.getChannelData(0);
    for (let i = 0; i < x.length; i++) x[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter();
    src.buffer = buf; f.type = "bandpass"; f.frequency.value = hz; f.Q.value = 1;
    src.connect(f);
    src.start(t);
    spiele(f, t, len, g, an, 0);
  };
  for (const [t, hz, len, g, von] of S.t) {
    for (const [mal, anteil, aus] of F.teile) {
      const o = ctx.createOscillator(), t1 = t0 + t;
      o.frequency.setValueAtTime((von || hz) * mal, t1);
      if (von) o.frequency.exponentialRampToValueAtTime(hz * mal, t1 + len * 0.4);
      o.start(t1);
      o.stop(t1 + len * aus + 0.01);
      spiele(o, t1, len * aus, g * anteil, F.an, F.halt);
    }
    if (F.klopf) rauschen(t0 + t, F.klopf[0], F.klopf[1], F.klopf[2] * g, 0.002);
  }
  for (const [t, hz, len, g] of S.r || []) rauschen(t0 + t, hz, len, g, len * 0.4);
  return S.d;
}
