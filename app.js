import { Matcher } from "./lib/matcher.js";
import { ScanEngine } from "./lib/engine.js";
import { parse } from "./lib/text.js";
import { ASPECT, findCard, fingerprint } from "./lib/vision.js";

const $ = id => document.getElementById(id), video = $("video");
const languages = { de: "Deutsch", en: "Englisch", fr: "Französisch", it: "Italienisch", es: "Spanisch", "es-mx": "Spanisch", pt: "Portugiesisch", ja: "Japanisch", ko: "Koreanisch", "zh-tw": "Chinesisch", "zh-cn": "Chinesisch", nl: "Niederländisch", pl: "Polnisch", ru: "Russisch" };
const modelSizes = { det: 9929594, rec: 21234383 };

// MARK: Speicher

const stored = (name, fallback) => { try { return JSON.parse(localStorage.getItem(name)) ?? fallback; } catch { return fallback; } };
const settings = { zoom: 1.6, sound: true, camera: "", ...stored("einstellungen", {}) };
let items = stored("ergebnisse", []);
function saveSettings() { try { localStorage.setItem("einstellungen", JSON.stringify(settings)); } catch { /* privater Modus */ } }
function save() {
  try { localStorage.setItem("ergebnisse", JSON.stringify(items)); } catch {
    // Speicher voll: Bilder der ältesten Karten opfern, nie die Ergebnisse.
    const withImage = items.filter(i => i.image);
    if (!withImage.length) { setStatus("Speicher voll – bitte Protokoll teilen und löschen", "warn"); return; }
    withImage.slice(-Math.ceil(withImage.length / 2)).forEach(i => { i.image = ""; });
    save();
  }
}

// MARK: Start

let matcher, engine, worker, threads = 1, isReady = false, nextID = 0;
const waiting = new Map();

function startWorker(count) {
  return new Promise((resolve, reject) => {
    threads = count;
    worker = new Worker("./worker.js", { type: "module" });
    worker.onerror = e => reject(new Error(e.message || "Hintergrundprozess ließ sich nicht starten"));
    worker.onmessage = ({ data }) => {
      if (data.type === "progress") { $("progress").value = data.value; if (data.value === 1) $("loadinfo").textContent = "Texterkennung wird gestartet …"; }
      else if (data.type === "ready") resolve();
      else if (data.id == null) reject(new Error(data.message));
      else { const w = waiting.get(data.id); waiting.delete(data.id); data.type === "lines" ? w?.resolve(data) : w?.reject(new Error(data.message)); }
    };
    worker.postMessage({ type: "init", threads: count, sizes: modelSizes });
  });
}

function read(shot) {
  return new Promise((resolve, reject) => {
    const id = nextID++;
    waiting.set(id, { resolve, reject });
    worker.postMessage({ type: "read", id, buffer: shot.image.data.buffer, width: shot.image.width, height: shot.image.height, quad: shot.quad }, [shot.image.data.buffer]);
  });
}

let stuck = 0;
/** Beendet iOS den Hintergrundprozess, bliebe der Scanner sonst für immer beim Lesen stehen. Zählt nur, solange die Seite sichtbar ist. */
async function watchWorker() {
  stuck = waiting.size && isReady ? stuck + 1 : 0;
  if (stuck < 150) return; // rund 12 Sekunden
  stuck = 0; isReady = false; setStatus("Texterkennung wird neu gestartet …", "warn", 10);
  worker.terminate();
  for (const w of waiting.values()) w.reject(new Error("keine Antwort"));
  waiting.clear();
  try { await startWorker(threads); isReady = true; } catch (error) { setStatus(`Bitte Seite neu laden: ${error.message}`, "warn", 60); }
}

async function prepare() {
  render();
  if ("serviceWorker" in navigator) {
    try {
      // Neue Fassung sofort zeigen, solange noch nicht gescannt wird.
      if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener("controllerchange", () => { if (!stream) location.reload(); });
      await navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" });
      await navigator.serviceWorker.ready;
      // Einmal neu laden, damit die Seite offline läuft und mehrere Rechenkerne nutzen darf.
      if (!window.crossOriginIsolated && !sessionStorage.getItem("neu")) { sessionStorage.setItem("neu", "1"); location.reload(); return; }
    } catch { /* ohne Offline-Speicher weiter */ }
  }
  try {
    const catalog = fetch("./data/catalog.json").then(r => { if (!r.ok) throw new Error(`Katalog: Fehler ${r.status}`); return r.json(); });
    const wanted = +new URLSearchParams(location.search).get("kerne") || Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1));
    const start = window.crossOriginIsolated && wanted > 1 ? startWorker(wanted).catch(() => { worker.terminate(); return startWorker(1); }) : startWorker(1);
    const [data] = await Promise.all([catalog, start]);
    matcher = new Matcher(data);
    engine = new ScanEngine(matcher);
    isReady = true;
    navigator.storage?.persist?.();
    $("start").disabled = false; $("progress").hidden = true;
    $("loadinfo").textContent = "Bereit. Safari fragt gleich, ob die Kamera benutzt werden darf.";
    setStatus("Bereit");
  } catch (error) {
    $("loadinfo").textContent = `Laden fehlgeschlagen: ${error.message}. Prüfe die Verbindung und lade die Seite neu.`;
  }
}

// MARK: Kamera

let stream, wakeLock, audio;

async function openCamera() {
  stream?.getTracks().forEach(t => t.stop());
  const size = { width: { ideal: 3840 }, height: { ideal: 2160 }, frameRate: { ideal: 30 } };
  const wanted = settings.camera ? { deviceId: { exact: settings.camera } } : { facingMode: { ideal: "environment" } };
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { ...size, ...wanted } }); } catch (error) {
    if (!settings.camera || error.name === "NotAllowedError") throw error;
    settings.camera = ""; saveSettings(); // gemerkte Kamera gibt es nicht mehr
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { ...size, facingMode: { ideal: "environment" } } });
  }
  const track = stream.getVideoTracks()[0], can = track.getCapabilities?.() ?? {};
  if (can.focusMode?.includes?.("continuous")) track.applyConstraints({ advanced: [{ focusMode: "continuous" }] }).catch(() => {});
  $("torch").hidden = !can.torch; $("torch").setAttribute("aria-pressed", "false");
  video.srcObject = stream;
  await video.play();
  const cameras = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === "videoinput"), current = track.getSettings().deviceId;
  $("camera").replaceChildren(...cameras.map((c, i) => new Option(c.label || `Kamera ${i + 1}`, c.deviceId, false, c.deviceId === current)));
  layout();
}

async function keepAwake() { try { wakeLock = await navigator.wakeLock?.request("screen"); } catch { /* nicht unterstützt */ } }

$("start").onclick = async () => {
  $("start").disabled = true;
  audio = new (window.AudioContext ?? window.webkitAudioContext)();
  audio.resume();
  try {
    if (!navigator.mediaDevices) throw new Error("Dieser Browser gibt die Kamera nicht frei. Öffne die Seite in Safari.");
    await openCamera();
    $("intro").hidden = true; $("tools").hidden = false; lastFrame = performance.now();
    keepAwake(); loop();
  } catch (error) {
    $("start").disabled = false;
    $("loadinfo").textContent = error.name === "NotAllowedError" ? "Die Kamera wurde nicht erlaubt. Tippe in Safari links in der Adresszeile auf das Seitensymbol und erlaube die Kamera." : `Kamera startet nicht: ${error.message}`;
  }
};
document.addEventListener("visibilitychange", () => {
  if (!stream) return;
  if (document.hidden) { stream.getTracks().forEach(t => t.stop()); return; } // iOS hält sie sonst an und gibt sie nicht zurück
  restartCamera();
});
addEventListener("pageshow", e => { if (e.persisted && stream) restartCamera(); });

let restarting = false, lastFrame = 0, lastTime = -1, failures = 0;
/** Nach Rückkehr aus einer anderen App oder wenn kein Bild mehr kommt. Klappt es nicht, hilft ein Fingertipp auf den Knopf. */
async function restartCamera() {
  if (restarting || document.hidden) return;
  restarting = true; setStatus("Kamera wird neu gestartet …", "", 10);
  let timer;
  try {
    await Promise.race([openCamera(), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("keine Antwort")), 8000); })]);
    keepAwake(); audio?.resume(); $("again").hidden = true; setStatus("Kamera läuft wieder", "", 1);
  } catch (error) {
    failures++; $("again").hidden = false; setStatus(`Kamera startet nicht (${error.message})`, "warn", 5);
  } finally { clearTimeout(timer); restarting = false; lastFrame = performance.now(); }
}
$("again").onclick = () => { failures = 0; restartCamera(); };

/** Kommt trotz laufender Kamera kein neues Bild, wird sie neu gestartet (höchstens dreimal hintereinander von selbst). */
function watchCamera() {
  const now = performance.now(), track = stream.getVideoTracks()[0];
  if (video.currentTime !== lastTime && !video.paused && track.readyState === "live" && !track.muted) { lastTime = video.currentTime; if (now - lastFrame < 500) failures = 0; lastFrame = now; return true; }
  if (now - lastFrame > 2500 && !restarting && failures < 3) { failures++; restartCamera(); }
  return now - lastFrame < 500;
}

// MARK: Bild und Rahmen

const MARGIN = 0.16;
let view = null;
/** Berechnet, welcher Ausschnitt des Kamerabilds zum Rahmen gehört. */
function layout() {
  const W = $("stage").clientWidth, H = $("stage").clientHeight, vw = video.videoWidth, vh = video.videoHeight;
  if (!vw) { view = null; return; }
  const k = Math.max(W / vw, H / vh) * settings.zoom, w = Math.min(W * 0.76, H * 0.8 * ASPECT), h = w / ASPECT;
  const guide = { x: (W - w) / 2, y: (H - h) / 2, w, h };
  Object.assign(video.style, { width: `${vw * k}px`, height: `${vh * k}px`, transform: "translate(-50%, -50%)" });
  for (const [name, value] of Object.entries({ x: guide.x, y: guide.y, width: w, height: h })) $("guide").setAttribute(name, value);
  const m = w * MARGIN, region = { x: (guide.x - m - W / 2) / k + vw / 2, y: (guide.y - m - H / 2) / k + vh / 2, w: (w + 2 * m) / k, h: (h + 2 * m) / k };
  view = { k, W, H, guide, m, region, vw, vh };
}
addEventListener("resize", layout); video.addEventListener("resize", layout);

const canvas = (w = 1, h = 1) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
const smallContext = canvas().getContext("2d", { willReadFrequently: true }), largeContext = canvas().getContext("2d", { willReadFrequently: true });
function grab(context, width) {
  const { region } = view, w = Math.round(width), h = Math.round(width * region.h / region.w), c = context.canvas;
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  context.drawImage(video, region.x, region.y, region.w, region.h, 0, 0, w, h);
  return context.getImageData(0, 0, w, h);
}
const SMALL = 300;
const guideIn = width => { const s = width / (view.guide.w + 2 * view.m); return { x: view.m * s, y: view.m * s, w: view.guide.w * s, h: view.guide.h * s }; };
function takeShot(quad) {
  const width = Math.min(1500, view.region.w), f = width / SMALL;
  return { image: grab(largeContext, width), quad: quad.map(p => p.map(v => v * f)) };
}

function draw(quad, style = "") {
  const s = (view.guide.w + 2 * view.m) / SMALL;
  $("outline").setAttribute("points", quad ? quad.map(([x, y]) => `${view.guide.x - view.m + x * s},${view.guide.y - view.m + y * s}`).join(" ") : "");
  $("outline").setAttribute("class", style);
}

// MARK: Ablauf

let outcomeStyle = "", isManual = false, statusUntil = 0;
function setStatus(text, style = "", seconds = 0) { $("status").textContent = text; $("status").className = style; statusUntil = performance.now() + seconds * 1000; }

function loop() {
  setTimeout(loop, 70);
  if (document.hidden) return;
  watchWorker();
  if (!watchCamera() || !isReady || video.readyState < 2 || document.querySelector("dialog[open]")) return;
  if (!view || view.vw !== video.videoWidth) { layout(); if (!view) return; }
  const small = grab(smallContext, SMALL), found = findCard(small, guideIn(SMALL));
  let card = null;
  if (found) {
    const { hash, contrast } = fingerprint(small, found.quad), q = found.quad, area = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) * Math.hypot(q[3][0] - q[0][0], q[3][1] - q[0][1]);
    // Leerer Kartenständer: Rechteck ohne Inhalt.
    if (contrast > 7) card = { x: q.reduce((s, p) => s + p[0], 0) / 4 / SMALL, y: q.reduce((s, p) => s + p[1], 0) / 4 / SMALL, area: area / SMALL ** 2, hash };
  }
  const before = engine.phase, shouldRead = engine.observe(performance.now() / 1000, card);
  if (before === "reading" && engine.phase === "searching") { setStatus("Zu früh entfernt – nicht gezählt. Bitte noch einmal", "warn", 3); beep("low"); }
  if (engine.phase !== "waiting") outcomeStyle = "";
  if (engine.phase !== "reading") started = 0;
  draw(card && found.quad, outcomeStyle);
  if (shouldRead) recognize(takeShot(found.quad));
  if (performance.now() > statusUntil && !isManual) {
    const text = { searching: "Karte in den Rahmen legen", settling: "Ruhig halten …", reading: "Lese …", waiting: "Nächste Karte auflegen" }[engine.phase];
    if ($("status").textContent !== text) setStatus(text);
  }
}

let started = 0;
async function recognize(shot) {
  if (engine.phase === "reading" && !started) started = performance.now();
  try {
    const result = await read(shot), outcome = engine.finishedReading(parse(result.lines));
    if (outcome) { conclude(outcome, result, performance.now() - started); started = 0; }
  } catch (error) { engine.abortReading(); setStatus(`Lesefehler: ${error.message}`, "warn", 3); }
}

function conclude(outcome, { lines, thumb, ms }, total) {
  if (outcome.type === "same") { outcomeStyle = "good"; return; }
  if (!outcome.matches.length && !outcome.evidence.numbers.length && !outcome.evidence.names.length && !outcome.evidence.energy) {
    outcomeStyle = "warn"; setStatus("Kein Text lesbar. Näher ran, mehr Licht oder Zoom ändern", "warn", 4); beep("low"); return;
  }
  const best = outcome.matches[0], ok = outcome.type === "accepted";
  outcomeStyle = ok ? "good" : "warn";
  items.unshift({
    id: `${Date.now()}-${items.length}`, at: new Date().toISOString(), card: ok ? best.card.id : null, language: best?.language ?? null, candidates: outcome.matches.map(m => m.card.id),
    reason: ok ? null : outcome.reason, verdict: null, attempts: outcome.attempts, ms, total: Math.round(total), lines: lines.map(l => [l.text, +l.y.toFixed(2), +l.confidence.toFixed(2)]),
    image: thumbnail(thumb), pixels: Math.round(view.guide.w / view.k),
  });
  save(); render();
  setStatus(ok ? `${best.card.name} · ${best.card.local}` : `Bitte prüfen: ${outcome.reason}`, ok ? "good" : "warn", 2.5);
  beep(ok ? (outcome.repeats ? "double" : "high") : "low");
}

function thumbnail(buffer) {
  const c = canvas(189, 264), small = canvas(126, 176);
  c.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(buffer), 189, 264), 0, 0);
  small.getContext("2d").drawImage(c, 0, 0, 126, 176);
  return small.toDataURL("image/jpeg", 0.65);
}

/** Ohne gefundene Kanten: Rahmen selbst als Kartenlage verwenden. */
$("read").onclick = async () => {
  if (!view || isManual) return;
  isManual = true; setStatus("Lese …");
  const start = performance.now(), g = guideIn(SMALL), found = findCard(grab(smallContext, SMALL), g);
  try {
    const result = await read(takeShot(found?.quad ?? [[g.x, g.y], [g.x + g.w, g.y], [g.x + g.w, g.y + g.h], [g.x, g.y + g.h]]));
    const evidence = parse(result.lines), r = matcher.recognize(evidence);
    conclude({ type: r.kind === "confident" ? "accepted" : "review", matches: r.matches, reason: r.reason, evidence, attempts: 1 }, result, performance.now() - start);
  } catch (error) { setStatus(`Lesefehler: ${error.message}`, "warn", 3); }
  isManual = false;
};

function beep(kind) {
  if (!settings.sound || !audio) return;
  const tones = { high: [[1175, 0]], double: [[1175, 0], [1568, .12]], low: [[330, 0]] }[kind], now = audio.currentTime;
  for (const [frequency, delay] of tones) {
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = frequency; o.connect(g).connect(audio.destination);
    g.gain.setValueAtTime(0.0001, now + delay); g.gain.exponentialRampToValueAtTime(0.25, now + delay + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.16);
    o.start(now + delay); o.stop(now + delay + 0.18);
  }
}

// MARK: Liste

const element = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e; };
const label = id => { const c = matcher?.byID.get(id); return c ? { name: c.name, sub: `${c.set.name} · ${c.local}${c.set.official ? `/${c.set.official}` : ""}` } : { name: id, sub: "" }; };

function render() {
  const counted = items.filter(i => i.card).length, open = items.length - counted - items.filter(i => i.verdict === "unbekannt").length;
  $("count").replaceChildren(element("b", { textContent: counted }), counted === 1 ? " Karte" : " Karten");
  $("open").textContent = open ? `${open} prüfen` : "";
  $("empty").hidden = items.length > 0; $("share").disabled = !items.length;
  $("list").replaceChildren(...items.map(item => {
    const { name, sub } = item.card ? label(item.card) : { name: "Nicht sicher erkannt", sub: item.candidates[0] ? `Vielleicht ${label(item.candidates[0]).name}` : "Kein Vorschlag" };
    const text = element("div", {}, element("strong", { textContent: name }), element("span", { className: "sub", textContent: [sub, item.card && languages[item.language]].filter(Boolean).join(" · ") }));
    if (item.reason && !item.verdict) text.append(element("div", { className: "why", textContent: item.reason }));
    const actions = element("div", { className: "actions" });
    if (item.verdict) {
      const words = { richtig: ["right", "✓ Richtig erkannt"], korrigiert: ["wrong", item.wrong ? `✗ War falsch: ${label(item.wrong).name}` : "Von Hand gewählt"], unbekannt: ["wrong", "✗ Karte nicht gefunden"] }[item.verdict];
      actions.append(element("span", { className: `verdict ${words[0]}`, textContent: words[1] }));
    } else if (item.card) actions.append(element("button", { textContent: "Richtig", onclick: () => { item.verdict = "richtig"; save(); render(); } }), element("button", { textContent: "Falsch", onclick: () => choose(item) }));
    else actions.append(element("button", { textContent: "Karte auswählen", onclick: () => choose(item) }));
    return element("li", {}, item.image ? element("img", { src: item.image, alt: "" }) : element("div", { className: "noimg" }), text, actions);
  }));
}

function choose(item) {
  const show = cards => $("options").replaceChildren(...cards.map(c => {
    const { name, sub } = label(c.id);
    return element("li", {}, element("button", { type: "button", onclick: () => {
      if (item.card && item.card !== c.id) item.wrong = item.card;
      item.card = c.id; item.verdict = item.wrong || item.reason ? "korrigiert" : "richtig";
      save(); render(); $("pick").close("done");
    } }, name, element("small", { textContent: sub })));
  }));
  const suggestions = item.candidates.filter(id => id !== item.card).map(id => matcher.byID.get(id)).filter(Boolean);
  $("search").value = ""; show(suggestions);
  $("search").oninput = () => show($("search").value.trim() ? matcher.search($("search").value) : suggestions);
  $("search").onkeydown = e => { if (e.key === "Enter") e.preventDefault(); };
  $("pick").returnValue = "";
  $("pick").onclose = () => {
    if ($("pick").returnValue !== "none") return;
    item.wrong = item.card; item.card = null; item.verdict = "unbekannt"; save(); render();
  };
  $("pick").showModal();
}

function report() {
  const n = v => items.filter(v).length;
  const head = [`Karten-Scanner Protokoll (Fassung 2) ${new Date().toLocaleString("de-DE")}`, `Gerät: ${navigator.userAgent}`, `Kamera: ${video.videoWidth}×${video.videoHeight}, Zoom ${settings.zoom}, Rechenkerne ${threads}`,
    `Scans ${items.length} · richtig ${n(i => i.verdict === "richtig")} · falsch erkannt ${n(i => i.wrong)} · zur Prüfung ${n(i => i.reason)} · nicht bewertet ${n(i => !i.verdict)}`];
  return [...head, ...[...items].reverse().map((i, k) => [`\n#${k + 1} ${i.verdict ?? "nicht bewertet"}: ${i.card ? `${i.card} ${label(i.card).name}` : "–"}${i.wrong ? ` (erkannt als ${i.wrong} ${label(i.wrong).name})` : ""}${i.reason ? ` [${i.reason}]` : ""}`,
    `  ${i.attempts} Aufnahmen, Lesen ${i.ms} ms, gesamt ${i.total} ms, Kartenbreite ${i.pixels} px`, `  Vorschläge: ${i.candidates.slice(0, 4).join(", ")}`, ...i.lines.map(l => `  ${l[1]} ${l[2]} „${l[0]}“`)].join("\n"))].join("\n");
}
$("share").onclick = async () => {
  const text = report(), file = new File([text], "scanner-protokoll.txt", { type: "text/plain" });
  try {
    if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
    else { await navigator.clipboard.writeText(text); setStatus("Protokoll kopiert", "good", 3); $("share").textContent = "Kopiert"; setTimeout(() => { $("share").textContent = "Protokoll teilen"; }, 2000); }
  } catch (error) { if (error.name !== "AbortError") setStatus(`Teilen nicht möglich: ${error.message}`, "warn", 4); }
};

// MARK: Einstellungen

const showZoom = () => { $("zoomText").textContent = `${settings.zoom.toFixed(1).replace(".", ",")}×`; };
$("settings").onclick = () => { $("zoom").value = settings.zoom; $("sound").checked = settings.sound; showZoom(); $("settingsDialog").showModal(); };
$("zoom").oninput = () => { settings.zoom = +$("zoom").value; showZoom(); saveSettings(); layout(); };
$("sound").onchange = () => { settings.sound = $("sound").checked; saveSettings(); };
$("camera").onchange = () => { settings.camera = $("camera").value; saveSettings(); openCamera().catch(e => setStatus(`Kamera startet nicht: ${e.message}`, "warn", 4)); };
$("clear").onclick = () => { if (items.length && confirm(`${items.length} Ergebnisse endgültig löschen?`)) { items = []; save(); render(); } };
$("torch").onclick = async () => {
  const on = $("torch").getAttribute("aria-pressed") !== "true";
  try { await stream.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: on }] }); $("torch").setAttribute("aria-pressed", on); } catch { setStatus("Licht lässt sich nicht schalten", "warn", 3); }
};

prepare().then(render);
