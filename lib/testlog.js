// Verlauf und Auswertung für den Testmodus. Ohne Kamera und Oberfläche, damit es sich prüfen lässt.

const LIMIT = 4000;
/** Zeitlicher Ablauf eines Tests, eine Zeile je Ereignis. */
export class TestLog {
  constructor(saved = null, now = () => Date.now()) { this.now = now; this.start = saved?.start ?? now(); this.lines = saved?.lines ?? []; this.dropped = saved?.dropped ?? 0; this.placed = saved?.placed ?? null; }
  add(kind, text) {
    const t = (this.now() - this.start) / 1000, m = Math.floor(t / 60);
    this.lines.push(`${String(m).padStart(2, "0")}:${(t - m * 60).toFixed(1).padStart(4, "0")} ${kind.padEnd(10)} ${text}`);
    if (this.lines.length > LIMIT) { this.lines.shift(); this.dropped++; }
  }
  export() { return { start: this.start, lines: this.lines, dropped: this.dropped, placed: this.placed }; }
}

const middle = list => { const s = [...list].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : null; };
/** Zusammenfassung über alle Scans, der jüngste steht in `items` vorn. @param placed Zahl der eingelegten Karten, falls angegeben */
export function summary(items, name, placed = null) {
  const list = [...items].reverse(), good = list.filter(i => i.card), counts = new Map(), finishes = new Map(), reasons = new Map(), plus = (m, k) => m.set(k, (m.get(k) ?? 0) + 1), text = m => [...m].map(([k, n]) => `${n}× ${k}`).join(", ") || "–";
  for (const i of good) { plus(counts, `${i.card} ${name(i.card)}${i.language ? ` (${i.language})` : ""}`); plus(finishes, i.finish ?? "offen"); }
  for (const i of list) if (i.reason) plus(reasons, i.reason);
  const times = list.map(i => i.total).filter(Number.isFinite), again = [];
  for (let k = 1; k < list.length; k++) if (list[k].card && list[k].card === list[k - 1].card) again.push(`#${k} und #${k + 1} ${name(list[k].card)}`);
  return [
    `Eingelegt ${placed ?? "nicht angegeben"} · gescannt ${list.length} · erkannt ${good.length} · zur Prüfung ${list.length - good.length}${placed != null ? ` · Unterschied ${list.length - placed > 0 ? "+" : ""}${list.length - placed}` : ""}`,
    `Bewertet: richtig ${list.filter(i => i.verdict === "richtig").length}, falsch ${list.filter(i => i.wrong).length}, offen ${list.filter(i => !i.verdict).length}`,
    `Zeit je Karte: mittlere ${middle(times) ?? "–"} ms, längste ${times.length ? Math.max(...times) : "–"} ms · beim ersten Versuch ${list.filter(i => i.attempts === 1).length}`,
    `Ausführungen: ${text(finishes)}`, `Gründe für Prüfung: ${text(reasons)}`, `Gleiche direkt nacheinander: ${again.join(", ") || "keine"}`, `Mehrfach gezählt: ${[...counts].filter(([, n]) => n > 1).map(([k, n]) => `${n}× ${k}`).join(", ") || "keine"}`,
  ];
}
