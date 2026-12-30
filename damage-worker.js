// Hintergrundprozess für Schäden. Eigener Prozess mit einem Rechenkern, damit der Scanner nie darauf warten muss.
import * as ort from "./vendor/ort.wasm.min.mjs";
import { DamageNet, places } from "./lib/damage.js";

ort.env.wasm.wasmPaths = new URL("./vendor/", import.meta.url).href; ort.env.wasm.numThreads = 1;
const net = ort.InferenceSession.create("./data/damage.onnx", { executionProviders: ["wasm"], graphOptimizationLevel: "all" }).then(s => new DamageNet(ort, s));

onmessage = async ({ data: { crop, reference } }) => {
  try {
    const seen = await (await net).look(crop, reference);
    postMessage(seen ? { found: places(seen.map, seen.ground), view: seen.view } : { found: null }, seen ? [seen.view.data.buffer] : []);
  } catch (error) { postMessage({ error: String(error?.message ?? error) }); }
};
