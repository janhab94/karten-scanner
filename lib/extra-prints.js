// Holo-Ausgaben aus Kollektionen und Boxen, die in der Kartendatenbank fehlen. Aufgenommen ist nur, was Cardmarket und der US-Markt beide genau einmal als Holo führen.
// Preise: öffentliche Preisliste von Cardmarket. Die Werte hier gelten für den Tag in UPDATED. Neuere legt eine tägliche Aufgabe im privaten Speicher ab, siehe useExtraPrices.
const UPDATED = "2027-01-01T02:42:41+01:00";
const PRINTS = {
  "sv01-013": {"name": "Mirage", "idProduct": 691000, "trend": 0.47, "low": 0.02, "avg1": 0.95, "avg7": 0.51, "avg30": 0.49},
  "sv01-036": {"name": "Mirage", "idProduct": 691001, "trend": 0.4, "low": 0.02, "avg1": 0.25, "avg7": 0.41, "avg30": 0.46},
  "sv01-052": {"name": "Mirage", "idProduct": 691002, "trend": 0.5, "low": 0.02, "avg1": 0.32, "avg7": 0.46, "avg30": 0.41},
  "sv01-070": {"name": "Kosmos", "idProduct": 703190, "trend": 0.34, "low": 0.02, "avg1": 0.39, "avg7": 0.28, "avg30": 0.26},
  "sv01-105": {"name": "Mirage", "idProduct": 701132, "trend": 0.22, "low": 0.02, "avg1": 0.44, "avg7": 0.28, "avg30": 0.33},
  "sv01-129": {"name": "Kosmos", "idProduct": 858713, "trend": 0.9, "low": 1, "avg1": 0.68, "avg7": 1.03, "avg30": 1.35},
  "sv02-013": {"name": "Sammelkoffer", "idProduct": 715486, "trend": 0.49, "low": 0.1, "avg1": 0.5, "avg7": 0.43, "avg30": 1.09},
  "sv02-034": {"name": "Sammelkoffer", "idProduct": 715508, "trend": 0.33, "low": 0.02, "avg1": 0.4, "avg7": 0.34, "avg30": 0.79},
  "sv02-050": {"name": "Sammelkoffer", "idProduct": 715525, "trend": 0.79, "low": 0.04, "avg1": 0.19, "avg7": 0.48, "avg30": 0.75},
  "sv02-074": {"name": "Kosmos", "idProduct": 760007, "trend": 0.35, "low": 0.02, "avg1": 0.31, "avg7": 0.4, "avg30": 0.32},
  "sv02-075": {"name": "Kosmos", "idProduct": 760008, "trend": 0.29, "low": 0.02, "avg1": 0.28, "avg7": 0.3, "avg30": 0.25},
  "sv02-106": {"name": "Kosmos", "idProduct": 709537, "trend": 0.21, "low": 0.02, "avg1": 0.33, "avg7": 0.25, "avg30": 0.22},
  "sv02-107": {"name": "Kosmos", "idProduct": 709538, "trend": 0.24, "low": 0.02, "avg1": 0.37, "avg7": 0.28, "avg30": 0.31},
  "sv02-142": {"name": "Kosmos", "idProduct": 759872, "trend": 0.17, "low": 0.02, "avg1": 0.22, "avg7": 0.21, "avg30": 0.17},
  "sv02-167": {"name": "Kosmos", "idProduct": 760006, "trend": 0.48, "low": 0.02, "avg1": 0.57, "avg7": 0.55, "avg30": 0.57},
  "sv02-185": {"name": "Kosmos", "idProduct": 751835, "trend": 0.36, "low": 0.02, "avg1": 0.11, "avg7": 0.21, "avg30": 0.27},
  "sv03.5-063": {"name": "Kosmos", "idProduct": 720396, "trend": 0.49, "low": 0.02, "avg1": 0.51, "avg7": 0.62, "avg30": 0.49},
  "sv03.5-064": {"name": "Kosmos", "idProduct": 720397, "trend": 0.42, "low": 0.02, "avg1": 0.48, "avg7": 0.41, "avg30": 0.45},
  "sv03.5-125": {"name": "Kosmos", "idProduct": 720395, "trend": 0.33, "low": 0.02, "avg1": 0.39, "avg7": 0.36, "avg30": 0.32},
  "sv04-026": {"name": "Kosmos", "idProduct": 766669, "trend": 0.42, "low": 0.02, "avg1": 0.75, "avg7": 0.41, "avg30": 0.48},
  "sv04-159": {"name": "Sonderauflage", "idProduct": 743889, "trend": 0.33, "low": 0.02, "avg1": 0.5, "avg7": 0.28, "avg30": 0.34},
  "sv04-164": {"name": "Kosmos", "idProduct": 743890, "trend": 0.34, "low": 0.02, "avg1": 0.3, "avg7": 0.34, "avg30": 0.24},
  "swsh3-49": {"name": "Adventskalender", "idProduct": 672382, "trend": 0.33, "low": 0.02, "avg1": 0.6, "avg7": 0.43, "avg30": 0.1}
};
let fresh = null; /** zählt hoch, sobald neue Preise gelten */ export let revision = 0;
export const extraPrint = id => { const p = Object.hasOwn(PRINTS, id ?? "") ? PRINTS[id] : null; if (!p) return null; const { name, ...market } = p; return { name, market: { ...market, ...fresh?.prices[id], updated: fresh?.prices[id] ? fresh.updated : UPDATED, unit: "EUR" } }; };
/** Übernimmt die Preise des Tages aus dem privaten Speicher: { updated, prices: { Karte: { idProduct, trend, low, avg1, avg7, avg30 } } }.
 *  Ältere Stände, fremde Produkte und alles, was kein Preis ist, bleiben draußen. Dann gilt weiter der letzte bekannte Preis mit seinem Datum. */
export function useExtraPrices(data) {
  const time = Date.parse(data?.updated); if (!(time > Date.parse(fresh?.updated ?? UPDATED)) || time > Date.now() + 864e5) return false;
  const prices = {};
  for (const [id, p] of Object.entries(data.prices ?? {})) if (Object.hasOwn(PRINTS, id) && p?.idProduct === PRINTS[id].idProduct && p.trend > 0) prices[id] = Object.fromEntries(["trend", "low", "avg1", "avg7", "avg30"].map(k => [k, typeof p[k] === "number" && p[k] > 0 ? p[k] : null]));
  if (!Object.keys(prices).length) return false;
  fresh = { updated: data.updated, prices }; revision++; return true;
}
