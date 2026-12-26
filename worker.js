// Hintergrundprozess: lädt die Texterkennung und liest Karten, damit die Kameravorschau flüssig bleibt.
import * as ort from "./vendor/ort.wasm.min.mjs";
import { CardReader } from "./lib/ocr.js";
import { homography, warp } from "./lib/vision.js";

let reader;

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

async function init({ threads, sizes }) {
  ort.env.wasm.wasmPaths = new URL("./vendor/", import.meta.url).href;
  ort.env.wasm.numThreads = threads;
  const loaded = { det: 0, rec: 0 }, total = sizes.det + sizes.rec;
  const progress = name => size => { loaded[name] = size; postMessage({ type: "progress", value: Math.min(1, (loaded.det + loaded.rec) / total) }); };
  const [det, rec, characters] = await Promise.all([load("./models/det.onnx", progress("det")), load("./models/rec.onnx", progress("rec")), fetch("./models/characters.txt").then(r => r.text())]);
  postMessage({ type: "progress", value: 1 });
  const options = { executionProviders: ["wasm"], graphOptimizationLevel: "all" };
  reader = new CardReader(ort, await ort.InferenceSession.create(det, options), await ort.InferenceSession.create(rec, options), characters.split("\n"));
}

onmessage = async ({ data }) => {
  try {
    if (data.type === "init") { await init(data); postMessage({ type: "ready" }); return; }
    const start = performance.now(), image = { data: new Uint8ClampedArray(data.buffer), width: data.width, height: data.height };
    const lines = await reader.read(image, data.quad), thumb = warp(image, homography(data.quad), [0, 0, 1, 1], 189, 264);
    postMessage({ type: "lines", id: data.id, lines, ms: Math.round(performance.now() - start), thumb: thumb.data.buffer }, [thumb.data.buffer]);
  } catch (error) { postMessage({ type: "error", id: data.id, message: String(error?.message ?? error) }); }
};
