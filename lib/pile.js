// Zahl über dem Kamerabild: So viele Karten sind aus dem jetzigen Stapel durch. Unsichere zählen mit, damit man mit dem echten Stapel vergleichen kann.

const PAUSE = 2 * 60000;
/** @param items neueste zuerst, `at` ist der Zeitpunkt des Scans @param since Zeitpunkt, zu dem von Hand neu begonnen wurde
 *  @returns Karten seit der letzten Pause von über zwei Minuten. Errechnet aus der gespeicherten Liste, bleibt also auch nach einem Neustart stehen. */
export function pileOf(items, since = "") {
  const from = Date.parse(since) || 0; let n = 0, later = null;
  for (const i of items) { const at = Date.parse(i.at); if (!(at > from) || later != null && later - at > PAUSE) break; n++; later = at; }
  return n;
}
