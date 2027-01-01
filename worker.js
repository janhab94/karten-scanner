// Hintergrundprozess: lädt die Texterkennung und liest Karten, damit die Kameravorschau flüssig bleibt.
import { AROUND } from "./lib/archive.js";
import { stampOf } from "./lib/stamp.js";
import { jubileeOf } from "./lib/jubilee.js";
import * as ort from "./vendor/ort.wasm.min.mjs";
import { parse } from "./lib/text.js";
import { CardReader } from "./lib/ocr.js";
import { Looks } from "./lib/looks.js";
import { SymbolNet } from "./lib/symbol.js";
import { meter } from "./lib/light.js";
import { CROP, EDGE, measure, glitter } from "./lib/shine.js";
import { EdgeNet } from "./lib/edgenet.js";
import { SignNet } from "./lib/setsign.js";
import { homography, warp } from "./lib/vision.js";

let edge, sign, reader, looks, symbol, last = null, scene = null;

async function load(url, done) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: Fehler ${response.status}`);
  const chunks = [], stream = response.body.getReader();
  let size = 0;
  for (;;) {
    const { done: end, value } = await stream.read();
    if (end) break;
    chunks.push(value); size += value.length; done(size);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const c of chunks) { bytes.set(c, offset); offset += c.length; }
  return bytes;
}

/** Verkleinert mit Mittelung über alle Bildpunkte. */
function shrink({ data, width, height }, target) {
  const n = Math.max(1, Math.round(width / target)), w = width / n | 0, h = height / n | 0, out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o += 4) {
    let r = 0, g = 0, b = 0;
    for (let j = 0; j < n; j++) for (let i = 0, p = ((y * n + j) * width + x * n) * 4; i < n; i++, p += 4) { r += data[p]; g += data[p + 1]; b += data[p + 2]; }
    out[o] = r / (n * n); out[o + 1] = g / (n * n); out[o + 2] = b / (n * n); out[o + 3] = 255;
  }
  return { data: out, width: w, height: h };
}

function compare(image, small, places) {
  const f = small.width / image.width, scaled = places.map(q => q.map(p => p.map(v => v * f)));
  const { scores, place } = looks.locate(small, scaled);
  return { scores, place, types: Float32Array.of(...looks.energies(small, scaled[place]), ...symbol.read(small, scaled[place])) };
}

/** Verkleinert ein Viereck um seine Mitte und schiebt es, beides in Anteilen seiner Größe. */
const scaledQuad = (quad, zoom, dx = 0, dy = 0) => { const [a, b, , d] = quad, cx = quad.reduce((s, p) => s + p[0], 0) / 4, cy = quad.reduce((s, p) => s + p[1], 0) / 4; return quad.map(([x, y]) => [cx + (x - cx) * zoom + dx * (b[0] - a[0]) + dy * (d[0] - a[0]), cy + (y - cy) * zoom + dx * (b[1] - a[1]) + dy * (d[1] - a[1])]); };
/** Wie sicher an dieser Stelle eine Karte liegt: Ähnlichkeit zum besten Katalogbild, oder Symbol und Bild nennen dieselbe Basis-Energie. */
function certainty({ scores, types }) {
  const net = types.slice(18), type = net.indexOf(Math.max(...net)), looks = types.slice(9, 18);
  return Math.max(scores.reduce((a, b) => Math.max(a, b), -1), net[type] >= 0.85 && looks.indexOf(Math.max(...looks)) === type ? Math.min(net[type], looks[type]) : -1);
}

async function init({ threads, sizes }) {
  ort.env.wasm.wasmPaths = new URL("./vendor/", import.meta.url).href;
  ort.env.wasm.numThreads = threads;
  const loaded = { det: 0, rec: 0 }, total = sizes.det + sizes.rec;
  const progress = name => size => { loaded[name] = size; postMessage({ type: "progress", value: Math.min(1, (loaded.det + loaded.rec) / total) }); };
  // Kanten und Set-Symbol helfen nur mit. Lädt eines dieser Netze nicht, scannt die App ohne es weiter.
  const small = ["edge", "side", "setsign"].map(name => fetch(`./data/${name}.onnx`).then(async r => r.ok ? new Uint8Array(await r.arrayBuffer()) : null).catch(() => null));
  const [det, rec, characters, looksData, symbolData] = await Promise.all([load("./models/det.onnx", progress("det")), load("./models/rec.onnx", progress("rec")), fetch("./models/characters.txt").then(r => r.text()), fetch("./data/looks.bin").then(r => { if (!r.ok) throw new Error(`Bildvergleich: Fehler ${r.status}`); return r.arrayBuffer(); }), fetch("./data/symbol.bin").then(r => { if (!r.ok) throw new Error(`Energiesymbol: Fehler ${r.status}`); return r.arrayBuffer(); })]);
  looks = new Looks(looksData); symbol = new SymbolNet(symbolData);
  postMessage({ type: "progress", value: 1 });
  const options = { executionProviders: ["wasm"], graphOptimizationLevel: "all" };
  const net = async i => { const bytes = await small[i]; if (!bytes) throw new Error("Netz fehlt"); return ort.InferenceSession.create(bytes, options); }, optional = async make => { try { return await make(); } catch (error) { console.warn(error); return null; } };
  edge = await optional(async () => new EdgeNet(ort, await net(0), await net(1))); sign = await optional(async () => new SignNet(ort, await net(2)));
  reader = new CardReader(ort, await ort.InferenceSession.create(det, options), await ort.InferenceSession.create(rec, options), characters.split("\n"));
}

let hurry = 0; // diese Aufnahme soll sich kurz fassen, die nächste Karte wartet schon
const breather = () => new Promise(resolve => setTimeout(resolve)); // lässt so eine Nachricht durch
/** Kartenfoto fürs Archiv: etwas größer als die Karte, damit Rand und Ecken drauf sind, und so fein, dass Nummer und Jahr lesbar bleiben. */
const PHOTO = [1000, 1380];
async function picture(name, image, quad) {
  try {
    const w = warp(image, homography(quad), [-AROUND, -AROUND, 1 + AROUND, 1 + AROUND], ...PHOTO), c = new OffscreenCanvas(...PHOTO); c.getContext("2d").putImageData(new ImageData(w.data, ...PHOTO), 0, 0);
    postMessage({ type: "photo", id: -1, name, blob: await c.convertToBlob({ type: "image/jpeg", quality: 0.72 }) });
  } catch { /* ältere Geräte: dann ohne Foto */ }
}

onmessage = async ({ data }) => {
  if (data.type === "hurry") { hurry = data.id; return; }
  try {
    if (data.type === "init") { await init(data); postMessage({ type: "ready" }); return; }
    if (data.type === "crop") { // Ausschnitt der zuletzt gelesenen Karte für den Vergleich mit dem Originalbild
      let exact = null, thumb = null, fit = null;
      if (last && data.row != null) { // Karte ist erkannt: Lage am Katalogbild nachrücken, falls die Kante nicht klar war
        const { small } = last, f = small.width / last.image.width, r = looks.refine(small, last.quad.map(p => p.map(v => v * f)), data.row);
        fit = [r.before, r.score];
        if (r.score >= 0.75 && r.score > r.before + 0.02) { exact = last.quad = r.quad.map(p => p.map(v => v / f)); thumb = warp(last.image, homography(exact), [0, 0, 1, 1], 189, 264).data.buffer; }
      }
      const c = last && warp(last.image, homography(last.quad), [-EDGE, -EDGE, 1 + EDGE, 1 + EDGE], ...CROP);
      const stamp = last && data.stamp ? stampOf(last.image, last.quad, data.stamp) : null; // Stempel der 1. Auflage, in voller Auflösung
      postMessage({ type: "crop", id: data.id, crop: c, quad: exact, place: last?.quad ?? null, thumb, fit, stamp }, c ? [c.data.buffer] : []);
      if (last && data.photo) await picture(data.photo, last.image, last.quad); return;
    }
    if (data.type === "learn") { looks.learn(data.list); postMessage({ type: "learn", id: data.id }); return; }
    if (data.type === "shine") { const result = measure(data.crop, data.reference, data.extra); if (result) delete result.print; postMessage({ type: "shine", id: data.id, result }); return; }
    if (data.type === "lamp") { // zweite Aufnahme mit (oder ohne) Lampe, an derselben Stelle ausgeschnitten
      const second = warp({ data: new Uint8ClampedArray(data.buffer), width: data.width, height: data.height }, homography(data.quad), [-EDGE, -EDGE, 1 + EDGE, 1 + EDGE], ...CROP);
      postMessage({ type: "lamp", id: data.id, result: data.swap ? glitter(second, data.crop) : glitter(data.crop, second), second }, [second.data.buffer]);
      if (data.photo) await picture(data.photo, { data: new Uint8ClampedArray(data.buffer), width: data.width, height: data.height }, data.quad); return;
    }
    if (data.type === "locate") { // Karte im ganzen Kamerabild suchen: erst das Bild merken …
      scene = { data: new Uint8ClampedArray(data.buffer), width: data.width, height: data.height };
      postMessage({ type: "locate", id: data.id }); return;
    }
    if (data.type === "probe") { // … dann nachsehen, ob dort wirklich eine Karte zu lesen ist
      const lines = await (data.exact ? reader.read(scene, data.quad) : reader.readLoose(scene, data.quad)); postMessage({ type: "probe", id: data.id, lines, extent: reader.extent }); return;
    }
    if (data.type === "align") { // … und die Lage am Katalogbild genau einstellen
      const small = shrink(scene, 450), f = small.width / scene.width, r = looks.refine(small, data.quad.map(p => p.map(v => v * f)), data.rows);
      postMessage({ type: "align", id: data.id, score: r.score, row: r.row, quad: r.quad.map(p => p.map(v => v / f)) }); return;
    }
    if (data.type === "search") { // liegt neben dem Rahmen eine Karte? Vom Rahmen aus ringsum mit dem Kantennetz suchen
      const image = { data: new Uint8ClampedArray(data.buffer), width: data.width, height: data.height }, small = shrink(image, 400), f = small.width / image.width; let best = null;
      const steps = [0, 0.25, -0.25, 0.5, -0.5], starts = [1.2, 0.8].flatMap(zoom => steps.flatMap(dy => steps.map(dx => ({ zoom, dx, dy })))).sort((a, b) => a.dx ** 2 + a.dy ** 2 - b.dx ** 2 - b.dy ** 2);
      for (const { zoom, dx, dy } of edge ? starts : []) {
        const start = scaledQuad(data.quad, zoom, dx, dy); if (start.some(([x, y]) => x < -0.15 * image.width || y < -0.15 * image.height || x > 1.15 * image.width || y > 1.15 * image.height)) continue;
        // Erst grob: Eine Karte kommt so schon auf mindestens 0,8, ein leeres Fach nicht über 0,6.
        const rough = (await edge.rough(small, start.map(p => p.map(v => v * f)))).map(p => p.map(v => v / f)), sure = certainty(compare(image, small, [rough]));
        if (!best || sure > best.sure) best = { quad: rough, sure };
        if (best.sure >= 0.8) break;
      }
      if (best?.sure >= 0.8) { const e = await edge.find(image, small, [best.quad]).catch(() => null); if (e?.doubt < 5 && certainty(compare(image, small, [e.quad])) >= 0.6) best.quad = e.quad; }
      postMessage({ type: "search", id: data.id, quad: best?.sure >= 0.8 ? best.quad : null, sure: best?.sure ?? null }); return;
    }
    const start = performance.now(), image = { data: new Uint8ClampedArray(data.buffer), width: data.width, height: data.height };
    // Mehrere mögliche Lagen vergleichen; es zählt die, bei der eine Katalogkarte am besten passt.
    const small = shrink(image, 330); let { scores, place, types } = compare(image, small, data.places), quad = data.places[place], moved = null;
    // Keine Kante gefunden, die Lage ist nur der eingezeichnete Rahmen: Von etwas weiter innen aus findet das Kantennetz auch eine Karte, die ihn nicht füllt.
    if (data.guess && edge) {
      const e = await edge.find(image, small, [scaledQuad(quad, 0.85), scaledQuad(quad, 0.7)]).catch(() => null);
      if (e?.doubt < 5) { const there = compare(image, small, [e.quad]); if (certainty(there) > certainty({ scores, types }) + 0.03) { ({ scores, types } = there); quad = e.quad; moved = e; } }
    }
    // Beim zweiten Blick, wenn das Bild schon klar ist: Lage der obersten Karte am Katalogbild bestimmen und nur sie lesen.
    // Sonst liefert ein schiefer Stapel die Nummer der Karte darunter.
    let fitted = null;
    if (data.exact) {
      let row = 0; for (let i = 1; i < scores.length; i++) if (scores[i] > scores[row]) row = i;
      if (scores[row] >= 0.75) { const f = small.width / image.width, r = looks.refine(small, quad.map(p => p.map(v => v * f)), row); if (r.score >= 0.85) { fitted = r.score; quad = r.quad.map(p => p.map(v => v / f)); } }
    }
    // Die Kandidaten der vorigen Aufnahmen einzeln passgenau vergleichen
    let fits = null;
    if (data.rows?.length) {
      const f = small.width / image.width, r = looks.fitEach(small, quad.map(p => p.map(v => v * f)), data.rows);
      data.rows.forEach((row, i) => { scores[row] = Math.max(scores[row], r.scores[i]); }); fits = r.score;
      if (!fitted && r.score >= 0.75) { fitted = r.score; quad = r.quad.map(p => p.map(v => v / f)); }
    }
    // Kanten genau bestimmen. Ist die Lage sicher, wird genau dort gelesen, und nur dann zählt auch das Set-Symbol; sonst bleibt es bei der bisherigen Lage.
    const late = async () => data.attempt > 0 && (await breather(), hurry === data.id);
    const edges = moved ?? (await late() ? null : await edge?.find(image, small, [quad, ...data.places.filter(p => p !== quad)].slice(0, 3)).catch(() => null)), exactly = edges?.doubt < 1;
    if (exactly) { quad = edges.quad; }
    const setSigns = exactly ? await sign?.read(image, quad).catch(() => null) ?? null : null;
    last = { image, quad, small };
    const light = meter(image, quad), mark = looks.mark(small, quad.map(p => p.map(v => v * small.width / image.width)));
    const loose = data.loose && !fitted && !exactly && !(moved && data.attempt % 2 === 0), lines = await (loose ? reader.readLoose(image, data.quad) : reader.read(image, quad)), thumb = warp(image, homography(quad), [0, 0, 1, 1], 189, 264);
    // Nummer nicht lesbar, oder die vorige Aufnahme führte zu nichts: noch einmal vergrößert hinsehen.
    const closer = !await late() && lines.length && (data.attempt > 0 || !parse(lines).numbers.length) ? await reader.closer(image, quad, data.attempt ?? 0, data.side) : [];
    lines.push(...closer);
    // Welche der möglichen Karten passt zur Nummer? Steht eine davon genau so da, gilt sie als gelesen.
    let proof = null;
    if (data.check && data.side && !await late()) {
      const texts = data.check, scores = await reader.check(image, quad, texts, data.side, data.attempt); proof = { texts, scores };
      const [a, b] = [...texts.keys()].sort((x, y) => scores[y] - scores[x]);
      if (scores[a] >= -1 && !(scores[b] > scores[a] - 4) && !parse(lines).numbers.some(n => `${n.number}/${n.total}` === parse([{ text: texts[a], y: 0.95 }]).numbers.map(n => `${n.number}/${n.total}`)[0])) lines.push({ text: texts[a], confidence: 1, x: data.side === "left" ? 0.15 : 0.8, y: 0.95, height: 0.02 });
    }
    const said = parse(lines);
    if (said.modern && !said.numbers.length && !await late()) { const code = await reader.energyCode(image, quad); lines.push(...code); closer.push(...code); }
    if (said.energy && !said.modern && !said.year && !said.numbers.length && edges?.doubt < 4) lines.push(...await reader.foot(image, quad, data.attempt ?? 0));
    // Ab dem zweiten Bild, also nur bei noch unklaren Karten, hilft der Text der Karte.
    const bodyStart = performance.now(), body = data.attempt > 0 && !said.modern && !said.energy && !await late() ? await reader.body(image, quad) : [], bodyMs = Math.round(performance.now() - bodyStart);
    // Nachdruck mit Jubiläumszeichen? Auf ihm steht auch noch die Jahreszeile des Originals, ein altes Jahr beweist also nichts.
    const jubilee = said.energy ? null : { ...jubileeOf(image, quad), sure: exactly || fitted >= 0.85 };
    postMessage({ type: "lines", id: data.id, jubilee, light, lines, body, bodyMs, signs: setSigns, doubt: edges?.doubt ?? null, spot: edges?.doubt < 1 || moved && certainty({ scores, types }) >= 0.8 ? quad : null, moved: !!moved, place, mark, proof, looks: scores, types, size: Math.hypot(quad[1][0] - quad[0][0], quad[1][1] - quad[0][1]), loose: !!loose, fitted, fits, closer: closer.map(l => l.text), ms: Math.round(performance.now() - start), thumb: thumb.data.buffer }, [thumb.data.buffer, scores.buffer]);
  } catch (error) { postMessage({ type: "error", id: data.id, message: String(error?.message ?? error) }); }
};
