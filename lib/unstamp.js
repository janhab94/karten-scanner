// Die Datenbank hat je Karte nur ein Bild. Bei den ersten englischen Sets trägt es fast immer den Stempel „Edition 1“.
// Für ein Exemplar ohne Stempel wird er deshalb aus dem Bild herausgerechnet. Geprüft an allen 940 Bildern dieser Sets.

/** Je Set und Nummer die linke obere Ecke des Stempels bei 500 Punkten Kartenbreite, vier Byte je Karte; 0 = kein Stempel im Bild. */
const FOUND = {
  base1: "ABUBcgAVAXAAFAFwABYBcQAVAXEAFgFwABUBcgAVAXAAEwFwABYBcQAXAXEAFQFwABUBcgATAXEAFQFvABQBbgAXAW8AFAFvABUBcAAWAW8AFQFxABUBcQAUAW8AFwFxABYBcAATAW4AFQFyABcBcQAVAW8AFQFwABQBcAATAXEAFQFwABMBcAATAXEAFAFwABcBcAAVAXEAFQFxABYBcQAVAXAAFgFxABUBcQAWAXAAFgFwABUBcAAVAW8AFwFzABYBcgAVAW8AFAFxABYBcQAXAXEAFAFvABYBbgAWAW8AFwFxABYBcAAWAW8AFgFwABYBbwAWAXEAFwFwABcBcAAVAXAAFgFwABYBcAAVAW8AFwFxAFICbQBPAmsAUwJrAFICagBSAmwAUwJsAFICagBTAmwATwJrAFICbABSAmoAUwJqAFICawBQAmoAUQJsAFICagBSAmoAUQJqAFECawBSAmoAUQJtAFECawBQAmoATwJrAFACawBQAmwBoQApAaAAKwGhACsBoAAnAZwAKgGhACoBoAAo",
  base2: "ABABbgARAW4AEAFvABEBbQARAW8AEAFuABABbQAPAXAADwFwABABbwARAW4ADwFwABABcAARAXAAEAFuAA8BbwARAXEAEQFvAA4BbwAQAXAAEQFuABABbwAQAW8AEgFwABABbgARAXAAEAFwAA8BbgAPAXAAEAFwAA4BbgAQAW8ADQFvAAwBbgAQAXAADwFvAA4BbgAQAXAADwFxAA0BbwAPAXAAEAFwAA4BbwAPAXAADwFvAA8BcQAQAW8ADgFwAA8BbwAQAXAAEQFwAA8BbwAQAW8AEAFuAA4BbgAQAXAAEAFvABEBbwAPAW4AEAFvABABbgAPAW8AEAFvAE4CaQ==",
  base3: "AA4BcAANAW8ADQFvAA8BbwAOAW8ADQFxAA8BbwANAXAADwFuAAwBbwAOAW0ADgFuAA0BbwAOAW4ADwFsAA4BcQAOAW8ADgFwABABcAAOAXAADQFvAA8BcQAQAXAADwFvAA4BcAAPAXAADQFwAA8BcgAPAXEADQFwABABcAAQAXAADAFxABABbwAQAW4ADwFuABABcAAPAW8ADwFwAA4BbgAPAW8ADgFvABEBcAAOAW8ADwFuAA8BcQAPAXEADQFuABABcAAMAW8ADwFwABABcAAQAW8AEAFvAA8BbwARAXEADgFvAE8CawBRAmsATQJuAE4CbQBPAmw=",
  base5: "AA8BcAAQAW8ADgFuABABcAARAW0AEQFvABEBcQARAXAADwFvABABbwAQAXAADwFuABEBcAAPAW8ATgJpAE4CawGeACgAEAFwABABbwAQAW4ADwFxABABcQAQAW8AEQFvABIBcAAQAXAAEQFvABIBbwARAW4AEAFxABABcAAQAW8AEgFuABABbwAOAW4AEQFxABEBbgAQAW4AEAFvABIBbgARAW4AEgFuABEBbgARAXAAEAFvABEBbwAQAW4AEAFuABIBbgAQAW4AEAFvABABbwAQAW4ADwFuABABbwARAW4AEAFuABEBbwARAW0ADwFtABABbwARAW8AEQFuABABbgAQAW8AEQFuABABbwASAXAAEQFuABEBbwBSAmwATgJpAE8CagBPAmkAUAJqAFACagBQAmkATQJqAFECagGeACgBmwAoAZ4AKAAPAW4=",
  gym1: "ABIBbwATAW4ADwFtABABbwARAW4AEQFuABEBbwARAW8AEAFuABEBcAAQAW4ADwFuAA8BbwARAW4ATgJpAFACbQBRAmoATgJqAE8CaQARAXAAEgFvABEBcAASAXAAEgFvAA8BcAASAW4AEQFuABQBbwARAXEAEAFvAA8BbgARAW8AEQFvABABcAAPAW8AEgFvABABbwARAW8AEAFvABABbwARAW8AEQFuABABbgASAXAAEQFuABABbwAQAW8AEAFvABEBbwAQAXAAEQFvAA8BbgAQAW8AEAFvAA8BbwAQAW8AEgFwABEBbwARAW8AEAFvABMBcAASAXAAEgFvABEBcAAQAXEAEgFxABEBcAASAXAAEQFwABIBcAASAW8AEQFwABEBbwAPAXIAEQFvABABbgAQAXAAEgFwABEBcAARAXAADwFvABEBbwARAXAAEgFwABEBbgARAXEAEQFwABEBcAARAXEAEQFvABEBbgAQAXAAEgFvABEBbwAPAXEAEQFvAE0CagBQAmwAUAJrAE4CagBPAmwAUAJqAE8CagBRAmsAUAJqAE8CaQBRAmoAUAJrAFECawBRAmwAUAJpAE8CaQBRAmoATwJpAE8CZwBQAmoAUAJrAFACawBPAmsAUQJrAE8CaABPAmsAUgJqAE4CagBQAm0AUAJsAZ4AKQGfACgBngApAZsAKQGeACcBnwAp",
  gym2: "ABEBcAASAXAADwFwABIBbwATAXAADwFuABABcAAPAXAAEQFwABABcAAQAW8AEQFvABEBcAARATgAEAFuABIBcQBPAmoATwJqAFACaABRAmsAEAFwABIBcQATAXAAEQFvABQBcAAUAXEAEwFvABEBcAARAW8AEAFvAA8BbgARAW4AEAFwAA8BcAAQAW8AEAFvABEBcQAPAW4AEAFuABIBcAAQAW8ADwFvABABbwAQAW8AEQFvABEBbwAPAW4AEAFuAA8BbwARAXAADwFvABABcAASAW4ADgFuAA8BbwAOAW8AEgFvABABbwARAW8AEAFuABIBbwASAXAAEQFvABABbgAQAW8ADgFuABIBbwARAW8AEQFvAA8BbgAPAW8AEAFvABABcAAQAXEAEAFuAA8BbwAQAXEAEQFwABIBbwASAW8AEAFvAA8BbwAQAW8AEAFwAA8BbwAQAW8ADwFuAA8BbwAPAW8AEAFvABABcAARAXAADwFvAA8BcAAQAW4ADwFwABEBbwARAW8ADgFwAFACagBRAmoATwJqAFECbQBRAmoAUQJrAFACawAAAAAATwJqAFACawBQAmsATwJqAFECagBRAmkATQJqAFACagBRAmsAUAJpAE8CaQBPAmsATQJqAE0CbQBQAmsATwJoAFICagBRAmkATwJqAZ8AKwGcACkBnAArAZ0AKwGcACsBnAAr",
  neo1: "ABEBbgAQAW4AEQFuABIBbgASAW8AEgFwABQBbwATAW4AEgFvABEBbwARAW8ADwFvABMBcQASAW4ADwFuABQBbgASAW8AEQFuAZ0AJwARAXAAEAFuABQBcQARAXAAFAFxABABcAARAW4AEgFvABMBbgATAW8AEQFvABIBcAARAW8AEgFvABMBbwATAW8AEgFvABEBbwARAW4AEQFtABIBbgAQAW8AEQFuABIBbwASAW8AEwFvABIBbwATAW8AEgFuABIBbgASAW0AEAFuABEBbgAPAW8ADgFuAA8BcAAPAW8AEAFuAA8BcAAQAW4ADwFvABABcAAOAW8ADwFwABABcAARAW8AEAFwAA8BbwARAW8ADwFvAA8BcAAQAXAADwFvABIBcQAPAW8AEQFvAA8BbwAQAW8ADwFuAA4BcAARAW8ADwFuAAwBcABPAmcATgJpAE8CaABQAmgAUAJoAE8CaQBSAmwAUAJpAFACaABRAmkAUAJoAE8CaQBQAmgAUQJoAE8CaABRAmgATgJqAFACagBPAmoATgJpAE8CaQGbACsBmwArAZsAKQGeACgBnAApAZsAKQGaACoBnAAp",
  neo2: "ABEBbwASAW4AEQFvABMBcQATAW8AEAFuABEBbwASAXAAEwFvABIBbwASAW4AEgFwABMBcAASAW8AEQFuABIBcAAUAXAAEgFvABEBcAARAXAAEgFwABMBcQATAW8AEQFvABABbwARAW8AEQFwABIBcQASAW4AEgFvABMBcAASAW8AEwFwABIBbwATAW8AEQFwABEBcAARAW8AEwFvABMBcAAUAW8AEgFuABMBbgAUAW8AEQFvABQBcQATAXAAFAFuABIBbgAUAXAAEQFuABEBbgAVAXAAEgFuABMBbgASAW8AEgFtABIBbwAUAW8AEgFuABIBcAASAW8AEQFvABIBbwAPAW0AEgFuABEBbgATAW4AEQFuABIBbgARAW4AUAJoAFQCagBSAmoAUAJo",
  neo3: "ABEBbwASAW4AEgFwABIBcAAQAW4AEAFuABEBbwAQAW8AEwFvABABcAAQAW8AEQFuABABbwARAW8AEQFuABIBcAASAW8AEgFvABIBcAASAW8AEwFxABIBbwARAW8AEgFuABIBbwATAXAAEgFvABIBbgASAXEAEgFvABABbwARAW8AEgFuABIBbwARAW4AEwFwABMBbwARAW8AEwFvABIBbwATAW8AEgFvABIBbwARAW8AEgFvABIBbwASAXAAEwFxABIBcAATAXEAEQFvABIBcAASAXAAEQFvABIBbgASAXAAEwFvABMBbwASAXAAUAJqAAAAAABRAmsAUgJqAE8CagARAW4AEQFv",
  neo4: "AA8BbgARAXAADwFwAA8BbgAQAXIAEAFvABEBbgASAW8AEQFvABEBbwARAW8AEgFvABIBcQAQAXAAEgFwAZsAKgASAXAAEQFyABIBcQASAW8AEgFwABMBcAARAXAAEgFwAA8BcQARAXEAEwFwABMBbwATAXEAEwFwABIBcAAQAW8AEAFwABEBcAAQAW4AEQFxABEBbQASAW8AEgFvABEBcQAQAW8AEAFwABMBcgARAXEAEAFwABABcQASAXAAEQFuABEBcQARAXAAEAFwABMBcgARAXAAEgFwABMBcAARAXAAEQFvABMBbwAPAXAAEAFwABIBcQARAXEAEwFwABIBcgATAXAAEwFwABMBcQASAXEAEwFwABMBcAATAXAAEgFxABMBcQASAXAAEgFwABMBcQATAXAAEQFwABEBcQATAXAAEwFwABIBcgAUAXEAEQFwABABbwARAXAAEQFwABEBcQARAXAAEgFxABEBcABTAmkAUQJsAFECagBRAmsAUAJqAFECbABTAmsAUgJtAFICbABRAmsAUgJsAFECbABRAmoAUQJrABEBbgASAW8AEQFwABEBcAAQAXEAEAFuABIBcAASAXI=",
};
/** Dasselbe für die deutschen Bilder: Von dreien dieser Sets gibt es alle 209, gut die Hälfte trägt den Stempel. */
const GERMAN = {
  base2: "ABUBbgAXAW4AFwFtABgBagAXAW4AAAAAABgBcAAAAAAAFwFwABgBbQAUAW0AFwFwAAAAAAAWAW8AAAAAAAAAAAAUAW4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAATAW4AEQFnAAAAAAAAAAAAAAAAAAAAAAAXAW8AAAAAABUBZgAAAAAAEwFwAAAAAAAAAAAAGQFwAAAAAAAZAW8AEQFvAAAAAAAWAW4AAAAAAAAAAAAXAXAAAAAAAAAAAAAAAAAAFQFuAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFgFvAAAAAAAAAAAAAAAAAAAAAA==",
  base3: "ABUBbQAVAW4AFQFyABMBcAAWAW8AFwFuABQBbwATAXEAFwFyABIBcgATAXAAFgFvABYBbgAWAWwAFgFsABcBbQAZAWwAFwFvAAAAAAAOAW0AFgFrABcBawAAAAAAFwFuABUBagAAAAAAHAFvABkBbAAAAAAAFwFtABUBbgAWAWsAFwFyABUBcAAWAWoAAAAAABYBbQAaAWwAAAAAABUBcAAAAAAAFwFvABYBbgAVAWwAFwFxABYBcQAXAXQAGAFwABUBbgAVAXEAFQFwABYBcgATAXAAFQFxABQBcAAUAXIAFwFwAFMCXQBVAmEAVAJgAFICXgBRAl8=",
  base5: "ABUBaQAAAAAAFwFtABgBbAAWAW0ADgFuABcBbAAZAXAAEAFxABABbwAWAWkAFQFqABgBbQAXAWwAAAAAAFYCXgGVADQAFwFtAAAAAAAUAXAAFAFuABQBcAASAXQAAAAAABUBcAAYAXEAFAFyAAAAAAAUAXMAAAAAABUBcgAQAW8ADwFxABEBcAAQAW8ADwFxAA0BcAAPAW8AAAAAAA8BcAAMAXAADQFuAAAAAAAYAW8AEAFyAA8BcQAUAXQADwFyAAAAAAAAAAAAAAAAAAAAAAAAAAAADgFxABIBcgAWAW0AFgF0ABQBdAAAAAAAFQF2AAAAAAAWAXIAEAF2ABIBcQARAXEAFQF1AAAAAAAQAW8AEAFxAAAAAABUAmEAUQJfAE4CZwBRAmcAAAAAAFECZwBQAmkAUAJmAFECZwAAAAABnAAsAZsANgAYAW0=",
};
/** Lage des Stempels im Katalogbild dieser Karte als [x, y] bei 500 Punkten Breite, null ohne Stempel. */
export function stampInPicture(id, german = false) {
  const [, set, n] = id.match(/^([a-z]+[0-9])-0*([0-9]+)$/) ?? [], data = (german ? GERMAN : FOUND)[set]; if (!data) return null;
  const b = atob(data).slice(n * 4 - 4, n * 4), v = [...b].map(c => c.charCodeAt(0)); if (v.length < 4) return null;
  const x = v[0] * 256 + v[1], y = v[2] * 256 + v[3]; return x || y ? [x, y] : null;
}

const median = list => { const s = Float32Array.from(list).sort(); return s[s.length >> 1] ?? 0; };
/** Ausschnitt rund um den Stempel als [x, y, Breite, Höhe] in Bildpunkten */
export function stampArea([x, y], width) { const f = width / 500, p = 9 * f; return [x * f - p, y * f - p, 44 * f + 2 * p, 40 * f + 2 * p].map(Math.round); }
/** Entfernt den Stempel aus dem Ausschnitt von `stampArea`. Ersetzt werden nur die schwarzen Druckpunkte, gefüllt wird mit dem Untergrund daneben. */
export function unstamp({ data, width: w, height: h }) {
  const n = w * h, u = 62 / w, light = new Float32Array(n), ink = new Uint8Array(n), good = new Uint8Array(n), far = new Float32Array(n), dx = i => (i % w + 0.5) * u - 31, dy = i => ((i / w | 0) + 0.5) * u - 27;
  for (let i = 0; i < n; i++) { light[i] = (data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2]) / 3; far[i] = Math.hypot(dx(i), dy(i)); }
  const free = []; for (let i = 0; i < n; i++) { const d = far[i], a = dx(i), b = dy(i); if (d > 13.5 && d < 22 && b > 3 && b < 10 && a < 17 && a > -20 || d > 24 && d < 28 && b < -4 && Math.abs(a) < 14) free.push(i); }
  const base = [0, 1, 2].map(k => median(free.map(i => data[i * 4 + k]))), ground = median(free.map(i => light[i])), spread = Math.min(12, Math.max(4, median(free.map(i => Math.abs(light[i] - ground))))), limit = ground - Math.max(10, 1.6 * spread);
  for (let i = 0; i < n; i++) if (far[i] < 10.2 || far[i] < 13.5 && dy(i) < 8.6 && light[i] < limit || far[i] < 24.5 && dy(i) < 6 && dx(i) > -21.5 && dx(i) < 23 && light[i] < limit) ink[i] = 1;
  for (let round = ground > 70 ? 2 : 1; round; round--) { const old = ink.slice(); for (let i = 0; i < n; i++) { const x = i % w; if (!old[i] && far[i] < 25.4 && dy(i) < 9.4 && dx(i) > -21.8 && (x && old[i - 1] || x < w - 1 && old[i + 1] || old[i - w] || old[i + w])) ink[i] = 1; } }
  const grain = [];
  for (const wide of [1, 2, 3]) { // bunter Untergrund braucht mehr Spielraum
    if (grain.length >= 12) break;
    for (let i = 0; i < n; i++) if (!ink[i] && Math.hypot(data[i * 4] - base[0], data[i * 4 + 1] - base[1], data[i * 4 + 2] - base[2]) < wide * Math.max(24, 3.5 * spread)) { good[i] = 1; if (far[i] < 28 && Math.abs(light[i] - ground) < wide * 1.2 * spread) grain.push(light[i] - ground); }
  }
  if (grain.length < 12) { grain.length = 0; grain.push(0); for (let i = 0; i < n; i++) if (!ink[i] && far[i] < 27 && dy(i) > -15 && dy(i) < 9 && dx(i) > -20) good[i] = 1; }
  // Von außen nach innen: jeder Punkt wird der Mittelwert seiner schon bekannten Nachbarn, danach wird geglättet
  const color = Float32Array.from({ length: n * 3 }, (_, i) => data[(i / 3 | 0) * 4 + i % 3]), known = good.slice(); let open = []; for (let i = 0; i < n; i++) if (ink[i]) open.push(i);
  const mean = (i, set) => { let c = 0, r = 0, g = 0, b = 0; for (const j of [i - w - 1, i - w, i - w + 1, i - 1, i + 1, i + w - 1, i + w, i + w + 1]) if (j >= 0 && j < n && Math.abs(j % w - i % w) < 2 && set[j]) { c++; r += color[j * 3]; g += color[j * 3 + 1]; b += color[j * 3 + 2]; } return c ? [r / c, g / c, b / c] : null; };
  const all = open;
  let relaxed = false; // sehr bunter Untergrund: dann zählt jeder Punkt außerhalb des Stempels
  while (open.length) { const next = [], done = []; for (const i of open) { const m = mean(i, known); if (m) done.push([i, m]); else next.push(i); } if (!done.length) { if (relaxed) return false; relaxed = true; for (let i = 0; i < n; i++) if (!ink[i]) known[i] = 1; continue; } for (const [i, m] of done) { color.set(m, i * 3); known[i] = 1; } open = next; }
  for (let round = 0; round < 12; round++) for (const i of all) { const m = mean(i, known); if (m) color.set(m, i * 3); }
  const middle = median(grain); let seed = 7; for (const i of all) { seed = seed * 16807 % 2147483647; const g = (grain[seed % grain.length] - middle) * 0.35; for (let k = 0; k < 3; k++) data[i * 4 + k] = Math.max(0, Math.min(255, color[i * 3 + k] + g)); }
  return true;
}

/** Das Katalogbild der gewöhnlichen Energien stammt von einer seltenen Holo-Karte. Set-Zeichen, Nummer und Jahr stehen auf der gewöhnlichen nicht. Jede Zeile übernimmt die Farbe von einer freien Stelle daneben. */
export function unnumber({ data, width: w }) {
  const f = w / 600;
  for (const [x0, x1, y0, y1, from] of [[34, 178, 769, 803, 300], [182, 216, 804, 819, 150]])
    for (let y = Math.round(y0 * f); y < Math.round(y1 * f); y++) for (let x = Math.round(x0 * f); x < Math.round(x1 * f); x++) { const p = (y * w + x) * 4, q = (y * w + Math.round((from + (x / f % 17)) * f)) * 4; for (let k = 0; k < 3; k++) data[p + k] = data[q + k]; }
}
/** Was am Katalogbild geändert werden muss, damit es zum Exemplar passt: "stempel", "nummer" oder "" */
export function repairOf(id, bare, german = false) { return id.startsWith("energie-") ? "nummer" : bare && stampInPicture(id, german) ? "stempel" : ""; }

let sheet = null; const done = new Map();
/** Passt ein geladenes Bild an und liefert seine neue Adresse, null, wenn es nicht geht. Dieselbe Zeichenfläche für alle, iOS gibt den Speicher alter spät frei. */
export function repair(img, id, kind, german = false) {
  const name = `${kind}|${img.src}`; if (done.has(name)) return done.get(name);
  try {
    sheet ??= document.createElement("canvas"); const w = sheet.width = img.naturalWidth, h = sheet.height = img.naturalHeight, x = sheet.getContext("2d", { willReadFrequently: true }); x.drawImage(img, 0, 0);
    if (kind === "nummer") { const d = x.getImageData(0, 0, w, h); unnumber(d); x.putImageData(d, 0, 0); }
    else { const a = stampArea(stampInPicture(id, german), w), d = x.getImageData(...a); if (!unstamp(d)) return null; x.putImageData(d, a[0], a[1]); }
    const url = sheet.toDataURL("image/jpeg", 0.92); done.set(name, url); if (done.size > 150) done.delete(done.keys().next().value);
    return url;
  } catch { return null; }
}
