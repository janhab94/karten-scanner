/* global APP_VERSION, APP_NEWS: aus version.js, showLook: aus index.html */
import { play } from "./lib/tones.js";
import { FILL, Focus, Framing, isSlip, Patience, readFreely, sharpness } from "./lib/framing.js";
import { STAMPED, stampFinish } from "./lib/stamp.js";
import { ENERGY, Looks } from "./lib/looks.js";
import { Words, wordsOf } from "./lib/words.js";
import { Learned, pack } from "./lib/learned.js";
import { Matcher } from "./lib/matcher.js";
import { Accumulator, ScanEngine } from "./lib/engine.js";
import { CollectionView } from "./collection-view.js";
import { HomeView } from "./home-view.js";
import { SearchView } from "./search-view.js";
import { DamageCheck } from "./damage-check.js";
import { spots } from "./lib/damage.js";
import { summary, TestLog } from "./lib/testlog.js";
import { findByText, widthOf } from "./lib/locate.js";
import { brightness, exposureFor, Light, meter } from "./lib/light.js";
import { Ground } from "./lib/shine.js";
import { Collection, LIMITS, readScan, withLimit, SHARES, withShare } from "./lib/collection.js";
import { pileOf } from "./lib/pile.js";
import { FINISHES, Training } from "./training.js";
import { catalogPicture } from "./lib/cards.js";
import { Reports } from "./lib/reports.js";
import { Live, steps } from "./lib/live.js";
import { offer } from "./lib/peer.js";
import { proofOf } from "./lib/proof.js";
import { Archive, AROUND, photoName } from "./lib/archive.js";
import { Pictures, lighten } from "./lib/pictures.js";
import { parse } from "./lib/text.js";
import { ASPECT, findCard, findLargerCards, findSmallerCards, fingerprint } from "./lib/vision.js";

const $ = id => document.getElementById(id), video = $("video");
const languages = { de: "Deutsch", en: "Englisch", fr: "Französisch", it: "Italienisch", es: "Spanisch", "es-mx": "Spanisch", pt: "Portugiesisch", ja: "Japanisch", ko: "Koreanisch", "zh-tw": "Chinesisch", "zh-cn": "Chinesisch", nl: "Niederländisch", pl: "Polnisch", ru: "Russisch" };
const modelSizes = { det: 9929594, rec: 21234383 };

// MARK: Speicher

const stored = (name, fallback) => { try { return JSON.parse(localStorage.getItem(name)) ?? fallback; } catch { return fallback; } };
const settings = { zoom: 1.6, sound: true, camera: "", finish: "", shiftX: 0, shiftY: 0, stand: false, ...LIMITS, holoSleeve: true, shares: { ...SHARES }, light: "auto", test: false, photos: true, report: false, live: false, lampPhoto: false, look: "auto", pileFrom: "", ...stored("einstellungen", {}) };
/** Im Testmodus gibt es eine eigene Liste. Die echten Scans und die Sammlung bleiben unberührt. */
const listName = () => settings.test ? "testergebnisse" : "ergebnisse";
const pictures = new Pictures();
let items = stored(listName(), []), testLog = new TestLog(stored("testverlauf", null));
lighten(items); // nur beim Start, damit der laufende Bericht vollständig bleibt
const runLog = new TestLog(); // alles seit dem Start der Seite, nur für Fehlerberichte
const note = (kind, text) => {
  if (!settings.test && !settings.report && !settings.live) return;
  const line = typeof text === "function" ? text() : text;
  if (settings.live) live.line(kind, line);
  if (settings.test) testLog.add(kind, line);
  if (settings.report) runLog.add(kind, line);
};
const keepsPhotos = () => settings.photos && !settings.test && Boolean(collection?.cloud.connected);
const archive = new Archive({
  cloud: { blob: b => collection.cloud.blob(b), photos: (...a) => collection.cloud.photos(...a), photoNames: () => collection.cloud.photoNames(), photo: n => collection.cloud.photo(n) }, ready: () => keepsPhotos() && navigator.onLine !== false, busy: () => engine?.phase === "reading",
  scans: () => collection.readable && collection.cloud.state === "gut" && collection.collection.count ? new Set([...collection.collection.entries.flatMap(e => (e.scans ?? []).map(s => readScan(e.card, s).at)), ...items.map(i => Date.parse(i.at))]) : null, changed: () => showReports(),
  memo: { get: () => stored("fotosOben", null), set: v => { try { localStorage.setItem("fotosOben", JSON.stringify(v)); } catch { /* Speicher voll: dann lädt es nach dem nächsten Start neu */ } } },
});
let reported = []; // Scans im gerade gesendeten Bericht
const reports = new Reports({ put: (...a) => collection.cloud.put(...a), text: () => { reported = [...items]; return report(runLog); }, sent: () => { for (const i of reported) i.sent = 1; reported = []; }, ready: () => settings.report && Boolean(collection?.cloud.connected), changed: () => showReports() });
const live = new Live({
  store: { put: text => collection.cloud.live.put(text), answer: () => collection.cloud.live.answer(), remove: () => collection.cloud.live.remove() }, connect: self.RTCPeerConnection ? offer : null, ready: () => settings.live && Boolean(collection?.cloud.connected), changed: () => showReports(),
  status: () => ({ version: APP_VERSION.number, phase: tab === "scan" ? engine?.phase ?? null : null, lit, test: settings.test, stand: settings.stand, counted: items.filter(i => i.card).length, review: items.filter(i => i.reason && !i.card).length }),
  update: c => { const i = items.find(i => i.id === c.id), id = i?.card ?? i?.candidates?.[0]; if (!i) return false; Object.assign(c, { card: i.card, name: i.card ? label(i.card).name : null, sub: i.card ? label(i.card).sub : null, reason: i.reason, language: i.language ? languages[i.language] ?? i.language : null, finish: i.finish ?? null, shine: i.shine ?? null, lamp: i.lamp ?? null, damage: i.damage ?? null, price: price(i), shield: shield(i), judging: judging.has(i), original: id ? catalogPicture(id, collection?.cards.info(id), true) : null }); },
});
/** Schwere Fehler landen sofort im Bericht. */
function trouble(text) { note("Fehler", text); reports.touch(); }
addEventListener("error", e => trouble(`${e.message ?? "unbekannt"} (${String(e.filename ?? "").split("/").pop()}:${e.lineno ?? "?"}) ${e.error?.stack?.split("\n").slice(0, 3).join(" | ") ?? ""}`));
addEventListener("unhandledrejection", e => trouble(`${e.reason?.message ?? e.reason} ${e.reason?.stack?.split("\n").slice(0, 3).join(" | ") ?? ""}`));
document.addEventListener("visibilitychange", () => { if (document.hidden) { note("Seite", "in den Hintergrund"); reports.send(); } else { note("Seite", "wieder im Vordergrund"); if (reports.waiting) reports.send(true); } }); // im Hintergrund hält iOS das Senden an
function saveSettings() { try { localStorage.setItem("einstellungen", JSON.stringify(settings)); } catch { /* privater Modus */ } }
function save() {
  reports.touch();
  try { localStorage.setItem(listName(), JSON.stringify(pictures.slim(items))); if (settings.test) localStorage.setItem("testverlauf", JSON.stringify(testLog.export())); } catch {
    // Speicher voll: erst die Texte alter Scans opfern, dann die Bilder der ältesten, nie die Ergebnisse.
    if (!lighten(items, 50, 50) && !dropImages()) { setStatus("Speicher voll – bitte Protokoll teilen und löschen", "warn"); return; }
    save();
  }
}
/** Opfert die ältere Hälfte der Bilder, die noch in der Liste stehen. @returns false, wenn es keine mehr gibt */
function dropImages() {
  const inList = items.filter(i => i.image && !pictures.has(i));
  inList.slice(-Math.ceil(inList.length / 2)).forEach(i => { i.image = ""; });
  return inList.length > 0;
}
/** Bilder der geöffneten Liste aus der Datenbank holen, solche aus früheren Fassungen dorthin umziehen. */
async function loadImages() { const list = items; await pictures.fill(list); await pictures.keep(list); if (list === items && list.length) { save(); render(); } }

// MARK: Start

let collection, home, search, tab = "home", lastFound = null, foundAt = 0, calmSince = 0, matcher, engine, worker, threads = 1, isReady = false, nextID = 0;
const waiting = new Map();

function startWorker(count) {
  return new Promise((resolve, reject) => {
    threads = count;
    worker = new Worker("./worker.js", { type: "module" });
    const own = worker; let running = false;
    worker.onerror = e => { if (running) { if (own === worker) revive(`Hintergrundprozess abgestürzt: ${e.message || "ohne Angabe"}`); } else reject(new Error(e.message || "Hintergrundprozess ließ sich nicht starten")); };
    worker.onmessage = ({ data }) => {
      if (data.type === "progress") { $("progress").value = data.value; if (data.value === 1) $("loadinfo").textContent = "Texterkennung wird gestartet …"; }
      else if (data.type === "ready") { running = true; resolve(); }
      else if (data.type === "photo") archive.add(data.name, data.blob);
      else if (data.id == null) reject(new Error(data.message));
      else { stuck = 0; const w = waiting.get(data.id); waiting.delete(data.id); data.type === "error" ? w?.reject(new Error(data.message)) : w?.resolve(data); }
    };
    worker.postMessage({ type: "init", threads: count, sizes: modelSizes });
  });
}

let readID = 0, hurried = false, lateSince = 0;
/** Wird noch die vorige Karte nachgelesen, während die nächste schon eine Weile liegt, soll der zweite Blick sich kurz fassen. Sonst ist auch die nächste weg, bevor sie drankommt. */
function hurryUp() {
  if (!settings.stand || !engine.overtaken) { lateSince = 0; return; }
  lateSince ||= performance.now(); if (hurried || performance.now() - lateSince < 800) return;
  hurried = true; worker.postMessage({ type: "hurry", id: readID }); note("Lesen", "nächste Karte wartet, zweiter Blick wird abgekürzt");
}
function read(shot) {
  return new Promise((resolve, reject) => {
    const id = readID = nextID++; hurried = false;
    waiting.set(id, { resolve: r => resolve({ ...r, size: r.size / shot.scale }), reject });
    worker.postMessage({ type: "read", id, buffer: shot.image.data.buffer, width: shot.image.width, height: shot.image.height, quad: shot.quad, places: shot.places, loose: !!shot.loose, exact: !!shot.exact, guess: !!shot.guess, attempt: shot.attempt ?? 0, rows: shot.rows ?? null, side: shot.side ?? null, check: shot.check ?? null }, [shot.image.data.buffer]);
  });
}

const ask = message => new Promise((resolve, reject) => { const id = nextID++; waiting.set(id, { resolve, reject }); worker.postMessage({ ...message, id }); });

/** Bestimmt nach dem Scan im Hintergrund, ob die Karte Reverse Holo ist. Bleibt es unklar oder fehlt Internet, ist die Ausführung offen. */
const ground = new Ground(); // wie stark das Licht gerade alle Karten verändert
const judging = new WeakSet(); // Karten, deren Ausführung gerade geprüft wird. Preis und Schutz stehen erst danach fest.
async function judge(item, lamp = null) {
  judging.add(item);
  const card = item.card; let picture = null;
  try {
    const { cut, scale } = lastShot ?? {}, known = matcher.byID.get(card), { crop, quad, place, thumb, fit, stamp } = await ask({ type: "crop", photo: keepsPhotos() ? photoName(Date.parse(item.at), !!item.lit) : null, row: matcher.looks.row.get(card) ?? null, stamp: STAMPED.test(known?.set.id ?? "") ? known.hp ? "Pokémon" : known.energy ? "Energie" : "Trainer" : null }); // sofort, bevor die nächste Karte gelesen wird
    // In 97 Scans im Ständer passte jede Karte zu mindestens 0,5. Darunter liegt der Rahmen neben der Karte.
    if (fit?.[1] < 0.4 && engine.phase === "waiting" && item === items[0]) { patience.doubt(); searchAround().catch(() => {}); }
    if (fit?.[1] >= 0.75) lying = { quad: quad ?? place, from: { cut, scale } };
    if (quad && cut) { // Umriss und Bild zeigen jetzt genau die erkannte Karte, nicht den Stapel darunter
      const px = SMALL / view.region.w; if (engine.phase === "waiting") exact = quad.map(([x, y]) => [(cut.x + x / scale - view.region.x) * px, (cut.y + y / scale - view.region.y) * px]);
      item.image = thumbnail(thumb); await pictures.keep([item]); save(); render();
    }
    note("Lage", `${card}: ${quad ? "am Katalogbild nachgerückt" : "Kante war gut genug"}${fit ? `, Ähnlichkeit vorher ${fit[0].toFixed(2)}, nachher ${fit[1].toFixed(2)}` : ""}`);
    if (!crop) return;
    picture = crop; const shown = live.find(item.id); if (shown) { shown.photo = livePicture(crop.data, crop.width, crop.height); live.touch(); }
    if (settings.finish) return;
    if (lamp) lamp.then(shot => shot && compareLamp(item, crop, place, shot)).catch(e => note("Lampe", `${card}: nicht gemessen (${e.message})`));
    const found = await collection.judge(item, card, async (reference, extra = {}) => { const { result } = await ask({ type: "shine", crop, reference, extra }); return result && { ...result, lit: !!item.lit, light: item.levels?.[0] ?? null, base: ground.level(Date.parse(item.at)) }; }, stamp && { ...stamp, finish: stampFinish(stamp, fit?.[1] ?? 0) });
    if (!found) return;
    if (found.reading) ground.add(found.reading, found.finish, found.reading.info, Date.parse(item.at)); item.shine = found.note; note("Ausführung", `${card}: ${found.note}`);
    if (found.only && item.card === card) item.finish = found.only;
    if (item.card === card && item.booked === card) { const done = found.apply?.(); if (done) { item.entry = done.entry; item.finish = done.name; } }
    save(); render();
  } catch (e) { note("Ausführung", `${card}: nicht bestimmt (${e.message})`); /* ohne Internet bleibt sie offen */ }
  finally { judging.delete(item); live.touch(); priced(item.card); if (picture) seekDamage(item, picture); }
}

/** Prüft einen früheren Scan noch einmal, an seinen aufgehobenen Fotos und mit allem, was die App heute kann. Ändert nichts.
 *  @returns null ohne Foto, sonst { card, sure, reason, language, guessed, finish, variant, proof, note, photo } */
async function analyse(at, known) {
  const photos = await archive.of(at); if (!photos.length) return null;
  const all = new Accumulator(), shots = photos.length > 1 ? photos : [photos[0], photos[0]]; let last = null; // das Foto ohne Licht zuletzt: An ihm wird der Glanz gemessen
  for (const [attempt, { blob, lit }] of shots.entries()) {
    const b = await createImageBitmap(blob), c = canvas(b.width, b.height), x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(b, 0, 0); b.close();
    const [w, h] = [c.width, c.height], m = AROUND / (1 + 2 * AROUND), quad = [[m * w, m * h], [(1 - m) * w, m * h], [(1 - m) * w, (1 - m) * h], [m * w, (1 - m) * h]], image = x.getImageData(0, 0, w, h); c.width = 0;
    const result = await read({ image, scale: 1, quad, places: [quad], exact: attempt > 0, attempt }); all.add(evidenceOf(result)); last = { lit, light: result.light?.card ?? null };
  }
  const e = all.merged, result = matcher.recognize(e), best = result.matches[0], sure = result.kind === "confident", card = best?.card.id ?? null, found = { card, sure, reason: result.reason ?? null, language: best?.language ?? null, guessed: !!best?.guessed, finish: null, variant: null, proof: best ? proofOf(best, e, e.looks?.[matcher.looks.row.get(card)]) : null, photo: photos.at(-1).blob };
  const of = sure ? card : known; if (!of) return found;
  const row = matcher.looks.row.get(of) ?? null, c = matcher.byID.get(of), { crop, fit, stamp } = await ask({ type: "crop", row, stamp: STAMPED.test(c?.set.id ?? "") ? c.hp ? "Pokémon" : c.energy ? "Energie" : "Trainer" : null });
  const shine = crop && await collection.judge({ entry: null, language: found.language, at: new Date(at).toISOString() }, of, async (reference, extra = {}) => { const { result } = await ask({ type: "shine", crop, reference, extra }); return result && { ...result, lit: last.lit, light: last.light, base: null }; }, stamp && { ...stamp, finish: stampFinish(stamp, fit?.[1] ?? 0) }).catch(() => null);
  if (shine) { found.finish = shine.finish || null; found.note = shine.note; found.variant = collection.variantFor(of, found.finish, found.guessed ? null : found.language); }
  return found;
}
/** In der Sammlung berichtigt: Die Verwechslung wird gemerkt wie nach einem Scan. @returns nimmt es zurück */
function teachFrom(at, card, wrong) { const before = [...matcher.learned.list]; if (!settings.test && matcher.learned.teach({ id: `sammlung-${at}`, card, wrong })) relearn(); return () => { matcher.learned.reset(before); relearn(); }; }
/** Lässt eine Karte aus dem Katalog suchen. @returns Kennung oder null */
function pickCard(title) {
  return new Promise(resolve => {
    let chosen = null; const show = cards => $("options").replaceChildren(...cards.map(c => { const { name, sub } = label(c.id); return element("li", {}, element("button", { type: "button", onclick: () => { chosen = c.id; $("pick").close("done"); } }, name, element("small", { textContent: sub }))); }));
    $("kinds").hidden = $("pickOther").hidden = $("pickNone").hidden = true; $("pickTitle").textContent = title; $("search").value = ""; show([]);
    $("search").oninput = () => show($("search").value.trim() ? matcher.search($("search").value) : []); $("search").onkeydown = e => { if (e.key === "Enter") e.preventDefault(); };
    $("pick").returnValue = ""; $("pick").onclose = () => { $("pickNone").hidden = false; resolve(chosen); }; $("pick").showModal();
  });
}

/** Schäden sucht ein eigener Hintergrundprozess, wenn gerade nichts gelesen wird. Er trägt nur einen Hinweis ein, nie einen Zustand. */
const damageCheck = new DamageCheck(() => ["settling", "reading"].includes(engine.phase) || isManual || flashing);
function seekDamage(item, crop) {
  const { card, language } = item, start = performance.now();
  damageCheck.add({ crop, original: () => collection.originalOf(card, language), done: (damage, seen) => {
    note("Schäden", `${card}: ${seen ? damage ? damage.places.map(p => `${p[0]}${p[1]}`).join(" ") : "nichts Auffälliges" : "nicht vergleichbar"}, ${Math.round(performance.now() - start)} ms`);
    if (!damage || item.card !== card || item.booked !== card) return;
    const entry = collection.harm(item.entry, card, damage, Date.parse(item.at)); if (!entry) return;
    item.entry = entry; item.damage = spots(damage.places); save(); render();
  } });
}

let stuck = 0, broken = 0, revived = 0;
/** Beendet iOS den Hintergrundprozess, bliebe der Scanner sonst für immer beim Lesen stehen. Zählt nur, solange die Seite sichtbar ist. */
function watchWorker() {
  stuck = waiting.size && isReady ? stuck + 1 : 0;
  if (stuck >= 150) revive("Texterkennung antwortet nicht"); // rund 12 Sekunden
}
/** Startet die Texterkennung neu. Der Kartenwechsel wird so lange weiter beobachtet, gelesen wird danach. */
async function revive(reason) {
  if (!isReady) return;
  note("Fehler", `${reason}, Neustart`);
  stuck = broken = 0; isReady = false; setStatus("Texterkennung wird neu gestartet …", "warn", 10);
  worker.terminate();
  for (const w of waiting.values()) w.reject(new Error("keine Antwort"));
  waiting.clear();
  try { await startWorker(threads).catch(error => { if (threads === 1) throw error; worker.terminate(); return startWorker(1); }); isReady = true; statusUntil = 0; relearn(); } catch (error) { note("Fehler", `Neustart: ${error.message}`); setStatus("Bitte öffne Foliant neu", "warn", 60); }
}

async function prepare() {
  HomeView.early(); render();
  if ("serviceWorker" in navigator) {
    try {
      // Neue Fassung sofort zeigen, solange noch nicht gescannt wird.
      if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener("controllerchange", () => { if (!stream) location.reload(); else $("update").hidden = false; });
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
    // Während der Hintergrundprozess seine Netze lädt, entsteht hier schon der Katalog.
    const words = fetch("./data/words.bin").then(r => r.ok ? r.arrayBuffer() : null).catch(() => null), marks = fetch("./data/signs.json").then(r => r.ok ? r.json() : null).catch(() => null); // fehlt eins, geht es wie bisher ohne
    const build = catalog.then(async data => { matcher = new Matcher(data); const text = await words; if (text) matcher.words = new Words(text, matcher.cards); });
    await Promise.all([build, start]);
    fetch("./data/valuable.json").then(r => r.ok ? r.json() : null).then(v => { if (v) matcher.valuable = new Set(Object.entries(v.cards).flatMap(([set, list]) => list.split(" ").map(n => `${set}-${n}`))); }).catch(() => {}); // ohne die Liste wie bisher
    matcher.looks = new Looks(await fetch("./data/looks.bin").then(r => { if (!r.ok) throw new Error(`Bildvergleich: Fehler ${r.status}`); return r.arrayBuffer(); }), matcher.cards);
    const signs = await marks;
    if (signs) matcher.signs = new Map(signs.map((id, i) => [id, i]));
    matcher.learned = new Learned({ get: () => stored("gelernt", []), set: v => { try { localStorage.setItem("gelernt", JSON.stringify(v)); } catch { /* Speicher voll */ } } }, id => matcher.looks.pictured(id));
    relearn();
    engine = new ScanEngine(matcher, { stand: settings.stand });
    collection = new CollectionView(matcher, languages, id => items.find(i => i.card === id && i.image)?.image ?? null, (text, style, seconds) => { if (tab === "scan") setStatus(text, style, seconds); else alert(text); }, { analyse, pick: pickCard, teach: teachFrom, limits: () => ({ sleeve: settings.sleeve, toploader: settings.toploader, premium: settings.premium, holo: settings.holoSleeve, shares: settings.shares }), priced, emptied, room });
    if (settings.test) collection.trial = trial;
    matcher.habit = () => collection.collection.spoken; collection.onCloud = () => { if (tab === "settings") showReports(); showTrouble(); };
    $("homeTrouble").onclick = $("scanTrouble").onclick = () => collection.showCloud(); showTrouble();
 search = new SearchView(collection); home = new HomeView({ collection, open: () => items.filter(i => !i.card && i.verdict !== "unbekannt").length, review: () => $("review").onclick(), goTo });
    collection.changed = () => { if (tab === "home") home.render(); }; $("reviewDialog").addEventListener("close", collection.changed); collection.ready?.then?.(collection.changed);
    home.render();
    note("Start", () => `Version ${APP_VERSION.number}, ${settings.test ? "Testmodus" : "echte Scans"}, Kartenständer ${settings.stand ? "an" : "aus"}`);
    render();
    isReady = true;
    navigator.storage?.persist?.(); archive.start();
    loadImages().then(() => pictures.clean([...items, ...stored("ergebnisse", []), ...stored("testergebnisse", [])].map(i => i.id)));
    $("start").disabled = false; $("progress").hidden = true;
    $("loadinfo").textContent = "Safari fragt gleich nach der Kamera. Tippe auf „Erlauben“.";
    setStatus("Bereit");
  } catch (error) {
    $("loadinfo").textContent = "Das Laden hat nicht geklappt. Prüf deine Internetverbindung und öffne Foliant neu."; note("Fehler", `Laden: ${error.message}`);
  }
}

// MARK: Kamera

let stream, wakeLock, audio, lensNote = "";

/** Dual- und Triple-Kameras wechseln beim iPhone selbst das Objektiv, dabei springt das Bild. Deshalb das einzelne Hauptobjektiv nehmen,
 *  solange niemand in den Einstellungen etwas anderes gewählt hat. Es braucht mehr Abstand zum Scharfstellen, daher der größere Zoom. */
async function fixedLens() {
  const devices = await navigator.mediaDevices.enumerateDevices(), label = stream.getVideoTracks()[0].label;
  // Der Name des Hauptobjektivs ist je nach iOS-Fassung verschieden, deshalb nach Ausschluss suchen.
  const single = devices.filter(d => d.kind === "videoinput" && /rück|back|rear|haupt/i.test(d.label) && !/dual|triple|ultra|tele|front|vorder|true|desk|schreibtisch/i.test(d.label)), main = single[0];
  lensNote = `${settings.ownLens ? "von Hand gewählt, " : ""}vorhanden: ${devices.filter(d => d.kind === "videoinput").map(d => d.label || "ohne Namen").join(" / ")}`;
  if (settings.ownLens || !main || !/dual|triple/i.test(label)) return devices;
  const before = settings.camera;
  stream.getTracks().forEach(t => t.stop());
  const open = id => navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: 3840 }, height: { ideal: 2160 }, frameRate: { ideal: 30 }, ...(id ? { deviceId: { exact: id } } : { facingMode: { ideal: "environment" } }) } });
  try { stream = await open(main.deviceId); } catch (error) { lensNote += `, Hauptobjektiv nicht nutzbar: ${error.name}`; stream = await open(before); return devices; }
  settings.camera = main.deviceId;
  if (!settings.lensZoom) { settings.lensZoom = true; settings.zoom = Math.max(settings.zoom, 2.2); }
  saveSettings();
  return devices;
}

async function openCamera() {
  stream?.getTracks().forEach(t => t.stop());
  const size = { width: { ideal: 3840 }, height: { ideal: 2160 }, frameRate: { ideal: 30 } };
  const wanted = settings.camera ? { deviceId: { exact: settings.camera } } : { facingMode: { ideal: "environment" } };
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { ...size, ...wanted } }); } catch (error) {
    if (!settings.camera || error.name === "NotAllowedError") throw error;
    settings.camera = ""; saveSettings(); // gemerkte Kamera gibt es nicht mehr
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { ...size, facingMode: { ideal: "environment" } } });
  }
  const devices = await fixedLens();
  const track = stream.getVideoTracks()[0], can = track.getCapabilities?.() ?? {};
  const range = v => Array.isArray(v) ? v.join("/") : v && typeof v === "object" ? `${v.min}–${v.max}` : String(v);
  note("Kamera", `steuerbar: ${Object.entries(can).filter(([k]) => !/Id$|label/i.test(k)).map(([k, v]) => `${k} ${range(v)}`).join(", ") || "nichts gemeldet"}`);
  evRange = can.exposureCompensation?.max > can.exposureCompensation?.min ? can.exposureCompensation : null; ev = 0;
  if (can.focusMode?.includes?.("continuous")) track.applyConstraints({ advanced: [{ focusMode: "continuous" }] }).catch(() => {});
  $("torch").hidden = !can.torch; lit = false; const again = light.reset(performance.now() / 1000, can.torch && settings.light === "auto" && !training.active); showLight(); if (can.torch && (again || settings.light === "an")) setLight(true);
  if (tab !== "scan") { stream.getTracks().forEach(t => t.stop()); return; } // inzwischen zur Sammlung gewechselt
  video.srcObject = stream;
  await video.play();
  // Die ersten Bilder sind oft schwarz oder falsch belichtet. Sonst gilt die liegende Karte als entfernt und zählt noch einmal.
  engine.pause(performance.now() / 1000 + 0.9); lastCells = null; framing.reset(); patience.reset(); lying = null; // vielleicht steht das Handy jetzt anders
  const cameras = devices.filter(d => d.kind === "videoinput"), current = track.getSettings().deviceId;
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
    $("loadinfo").textContent = error.name === "NotAllowedError" ? "Die Kamera wurde nicht erlaubt. Tippe in Safari links in der Adresszeile auf das Seitensymbol und erlaube die Kamera." : "Die Kamera startet nicht. Schließ andere Apps, die sie nutzen, und versuch es noch mal."; note("Fehler", `Kamera: ${error.message}`);
  }
};
document.addEventListener("visibilitychange", () => {
  if (!stream) return;
  if (document.hidden) { stream.getTracks().forEach(t => t.stop()); return; }
  if (tab !== "scan") return; // iOS hält sie sonst an und gibt sie nicht zurück
  restartCamera();
});
addEventListener("pageshow", e => { if (e.persisted && stream && tab === "scan") restartCamera(); });

$("version").textContent = `Version ${APP_VERSION.number} vom ${APP_VERSION.date}`;
$("update").onclick = () => location.reload();

let restarting = false, lastFrame = 0, lastTime = -1, failures = 0;
/** Nach Rückkehr aus einer anderen App oder wenn kein Bild mehr kommt. Klappt es nicht, hilft ein Fingertipp auf den Knopf. */
async function restartCamera() {
  if (restarting || document.hidden || tab !== "scan") return;
  restarting = true; setStatus("Kamera wird neu gestartet …", "", 10);
  let timer;
  try {
    await Promise.race([openCamera(), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("keine Antwort")), 8000); })]);
    keepAwake(); audio?.resume(); $("again").hidden = true; setStatus("Kamera läuft wieder", "", 1);
  } catch (error) {
    failures++; $("again").hidden = false; note("Fehler", `Kamera: ${error.message}`); setStatus("Die Kamera startet nicht", "warn", 5);
  } finally { clearTimeout(timer); restarting = false; lastFrame = performance.now(); }
}
$("again").onclick = () => { failures = 0; restartCamera(); };

/** Kommt trotz laufender Kamera kein neues Bild, wird sie neu gestartet (höchstens dreimal hintereinander von selbst). */
function watchCamera() {
  const now = performance.now(), track = stream.getVideoTracks()[0];
  if (video.currentTime !== lastTime && !video.paused && track.readyState === "live" && !track.muted) { lastTime = video.currentTime; if (now - lastFrame < 500) failures = 0; lastFrame = now; return true; }
  if (now - lastFrame > 2500 && !restarting && failures < 3) { failures++; restartCamera(); }
  return track.readyState === "live" && !track.muted && now - lastFrame < 500; // eine entzogene Kamera liefert Schwarz, das ist kein leeres Fach
}

// MARK: Bild und Rahmen

const MARGIN = 0.16;
let view = null;
/** Berechnet, welcher Ausschnitt des Kamerabilds zum Rahmen gehört. */
function layout() {
  const W = $("stage").clientWidth, H = $("stage").clientHeight, vw = video.videoWidth, vh = video.videoHeight;
  if (!vw || !W) { view = null; return; }
  const k = Math.max(W / vw, H / vh) * settings.zoom, w = Math.min(W * 0.76, H * 0.8 * ASPECT), h = w / ASPECT;
  const guide = { x: (W - w) / 2, y: (H - h) / 2, w, h };
  // Verschobener Ausschnitt: Im Kartenständer liegt die Karte nicht unter der Kamera. Am Bildrand darf der Rahmen etwas überstehen, sonst wäre eine Karte ganz außen nicht zu treffen.
  const limit = (v, all, size) => { const free = Math.max(0, all / 2 - size * 0.4); return Math.min(free, Math.max(-free, v * all)); }, midX = vw / 2 + limit(settings.shiftX, vw, w / k), midY = vh / 2 + limit(settings.shiftY, vh, h / k);
  // Das Kamerabild füllt immer das ganze Fenster. Reicht es nicht weit genug, wandert der Rahmen zur Karte. Beim Einstellen von Hand bleibt er in der Mitte, dort schiebt man das Bild darunter.
  const inside = (mid, all, size) => Math.min(all - size / 2, Math.max(size / 2, mid)), still = !$("aim").hidden, seenX = still ? midX : inside(midX, vw, W / k), seenY = still ? midY : inside(midY, vh, H / k);
  guide.x += (midX - seenX) * k; guide.y += (midY - seenY) * k;
  const cover = getComputedStyle($("stage"), "::after"), side = (parseFloat(cover.left) || 0) + 4, left = Math.max(side, guide.x), top = Math.max((parseFloat(cover.top) || 0) + 4, guide.y); // übersteht der Rahmen das Bild, bleibt seine Linie am sichtbaren Rand
  for (const [name, value] of Object.entries({ x: left, y: top, width: Math.min(W - side, guide.x + w) - left, height: Math.min(H - 4, guide.y + h) - top })) $("guide").setAttribute(name, value);
  const m = w * MARGIN, part = (x, y, w, h) => ({ x: (x - W / 2) / k + seenX, y: (y - H / 2) / k + seenY, w: w / k, h: h / k });
  view = { k, W, H, guide, mid: [midX, midY], m, vw, vh, region: part(guide.x - m, guide.y - m, w + 2 * m, h + 2 * m), screen: part(0, 0, W, H) };
  const f = Math.min(2, devicePixelRatio || 1), c = $("preview");
  c.width = Math.round(W * f); c.height = Math.round(H * f);
}
const isCurrent = () => view && view.vw === video.videoWidth && view.vh === video.videoHeight && view.W === $("stage").clientWidth && view.H === $("stage").clientHeight;

/** Zeichnet die Vorschau selbst, mit derselben Rechnung wie beim Lesen. Das Videobild von Safari zeigte den Zoom nicht,
 *  gelesen wurde aber gezoomt: Karten lagen richtig im Rahmen und trotzdem wurde nur ihre Mitte gelesen. */
let previewAt = 0;
function preview(now) {
  requestAnimationFrame(preview);
  if (document.hidden || tab !== "scan" || video.readyState < 2 || now - previewAt < (calmSince && now - calmSince > 5000 && $("aim").hidden ? 95 : 30)) return; // liegt lange nichts Neues da, genügen zehn Bilder je Sekunde
  previewAt = now;
  if (!isCurrent()) { layout(); if (!view) return; }
  const { screen: r } = view, c = $("preview");
  const x = c.getContext("2d", { alpha: false }), W = c.width, H = c.height, f = W / r.w, edge = v => Math.ceil(Math.max(0, v) * f), left = edge(-r.x), right = edge(r.x + r.w - view.vw), top = edge(-r.y), bottom = edge(r.y + r.h - view.vh);
  paint(x, r, W, H);
  // Neben dem Kamerabild geht dessen Randfarbe abgedunkelt weiter, statt schwarz abzubrechen. Sie kommt aus dem kleinen Bild der Erkennung: Video oder Vorschau dafür noch einmal zu lesen, bremste das Erkennen.
  const small = smallContext.canvas, w = small.width, h = small.height, strip = (sx, sy, sw, sh, dx, dy, dw, dh) => { x.drawImage(small, sx, sy, sw, sh, dx, dy, dw, dh); x.fillStyle = "#0d101566"; x.fillRect(dx, dy, dw, dh); };
  if (left) strip(0, 0, 1, h, 0, 0, left, H); if (right) strip(w - 1, 0, 1, h, W - right, 0, right, H);
  if (top) strip(0, 0, w, 1, 0, 0, W, top); if (bottom) strip(0, h - 1, w, 1, 0, H - bottom, W, bottom);
}
requestAnimationFrame(preview);
/** Bewegt sich im Kartenständer etwas, schaut die App eine halbe Sekunde lang bei jedem Bild hin. Sonst verpasst sie, wie eine gleiche Karte über die letzte rutscht. */
let glancing = 0, trail = [];
function glance() {
  const now = performance.now(); if (now > glancing || !view || !engine || !isCurrent() || flashing || now < quietUntil) { glancing = 0; trail = []; return; }
  requestAnimationFrame(glance);
  if (trail.length && now - trail.at(-1).now < 14) return;
  const { cells, contrast } = fingerprint(grab(smallContext, SMALL), corners(guideIn(SMALL))), before = trail.findLast(t => now - t.now >= 45);
  trail = [...trail.filter(t => now - t.now < 150), { now, cells }];
  if (!before || contrast <= 9 || cells.reduce((s, v, n) => s + Math.abs(v - before.cells[n]), 0) / cells.length <= MOVING) return;
  const mean = cells.reduce((a, b) => a + b, 0) / cells.length; engine.glance(cells.map(v => (v - mean) / Math.max(8, contrast)));
}
addEventListener("resize", layout); video.addEventListener("resize", layout);

const canvas = (w = 1, h = 1) => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
/** Zeichnet einen Ausschnitt des Kamerabilds. Ragt er darüber hinaus, bleibt der Rest dunkel oder setzt die Randfarbe fort, damit dort keine falsche Kante entsteht. */
function paint(context, r, w, h, extend = false) {
  const { videoWidth: vw, videoHeight: vh } = video, x0 = Math.max(0, r.x), y0 = Math.max(0, r.y), x1 = Math.min(vw, r.x + r.w), y1 = Math.min(vh, r.y + r.h), fx = w / r.w, fy = h / r.h;
  if (r.x >= 0 && r.y >= 0 && r.x + r.w <= vw && r.y + r.h <= vh) { context.drawImage(video, r.x, r.y, r.w, r.h, 0, 0, w, h); return; }
  context.fillStyle = "#10141a"; context.fillRect(0, 0, w, h);
  if (x1 <= x0 || y1 <= y0) return;
  const a = (x0 - r.x) * fx, b = (y0 - r.y) * fy, c = (x1 - r.x) * fx, d = (y1 - r.y) * fy, part = (sx, sy, sw, sh, dx, dy, dw, dh) => { if (dw > 0 && dh > 0) context.drawImage(video, sx, sy, sw, sh, dx, dy, dw, dh); };
  part(x0, y0, x1 - x0, y1 - y0, a, b, c - a, d - b);
  if (!extend) return;
  part(0, y0, 1, y1 - y0, 0, b, a, d - b); part(vw - 1, y0, 1, y1 - y0, c, b, w - c, d - b);
  part(x0, 0, x1 - x0, 1, a, 0, c - a, b); part(x0, vh - 1, x1 - x0, 1, a, d, c - a, h - d);
}
const smallContext = canvas().getContext("2d", { willReadFrequently: true }), largeContext = canvas().getContext("2d", { willReadFrequently: true });
function grab(context, width, region = view.region) {
  const w = Math.round(width), h = Math.round(width * region.h / region.w), c = context.canvas;
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  paint(context, region, w, h, true);
  return context.getImageData(0, 0, w, h);
}
const SMALL = 300;
const guideIn = width => { const s = width / (view.guide.w + 2 * view.m); return { x: view.m * s, y: view.m * s, w: view.guide.w * s, h: view.guide.h * s }; };
function draw(quad, style = "") {
  const s = (view.guide.w + 2 * view.m) / SMALL;
  $("outline").setAttribute("points", quad ? quad.map(([x, y]) => `${view.guide.x - view.m + x * s},${view.guide.y - view.m + y * s}`).join(" ") : "");
  $("outline").setAttribute("class", style);
}

// MARK: Ablauf

const MOVING = 8;
const corners = r => [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]];
/** Fast das ganze Kamerabild rund um den Rahmen, auch was auf dem Bildschirm nicht zu sehen ist. */
function wideRegion() {
  const { region: r, vw, vh, k, guide } = view, w = Math.min(vw, guide.w / k * 2.4), h = Math.min(vh, guide.h / k * 2.4), cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  return { x: Math.min(Math.max(cx - w / 2, 0), vw - w), y: Math.min(Math.max(cy - h / 2, 0), vh - h), w, h };
}
/** Energien sehen in jedem Druck gleich aus, da hilft das Ausrichten am Katalogbild nicht. */
const seenEnergy = () => { const e = engine.evidence; return !!e && (e.energy || !!(e.looks && matcher.looks.top(e.looks, 1)[0]?.card.energy)); };

/** Stellt eine Aufnahme zusammen: das Bild und alle Stellen, an denen die Karte liegen könnte. Der Hintergrundprozess wählt die,
 *  die einer Katalogkarte am ähnlichsten sieht. Jede zweite Aufnahme richtet sich stattdessen nach dem Text. */
function shotFor(found, attempt) {
  const { region, k, guide } = view, px = SMALL / region.w, toCamera = quad => quad.map(([x, y]) => [region.x + x / px, region.y + y / px]);
  const places = found ? [toCamera(found.quad)] : [];
  let wide = null;
  if (!found || attempt > 0 || found.support < 0.88) { // unklare Kante: vielleicht nur eine Linie im Inneren einer zu nahen Karte
    wide = wideRegion();
    for (const c of findSmallerCards(grab(smallContext, SMALL), guideIn(SMALL))) places.push(toCamera(c.quad));
    const f = 420 / wide.w, w = guide.w / k * f, h = guide.h / k * f, x = (region.x + region.w / 2 - wide.x) * f - w / 2, y = (region.y + region.h / 2 - wide.y) * f - h / 2;
    for (const c of findLargerCards(grab(smallContext, 420, wide), { x, y, w, h })) places.push(c.quad.map(([x, y]) => [wide.x + x / f, wide.y + y / f]));
  }
  // Der eingezeichnete Rahmen hat Vorrang. Erst wenn dort nichts zu lesen ist, zählt auch das Bild drumherum.
  const loose = !places.length || readFreely(attempt, found, attempt > 0 ? energyBy : null), everything = loose && wide && attempt >= 2 && !engine.bottomSeen;
  const g = { x: region.x + view.m / k, y: region.y + view.m / k, w: guide.w / k, h: guide.h / k }, m = g.w * 0.08;
  const area = everything ? corners(wide) : corners({ x: g.x - m, y: g.y - m, w: g.w + 2 * m, h: g.h + 2 * m });
  const guess = !places.length; if (guess) places.push(corners(g));
  // Nur so viel Bild übertragen, wie gebraucht wird.
  const used = [...places, ...(loose ? [area] : [])].flat(), x0 = Math.max(0, Math.floor(Math.min(...used.map(p => p[0])) - 8)), y0 = Math.max(0, Math.floor(Math.min(...used.map(p => p[1])) - 8));
  const cut = { x: x0, y: y0, w: Math.min(view.vw, Math.max(...used.map(p => p[0])) + 8) - x0, h: Math.min(view.vh, Math.max(...used.map(p => p[1])) + 8) - y0 };
  const width = Math.round(Math.min(1800, cut.w)), f = width / cut.w, local = quad => quad.map(([x, y]) => [(x - cut.x) * f, (y - cut.y) * f]);
  lastShot = { cut, scale: f };
  const seen = attempt > 0 ? engine.evidence : null;
  return { image: grab(largeContext, width, cut), quad: local(area), places: places.map(local), guess, loose, exact: attempt % 2 === 1 && !seenEnergy(), attempt, rows: seen ? matcher.candidateRows(seen) : null, side: seen ? matcher.numberSide(seen) : null, check: seen ? matcher.printedNumbers(seen) : null, scale: f, lit };
}

let loggedAt = 0, loggedLines = 0, wasMoving = false, lastShot = null, exact = null, lastBright = null, lastCells = null, lastCard = null, outcomeStyle = "", isManual = false, statusUntil = 0;
function setStatus(text, style = "", seconds = 0) {
  if (style === "warn" && $("status").textContent !== text) note("Meldung", text);
  $("status").textContent = text; $("status").className = style; statusUntil = performance.now() + seconds * 1000; }

const dialogs = document.querySelectorAll("dialog");
function loop() {
  setTimeout(loop, 70);
  if (document.hidden) return;
  watchWorker();
  if (tab !== "scan" || !$("aim").hidden || !watchCamera() || video.readyState < 2 || [...dialogs].some(d => d.open)) return;
  if (!isCurrent()) { layout(); if (!view) return; }
  const small = grab(smallContext, SMALL), guide = guideIn(SMALL);
  // Beobachtet wird immer der feste Rahmen, damit wechselnd erkannte Kanten (Hülle, Folie) nicht wie eine neue Karte wirken.
  const { hash, cells, contrast } = fingerprint(small, corners(guide)), change = lastCells ? cells.reduce((s, v, n) => s + Math.abs(v - lastCells[n]), 0) / cells.length : 255;
  lastCells = cells;
  if (settings.stand && change > 2 && change < 255 && ["waiting", "settling", "reading"].includes(engine.phase)) { const idle = !glancing; glancing = performance.now() + 500; if (idle) requestAnimationFrame(glance); }
  if (flashing || performance.now() < quietUntil) return;
  // Erst wenn die nächste Karte zur Ruhe gekommen ist: Direkt nach dem Zählen rutscht oft schon die nächste herein.
  if (lying && engine.phase === "settling" && change < 3) { const { quad, from } = lying; lying = null; if (from.cut) { keepFramed(quad, from); if (!view) return; } }
  // Liegt die gezählte Karte still, werden ihre Kanten nur noch gelegentlich gesucht. Den Wechsel erkennt allein der Bildvergleich.
  calmSince = change < 3 && ["waiting", "empty", "searching"].includes(engine.phase) ? calmSince || performance.now() : 0;
  const found = calmSince && engine.phase === "waiting" && contrast > 9 && performance.now() - foundAt < 700 ? lastFound : findCard(small, guide);
  if (found !== lastFound) { lastFound = found; foundAt = performance.now(); }
  const mean = cells.reduce((a, b) => a + b, 0) / cells.length;
  const card = contrast > 9 || (found && contrast > 5) ? { x: 0.5, y: 0.5, area: 1, hash, cells: cells.map(v => (v - mean) / Math.max(8, contrast)), moving: change > MOVING } : null;
  watchLight(small, guide, card, change > MOVING);
  if (card && !card.moving && found) watchExposure(meter(small, found.quad));
  const state = () => `Änderung ${change.toFixed(1)}, Kontrast ${contrast.toFixed(1)}, Kante ${found ? found.support.toFixed(2) : "keine"}, Helligkeit ${lastBright}${lit ? " mit Licht" : ""}`;
  if (card && engine.phase === "settling") card.focusing = focusing(); else focus.reset();
  const before = engine.phase, shouldRead = engine.observe(performance.now() / 1000, card);
  if (settings.test) {
    const names = { searching: "sucht", settling: "wartet auf Ruhe", reading: "liest", waiting: "fertig, wartet", empty: "Fach leer" };
    if (engine.phase !== before) note("Ablauf", `${names[before]} → ${names[engine.phase]} (${state()})`);
    else if (change > MOVING && !wasMoving) note("Bewegung", state()); else if (performance.now() - loggedAt > 5000) note("Stand", `${names[engine.phase]}, ${state()}`);
    wasMoving = change > MOVING; if (testLog.lines.length !== loggedLines) { loggedAt = performance.now(); loggedLines = testLog.lines.length; }
  }
  if (before === "reading" && engine.phase === "searching") { setStatus("Das war zu schnell. Leg sie noch mal hin", "warn", 3); beep("low"); }
  if (engine.phase !== "waiting") { outcomeStyle = ""; exact = null; }
  if (engine.phase !== "reading") started = 0;
  if (engine.phase !== "empty") draw(card && (exact ?? found?.quad), outcomeStyle); else draw(null);
  if (shouldRead) isManual || !isReady ? engine.abortReading() : recognize(shotFor(found, engine.attempts), !!found);
  lastCard = card; hurryUp();
  if (performance.now() > statusUntil && !isManual) {
    const text = { searching: "Karte in den Rahmen legen", settling: settings.stand ? "Karte in den Rahmen legen" : "Kurz stillhalten", reading: "Wird erkannt …", waiting: engine.blind >= 2 ? "Ausschnitt passt nicht: neu ausrichten, sonst zählen gleiche Karten nur einmal" : "Passt. Nächste Karte", empty: "Karte in den Rahmen legen" }[engine.phase];
    if ($("status").textContent !== text) setStatus(text);
  }
}

let lying = null; // Lage der zuletzt gezählten Karte im Kamerabild
const framing = new Framing(), focus = new Focus(), focusContext = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
/** Schärfe an der Kartenmitte, in voller Auflösung. */
function focusing() {
  const { region: r } = view, w = Math.min(200, r.w), rising = focus.rising(performance.now() / 1000, sharpness(grab(focusContext, 200, { x: r.x + (r.w - w) / 2, y: r.y + (r.h - w) / 2, w, h: w }))); return rising || focus.blurred();
}
/** Aussehen der liegenden Karte im jetzigen Ausschnitt, in der Form, die `engine` vergleicht */
function cellsNow() { const { cells, contrast } = fingerprint(grab(smallContext, SMALL), corners(guideIn(SMALL))), mean = cells.reduce((a, b) => a + b, 0) / cells.length; return cells.map(v => (v - mean) / Math.max(8, contrast)); }
/** Liegt die Karte im Kartenständer mehrfach neben dem Rahmen, etwa weil das Handy verrutscht ist, rückt der Ausschnitt von selbst nach. */
function keepFramed(quad, { cut, scale }) {
  if (!settings.stand || !quad || !view || !$("aim").hidden) return;
  const { region: r, guide, k } = view, to = framing.add(quad.map(([x, y]) => [cut.x + x / scale, cut.y + y / scale]), { x: r.x + r.w / 2, y: r.y + r.h / 2, w: guide.w / k });
  if (to) setFrame(to);
}
const patience = new Patience();
/** Das Fach scheint leer: Vielleicht liegt die Karte nur neben dem Rahmen, oder das Handy ist verrutscht. Dann rückt der Ausschnitt von selbst dorthin. */
async function searchAround() {
  if (!settings.stand || !view || !$("aim").hidden || !patience.due(performance.now() / 1000, framing.known)) return false;
  const wide = { x: 0, y: 0, w: view.vw, h: view.vh }, image = grab(largeContext, Math.min(1400, view.vw), wide), f = image.width / view.vw, { width, height } = image, { region: r, guide, k } = view, w = guide.w / k, h = guide.h / k, x = r.x + (r.w - w) / 2, y = r.y + (r.h - h) / 2, frame = { x: r.x + r.w / 2, y: r.y + r.h / 2, w }, known = framing.known;
  const { quad, sure } = await ask({ type: "search", buffer: image.data.buffer, width, height, quad: corners({ x: x * f, y: y * f, w: w * f, h: h * f }) }, [image.data.buffer]);
  let found = quad?.map(p => p.map(v => v / f)) ?? null; note("Suche", found ? `Karte neben dem Rahmen gefunden, Sicherheit ${sure.toFixed(2)}` : "auch neben dem Rahmen keine Karte");
  if (!found) { if (!patience.missed(performance.now() / 1000) || known || !view) return false; quietUntil = Infinity; try { found = (await locateCard())?.quad ?? null; } finally { quietUntil = 0; } if (!found) return false; }
  if (known && !isSlip(found, frame)) { note("Suche", "zu weit weg vom Fach, nichts verstellt"); patience.missed(performance.now() / 1000); return false; }
  if (!view || !$("aim").hidden) return false;
  framing.reset(); const to = framing.add(found, frame); if (!to) { patience.missed(performance.now() / 1000); return false; }
  setFrame(to); patience.reset(); engine.hold(); return true;
}
/** Rückt den Rahmen auf die Karte. */
function setFrame(to) {
  if (!view) return; const { guide, k, vw, vh } = view, old = [settings.zoom, settings.shiftX, settings.shiftY];
  settings.zoom = Math.min(5, Math.max(1, Math.round(guide.w * FILL / to.w / (k / settings.zoom) * 10) / 10));
  const clip = v => Math.min(0.6, Math.max(-0.6, v)); settings.shiftX = clip(to.x / vw - 0.5); settings.shiftY = clip(to.y / vh - 0.5);
  if (old[0] === settings.zoom && Math.abs(old[1] - settings.shiftX) < 0.01 && Math.abs(old[2] - settings.shiftY) < 0.01) return;
  const before = cellsNow(); saveSettings(); layout(); if (view) engine.reframe(before, cellsNow()); lastCells = null; trail = [];
  note("Ausschnitt", `von selbst nachgestellt: Zoom ${old[0]} → ${settings.zoom}, verschoben ${(settings.shiftX * 100).toFixed(1)}|${(settings.shiftY * 100).toFixed(1)} %`);
}

const evidenceOf = ({ lines, looks, types, mark, signs, proof, jubilee, body = [] }) => ({ ...parse(lines, body), looks, types, mark, signs, proof, jubilee, words: new Set(body.flatMap(l => [...wordsOf(l.text)])) });
const cutOff = "Karte nicht ganz im Bild. Etwas weiter weg halten";

/** Unterscheidet eine Karte von Muster oder Schrift auf dem Untergrund. */
function looksLikeCard(e) {
  if (e.numbers.length || e.energy || e.hp || matcher.looks.top(e.looks, 1)[0].score > 0.8) return true;
  return e.names.length > 0 && matcher.recognize(e).matches.some(m => m.nameSimilarity >= 0.8);
}

let started = 0, energyBy = null;
async function recognize(shot, hasEdges) {
  if (engine.phase === "reading" && !started) started = performance.now();
  try {
    const result = await read(shot), evidence = evidenceOf(result); broken = revived = 0; result.lit = shot.lit; // ob die Lampe bei dieser Aufnahme an war, nicht erst beim Zählen
    if (!engine.attempts) energyBy = null; if (evidence.energy) energyBy = !!result.loose;
    note("Lesen", () => describeRead(shot, result, evidence));
    // Auch ein leeres Fach hat Kanten. Ohne lesbaren Text und ohne ähnliche Karte ist es keine.
    if (!looksLikeCard(evidence) && !engine.sawCard && engine.attempts >= (hasEdges ? 3 : 2) && (!hasEdges || !evidence.names.length)) { note("Leer", "keine Karte zu erkennen"); engine.markEmpty(); await searchAround(); return; }
    // Im Rahmen ist nur ein Stück Karte zu sehen: erst den Ausschnitt richten, dann neu lesen
    if (!result.spot && engine.attempts >= 1 && !evidence.numbers.length && matcher.looks.top(evidence.looks, 1)[0].score < 0.6 && await searchAround()) { engine.abortReading(); return; }
    const attempt = engine.attempts, outcome = engine.finishedReading(evidence, result);
    for (let missed; (missed = engine.takeMissed());) {
      note("Nachtrag", `${missed.outcome.matches[0].card.id}: ${missed.outcome.type === "accepted" ? "zu früh weitergeschoben, trotzdem gezählt" : missed.outcome.reason}`);
      if (missed.tag && !training.active) conclude(missed.outcome, missed.tag, missed.tag.ms, true);
    }
    if (outcome) { conclude(outcome, result, performance.now() - started); started = 0; } else await helpWithLight();
    lightForPile(evidence, attempt);
  } catch (error) { note("Fehler", `Lesen: ${error.message}`); engine.abortReading(); if (!isReady) return; setStatus("Das hat nicht geklappt. Leg die Karte noch mal hin", "warn", 3); if (++broken >= 3 && revived++ < 3) revive("Lesen schlägt wiederholt fehl"); } // etwa wenn der Speicher voll war
}

function conclude(outcome, { lines, thumb, ms, loose, size, spot, light: levels, lit: withLamp = lit }, total, late = false) {
  note("Ergebnis", () => `${{ accepted: "gezählt", same: "dieselbe Karte, nicht noch einmal gezählt", review: "zur Prüfung" }[outcome.type]}: ${outcome.matches[0] ? `${outcome.matches[0].card.id} ${outcome.matches[0].card.name}` : "–"}${outcome.reason ? ` [${outcome.reason}]` : ""}, ${outcome.attempts} Aufnahmen, ${Math.round(total)} ms`);
  if (outcome.matches.length) patience.reset(); if (outcome.type === "accepted") focus.good();
  if (outcome.type === "same") { outcomeStyle = "good"; return; }
  if (!late && spot && lastShot) lying = { quad: spot, from: { cut: lastShot.cut, scale: lastShot.scale } }; // auch eine unsichere Karte zeigt, wo das Fach liegt
  if (!outcome.matches.length && !outcome.evidence.numbers.length && !outcome.evidence.names.length && !outcome.evidence.energy) {
    outcomeStyle = "warn"; setStatus("Schwer zu lesen. Etwas mehr Licht hilft", "warn", 4); beep("low"); return;
  }
  if (outcome.type !== "accepted" && lines.length >= 4 && !outcome.evidence.numbers.length && !outcome.matches.length) outcome.reason = cutOff;
  const best = outcome.matches[0], ok = outcome.type === "accepted";
  // Beim Anlernen zählt das Bild. Auch eine unsicher gelesene Karte wird gespeichert, statt sie noch einmal zu verlangen.
  if (training.active) { setTimeout(learn, 0, best?.card, ok); return; }
  outcomeStyle = ok ? "good" : "warn";
  const at = Math.max(Date.now(), (Date.parse(items[0]?.at) || 0) + 1); // jeder Scan hat seinen eigenen Zeitpunkt, auch zwei im selben Augenblick
  items.unshift({
    proof: ok ? proofOf(best, outcome.evidence, outcome.evidence.looks?.[matcher.looks.row.get(best.card.id)]) : null,
    id: `${at}-${items.length}`, at: new Date(at).toISOString(), card: ok ? best.card.id : null, language: best?.language ?? null, guessed: !!best?.guessed, candidates: outcome.matches.map(m => m.card.id), tongues: Object.fromEntries(outcome.matches.map(m => [m.card.id, [m.language, m.guessed]])),
    reason: ok ? null : outcome.reason, verdict: null, loose: !!loose, size: Math.round(size / (view.guide.w / view.k) * 100), attempts: outcome.attempts, ms, total: Math.round(total), lines: lines.map(l => [l.text, +l.y.toFixed(2), +l.confidence.toFixed(2)]),
    looks: matcher.looks.top(outcome.evidence.looks, 3).map(m => [m.card.id, +m.score.toFixed(2)]), symbol: outcome.evidence.energy ? [...outcome.evidence.types].slice(0, ENERGY.length).map((v, i) => [ENERGY[i].id, +v.toFixed(2)]).sort((x, y) => y[1] - x[1]).slice(0, 2) : null, net: outcome.evidence.energy && outcome.evidence.types.length >= 3 * ENERGY.length ? [...outcome.evidence.types].slice(-ENERGY.length).map((v, i) => [ENERGY[i].id, +v.toFixed(2)]).sort((x, y) => y[1] - x[1]).slice(0, 2) : null,
    image: thumbnail(thumb), mark: pack(outcome.evidence.mark), pixels: Math.round(view.guide.w / view.k), bright: lastBright, lit: withLamp, levels: levels ? [levels.card, levels.around] : null, ev,
  });
  if (live.ready()) live.card({ id: items[0].id, at, ms, total: Math.round(total), lit: withLamp, bright: lastBright, photo: livePicture(thumb, 189, 264), ...steps(outcome, matcher.looks.top(outcome.evidence.looks, 3)) });
  if (settings.test) { Object.assign(items[0], { more: detail(outcome) }); if (!late) takeSheet(items[0], items.length); }
  const flash = ok && !late && wantsLamp(best.card);
  // Von selbst lernen: Name und Nummer sind sicher gelesen, also gehören auch die unklaren Aufnahmen davor zu dieser Karte.
  if (ok && !loose && best.nameSimilarity >= 0.9 && best.numberMatches) teach(items[0], true);
  if (ok) { unheard.add(items[0]); book(items[0]); if (!late) judge(items[0], flash ? lampShot(ok && outcome.repeats) : null); } else if (!late) { takeProof(items[0].id, items.length); if (keepsPhotos()) ask({ type: "crop", row: null, stamp: null, photo: photoName(at, withLamp) }).catch(() => {}); }
  save(); render(); pictures.keep([items[0]]);
  setStatus(ok ? price(items[0]) ? headline(items[0]) : `${best.card.name} · ${best.card.local}` : `Bitte prüfen: ${outcome.reason}`, ok ? "good" : "warn", 2.5);
  if (flash) setStatus(`${best.card.name}: liegen lassen, Glanz wird geprüft …`, "good", 6); else beep(ok ? (outcome.repeats ? "double" : "high") : "low");
}

// MARK: Anlernen

const training = new Training();
/** Aktuelle Aufnahme der Karte. Im Kartenständer oder ohne klare Kante gilt `placed`, die am Katalogbild bestimmte Lage. Fehlt sie, zählt der eingezeichnete Rahmen mit etwas Rand: lieber ein loser Ausschnitt als gar keiner. */
function lookAtCard(placed = null) {
  const guide = guideIn(SMALL), found = findCard(grab(smallContext, SMALL), guide), m = guide.w * 0.04;
  const quad = placed && (settings.stand || !(found?.support >= 0.85)) ? placed : found?.support >= 0.85 ? found.quad : corners({ x: guide.x - m, y: guide.y - m, w: guide.w + 2 * m, h: guide.h + 2 * m });
  const width = Math.round(Math.min(1500, view.region.w)), f = width / SMALL;
  return { image: grab(largeContext, width), quad: quad.map(p => p.map(v => v * f)) };
}
async function learn(card, sure) {
  if (isManual) return;
  if (training.isFull) { setStatus("Genug Karten. Tippe oben und teile die Bilder", "good", 5); return; }
  isManual = true; outcomeStyle = "good"; setStatus("Karte liegen lassen …", "", 10);
  let ok = false, placed = null;
  try { // Lage am Katalogbild bestimmen: Im Stapel ist der Kartenrand kaum zu sehen.
    const { cut, scale } = lastShot ?? {}, { quad, place, fit } = sure ? await ask({ type: "crop", row: matcher.looks.row.get(card.id) ?? null }) : {}, at = quad ?? (fit?.[1] >= 0.75 ? place : null), px = SMALL / view.region.w;
    if (at && cut) placed = at.map(([x, y]) => [(cut.x + x / scale - view.region.x) * px, (cut.y + y / scale - view.region.y) * px]);
  } catch { /* dann mit Kante oder Rahmen */ }
  try { ok = await training.capture(card?.id ?? "unbekannt", () => lookAtCard(placed), sure, `Licht ${lit ? "an" : "aus"} | ${APP_VERSION.number} | ${stream.getVideoTracks()[0].label} | Zoom ${settings.zoom}`); } catch { /* wird unten gemeldet */ }
  isManual = false;
  if (ok) { note("Anlernen", `${card?.id ?? "unbekannt"} als ${FINISHES[training.active?.finish] ?? "beendet"}, ${sure ? "sicher" : "unsicher"}, Lage ${placed ? "am Katalogbild" : "nach Kante oder Rahmen"}`); const shot = training.shots.at(-1); reports.add(`anlernen-${shot.finish}-${shot.id}-${Date.now()}.jpg`, shot.blob, () => { training.done([shot]); showTraining(); if ($("trainDialog").open) fillTraining(); }); }
  if (ok) { beep("high"); setStatus(`${sure ? card.name : "Karte"} gespeichert. Nächste Karte`, "good", 3); } else { beep("low"); setStatus("Bild ließ sich nicht speichern. Karte neu hinlegen", "warn", 4); }
  showTraining();
}
function showTraining() {
  const a = training.active;
  $("training").hidden = !a;
  if (a) $("training").textContent = `Anlernen: ${FINISHES[a.finish]} · ${training.counts()[a.finish] ?? 0}`;
}
function fillTraining() {
  const n = training.counts();
  $("trainCount").textContent = `Bisher gesammelt: ${Object.entries(FINISHES).map(([k, t]) => `${n[k] ?? 0} ${t}`).join(", ")}. ${reports.ready() ? `Noch nicht gesendet: ${training.shots.length}. Die Bilder gehen von selbst an deinen privaten Speicher.` : `Noch nicht geteilt: ${training.shots.length}. Bilder gehen beim Neuladen der Seite verloren.`}`;
  $("trainShare").hidden = !training.shots.length; const pack = training.pack.length; $("trainShare").textContent = pack < training.shots.length ? `Die ersten ${pack} von ${training.shots.length} Bildern teilen` : `${pack} ${pack === 1 ? "Bild" : "Bilder"} teilen`;
  $("trainAgain").hidden = !training.last.length;
}
$("train").onclick = $("training").onclick = () => { fillTraining(); $("trainDialog").returnValue = ""; $("trainDialog").showModal(); };
$("trainDialog").onclose = () => {
  const v = $("trainDialog").returnValue;
  if (v === "start") { training.start($("trainFinish").value); goTo("scan"); light.reset(performance.now() / 1000); setLight(false); } else if (v === "stop") training.stop();
  showTraining();
};
async function shareTraining(pack, again) {
  try {
    const trainFiles = training.files(pack);
    if (navigator.canShare?.({ files: trainFiles })) await navigator.share({ files: trainFiles });
    else for (const f of trainFiles) { const url = URL.createObjectURL(f); element("a", { href: url, download: f.name }).click(); setTimeout(() => URL.revokeObjectURL(url), 10000); await new Promise(r => setTimeout(r, 200)); }
    if (!again) training.done(pack);
    fillTraining();
  } catch (error) { if (error.name !== "AbortError") $("trainCount").textContent = "Teilen hat nicht geklappt. Versuch es noch mal."; }
}
$("trainShare").onclick = () => shareTraining(training.pack, false);
$("trainAgain").onclick = () => shareTraining(training.last, true);

/** Steht die Sicherung still, sagt es die App dort, wo gescannt wird, und nicht erst in der Sammlung. */
function showTrouble() {
  const text = collection?.backupTrouble() ?? null;
  for (const id of ["homeTrouble", "scanTrouble"]) { $(id).hidden = !text; $(id).querySelector("span").replaceChildren(...(text ? [element("b", { textContent: text[0] }), element("small", { textContent: text[1] })] : [])); }
}
/** Hält die Sammlung passend zur Scan-Liste: genau ein Exemplar je Scan, auch nach einer Korrektur. */
function book(item) {
  if (item.booked === item.card) return;
  const at = Date.parse(item.at), before = item.booked && item.card ? collection.copyOf(item.entry, item.booked, at) : null; if (item.booked) collection.remove(item.entry, item.booked, at);
  item.booked = item.card; item.entry = item.card ? collection.add(item.card, item.language, settings.finish, item.guessed, at, item.wrong ? null : item.proof) : null;
  if (before && item.entry) item.entry = collection.keepState(item.entry, item.card, at, before) ?? item.entry; // der Zustand gehört zur Karte in der Hand, nicht zum Namen
}
/** Eine Entscheidung von Hand, die sich zehn Sekunden lang zurücknehmen lässt: Scan, Sammlung und Gelerntes stehen dann wieder wie vorher. */
function byHand(item, text, change) {
  const { card = null, finish = null, damage = null, verdict = null, wrong = null, language = null, guessed = false, booked = null, entry = null } = item, at = Date.parse(item.at), copy = booked ? collection.copyOf(entry, booked, at) : null, learned = [...matcher.learned.list];
  change();
  collection.offerUndo(text, () => {
    if (item.booked) collection.remove(item.entry, item.booked, at);
    Object.assign(item, { card, finish, damage, verdict, wrong, language, guessed, booked: copy ? booked : null, entry: copy ? collection.returnCopy(copy) : null });
    matcher.learned.reset(learned); relearn(); save(); render(); if (reviewing) nextReview();
  }, $("reviewDialog").open ? $("reviewDialog") : document.body);
}

/** Merkt sich das Kamerabild der letzten Fehlschläge mit eingezeichnetem Rahmen. Nur im Arbeitsspeicher, geteilt wird es erst auf Knopfdruck. */
const proofs = [];
function takeProof(id, number) {
  const w = 1080, f = w / view.vw, h = Math.round(view.vh * f), c = canvas(w, h), x = c.getContext("2d"), r = view.region, m = view.m / view.k;
  x.drawImage(video, 0, 0, w, h);
  x.strokeStyle = "#f0f"; x.lineWidth = 3; x.strokeRect((r.x + m) * f, (r.y + m) * f, (r.w - 2 * m) * f, (r.h - 2 * m) * f);
  c.toBlob(blob => { c.width = 0; if (!blob) return; reports.add(`scan-${number}.jpg`, blob); proofs.push({ id, blob }); if (proofs.length > (settings.test ? 8 : 4)) proofs.shift(); render(); }, "image/jpeg", 0.8);
}

const thumbs = [canvas(189, 264), canvas(126, 176)]; // immer dieselben, iOS gibt den Speicher alter Zeichenflächen spät frei
/** Größeres Bild für die Live-Ansicht. Klappt es nicht, etwa weil der Speicher voll ist, geht das Scannen ohne weiter. */
const liveCanvas = [1, 2].map(() => document.createElement("canvas"));
function livePicture(data, width, height) { try { const [c, d] = liveCanvas; c.width = width; c.height = height; c.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0); d.width = 252; d.height = 352; d.getContext("2d").drawImage(c, 0, 0, 252, 352); return d.toDataURL("image/jpeg", 0.7); } catch { return null; } }
function thumbnail(buffer) {
  const [c, small] = thumbs;
  c.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(buffer), 189, 264), 0, 0);
  small.getContext("2d").drawImage(c, 0, 0, 126, 176);
  return small.toDataURL("image/jpeg", 0.65);
}

/** Liest sofort, auch wenn die Seite von selbst keine Karte bemerkt. Bis zu vier Aufnahmen. */
$("read").onclick = async () => {
  if (!view || isManual || !isReady) return;
  isManual = true; setStatus("Wird erkannt …", "", 10);
  const start = performance.now(), all = new Accumulator();
  try {
    for (let attempt = 0; ; attempt++) {
      const found = findCard(grab(smallContext, SMALL), guideIn(SMALL)), result = await read(shotFor(found, attempt));
      all.add(evidenceOf(result));
      const evidence = all.merged, r = matcher.recognize(evidence);
      if (r.kind === "confident" && (r.settled || r.matches[0].nameSimilarity >= 0.9 || all.support(r.matches[0].card.number) > 1) || attempt >= 3) {
        if (!engine.adopt(r.matches[0]?.card.id ?? "?", lastCard?.hash ?? [0, 0], lastCard?.cells) && r.kind === "confident") { setStatus(`${r.matches[0].card.name} hast du gerade gescannt`, "good", 2.5); break; }
        conclude({ type: r.kind === "confident" ? "accepted" : "review", matches: r.matches, reason: r.reason, evidence, attempts: attempt + 1 }, result, performance.now() - start);
        break;
      }
    }
  } catch (error) { note("Fehler", `Lesen: ${error.message}`); setStatus("Das hat nicht geklappt. Versuch es noch mal", "warn", 3); }
  isManual = false;
};

let quietFrom = 0; // Ende des letzten Tons: Der Wertton wartet darauf, die Meldung zum Scan kommt immer sofort
function valueTone(level, always = false) {
  if (!settings.sound && !always || !audio) return;
  const at = Math.max(audio.currentTime, Math.min(quietFrom, audio.currentTime + 1.5)); quietFrom = at + play(audio, level, at) + 0.12;
}
function beep(kind) {
  if (settings.sound && audio) quietFrom = Math.max(quietFrom, audio.currentTime + play(audio, kind) + 0.12);
}

// MARK: Liste

const element = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e; };
{ // Neuigkeiten nach einem Update, beim allerersten Öffnen nicht
  let seen, before; try { seen = localStorage.getItem("neuigkeiten"); before = localStorage.getItem("einstellungen"); } catch { /* privater Modus */ }
  const done = () => { $("homeNews").hidden = true; try { localStorage.setItem("neuigkeiten", APP_VERSION.number); } catch { /* privater Modus */ } };
  $("homeNews").querySelector("h2").textContent = `Neu in Version ${APP_VERSION.number}`; $("homeNews").querySelector("ul").replaceChildren(...APP_NEWS.map(textContent => element("li", { textContent })));
  $("newsDone").onclick = done; if (seen !== APP_VERSION.number) { if (seen || before) $("homeNews").hidden = false; else done(); }
}
const label = id => { const c = matcher?.byID.get(id); return c ? matcher.plainEnergies.includes(c) ? { name: c.name, sub: "Nur wenn auf der Karte keine Nummer steht" } : { name: c.name, sub: `${c.set.name} · ${c.local}${c.set.official ? `/${c.set.official}` : ""}` } : { name: id, sub: "" }; };

/** Das Protokoll teilt man in den Einstellungen unter „Erweitert“. */
function shareState() { $("share").textContent = settings.test && sheets.length || proofs.some(p => items.some(i => i.id === p.id)) ? "Protokoll + Bilder teilen" : "Protokoll teilen"; $("share").disabled = !items.length; }
const moment = at => `${new Date(at).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })} Uhr`;
let shownItems = 40, unseen = false;
const rows = new WeakMap();
/** Muss diese Karte noch angesehen werden? Sicher erkannte sind schon gezählt, nach ihnen fragt nur der Testmodus. */
const isOpen = i => !i.verdict && (settings.test || !i.card);
function render() {
  if (tab !== "scan") { unseen = true; return; }
  const pile = pileOf(items, settings.pileFrom); $("count").firstElementChild.textContent = pile.toLocaleString("de-DE"); $("count").classList.toggle("many", pile > 999); const pileWorth = settings.test || !pile ? "" : collection?.pileWorth(items.slice(0, pile).filter(i => !judging.has(i))) ?? ""; $("count").lastElementChild.textContent = pileWorth; $("count").ariaLabel = `${pile} im Stapel${pileWorth && `, Wert ${pileWorth}`}. Tippen, um neu zu zählen`;
  $("testBar").hidden = !settings.test;
  $("mode").hidden = !settings.test;
  for (const b of document.querySelectorAll("#mode button")) b.setAttribute("aria-pressed", (b.dataset.mode === "test") === settings.test);
  const waiting = items.filter(isOpen), known = waiting.filter(i => i.card).length;
  $("quick").hidden = !settings.test || !waiting.length; $("reviewTop").hidden = settings.test || !waiting.length; $("reviewTop").textContent = `${waiting.length.toLocaleString("de-DE")} prüfen`; $("review").textContent = `Karten prüfen (${waiting.length})`; $("allRight").hidden = !known;
  shareState(); $("empty").hidden = items.length > 0;
  const show = (item, tag) => { // unveränderte Zeilen behalten, sonst entstünde bei jedem Scan die ganze Liste samt Bildern neu
    const guard = shield(item), worth = price(item), state = [tag, worth, item.card, item.finish, item.language, item.guessed, item.verdict, item.wrong, item.reason, guard, item.image?.length, item.image?.slice(-40), item.damage, !!collection?.collection.get(item.entry), item.booked, label(item.card ?? item.candidates[0]).name].join("|"), before = rows.get(item);
    if (before?.state === state) return before.node;
    const { name, sub } = item.card ? label(item.card) : { name: "Nicht sicher erkannt", sub: item.candidates[0] ? `Vielleicht ${label(item.candidates[0]).name}` : "Kein Vorschlag" };
    const text = element("div", {}, element("strong", { textContent: name }), element("span", { className: "sub", textContent: [sub, item.card && item.finish, item.card && languages[item.language] && languages[item.language] + (item.guessed ? " (angenommen)" : "")].filter(Boolean).join(" · ") }));
    if (item.at) text.append(element("time", { className: "sub", dateTime: item.at, textContent: moment(item.at) }));
    if (guard || worth) text.append(element("div", { className: `guard ${/Toploader|Premium/.test(guard) ? "strong" : ""}` }, ...(worth ? [element("b", { textContent: worth })] : []), ...(guard ? [element("span", { textContent: guard })] : [])));
    if (item.damage && item.card === item.booked) text.append(collection.collection.get(item.entry) ? element("button", { type: "button", className: "harmed", textContent: `Mögliche Schäden: ${item.damage}`, onclick: () => collection.show1(item.entry) }) : element("div", { className: "why", textContent: `Mögliche Schäden: ${item.damage}` }));
    if (item.reason && !item.verdict) text.append(element("div", { className: "why", textContent: item.reason }));
    const actions = element("div", { className: "actions" });
    if (item.verdict) {
      const words = { richtig: ["right", "✓ Richtig erkannt"], korrigiert: ["wrong", item.wrong ? `✗ War falsch: ${label(item.wrong).name}` : "Von Hand gewählt"], unbekannt: ["wrong", "✗ Karte nicht gefunden"] }[item.verdict];
      actions.append(element("span", { className: `verdict ${words[0]}`, textContent: words[1] })); if (!settings.test) actions.append(element("button", { type: "button", className: "change", textContent: "Ändern", ariaLabel: `${name} ändern`, onclick: () => choose(item) }));
    } else if (item.card && !settings.test) actions.append(element("button", { type: "button", className: "change", textContent: "Ändern", ariaLabel: `${name} ändern`, onclick: () => choose(item) }));
    else if (item.card) actions.append(element("button", { type: "button", className: "yes", textContent: "✓", ariaLabel: `${name}: richtig`, onclick: () => { item.verdict = "richtig"; teach(item); save(); render(); } }), element("button", { type: "button", className: "no", textContent: "✗", ariaLabel: `${name}: falsch`, onclick: () => choose(item) }));
    else actions.append(element("button", { type: "button", textContent: "Auswählen", ariaLabel: "Karte auswählen", onclick: () => choose(item) }));
    const node = element(tag, { className: "scan" }, item.image ? element("img", { src: item.image, alt: "" }) : element("div", { className: "noimg" }), text, actions); rows.set(item, { state, node });
    return node;
  };
  // Die letzte Karte steht groß direkt unter der Kamera, die übrigen darunter.
  $("last").hidden = !items.length; $("last").replaceChildren(...items.slice(0, 1).map(i => show(i, "div")));
  $("earlier").hidden = !items.length; $("earlier").firstElementChild.textContent = items.length > 1 ? "Davor gescannt" : "";
  $("list").replaceChildren(...items.slice(1, shownItems).map(i => show(i, "li")));
  $("older").hidden = items.length <= shownItems; $("older").textContent = `Ältere zeigen (${items.length - shownItems})`;
}
$("older").onclick = () => { shownItems += 100; render(); };

/** Neues aus Bestätigungen und Korrekturen sofort beim Erkennen benutzen, hier und im Hintergrundprozess. */
function relearn() {
  const list = matcher.learned.pictures(); matcher.looks.learn(list); ask({ type: "learn", list }).catch(() => {});
  const { pictures, pairs } = matcher.learned.counts;
  $("learned").textContent = pictures || pairs ? `Gemerkt: ${pairs} ${pairs === 1 ? "Verwechslung" : "Verwechslungen"}, ${pictures} ${pictures === 1 ? "eigenes Vergleichsbild" : "eigene Vergleichsbilder"}.` : "Noch keine gemerkt"; $("forget").hidden = !pictures && !pairs;
}
/** Einzeln bestätigte Karten und, von selbst (auto), sicher gelesene Karten ohne Katalogbild. Nichts aus dem Testmodus. */
function teach(item, auto = false) {
  if (settings.test || !matcher.learned.teach({ id: item.id, card: item.card, wrong: item.wrong ?? null, mark: item.mark ?? null, auto })) return;
  note("Gelernt", () => item.wrong ? `${item.wrong} war in Wirklichkeit ${item.card}` : `${item.card} ${auto ? "von selbst gemerkt" : "bestätigt"}`); relearn();
}

/** Trägt die richtige Karte von Hand ein. */
function assign(item, id) {
  if (item.card && item.card !== id) item.wrong = item.card;
  item.card = id; item.finish = null; item.damage = null; item.verdict = item.wrong || item.reason ? "korrigiert" : "richtig";
  const { language, guessed } = matcher.tongue(null, matcher.byID.get(id)); [item.language, item.guessed] = item.tongues?.[id] ?? [language, guessed]; // was auf der Karte zu lesen war, sonst die Annahme
  teach(item); book(item); save(); render();
}

function choose(item) {
  const show = cards => $("options").replaceChildren(...cards.map(c => {
    const { name, sub } = label(c.id);
    return element("li", {}, element("button", { type: "button", onclick: () => {
      byHand(item, `${name} eingetragen`, () => assign(item, c.id)); $("pick").close("done");
    } }, name, element("small", { textContent: sub })));
  }));
  const suggestions = [...new Set([...matcher.numberedEnergies((item.lines ?? []).map(l => l[0])), ...item.candidates.map(id => matcher.byID.get(id))])].filter(c => c && c.id !== item.card);
  const kinds = !settings.test && item.card && item.entry ? collection.kinds(item.entry, item.card, Date.parse(item.at)) : []; // falsche Ausführung: gleich hier richtigstellen
  $("kinds").hidden = $("pickOther").hidden = kinds.length < 2; $("pickTitle").textContent = kinds.length > 1 ? label(item.card).name : "Welche Karte ist es?";
  $("kinds").replaceChildren(...kinds.map(k => element("button", { type: "button", ariaPressed: k.now, onclick: () => {
    const entry = collection.setKind(item.entry, item.card, Date.parse(item.at), k.id); if (entry) { item.entry = entry; item.finish = k.name; save(); render(); }
    $("pick").close("done");
  } }, k.name, element("small", { textContent: k.price }))));
  $("search").value = ""; show(suggestions);
  $("search").oninput = () => show($("search").value.trim() ? matcher.search($("search").value) : suggestions);
  $("search").onkeydown = e => { if (e.key === "Enter") e.preventDefault(); };
  $("pick").returnValue = "";
  $("pick").onclose = () => {
    if ($("pick").returnValue !== "none") return;
    byHand(item, item.card ? `${label(item.card).name} entfernt` : "Als nicht gefunden markiert", () => { item.wrong = item.card; item.card = null; item.verdict = "unbekannt"; teach(item); book(item); save(); render(); });
  };
  $("pick").showModal();
}

/** @param log eigener Verlauf für Fehlerberichte, sonst zählt der des Testmodus */
function report(log = null) {
  const n = v => items.filter(v).length;
  const head = [`Foliant Protokoll · Version ${APP_VERSION.number} (${APP_VERSION.date}) · ${new Date().toLocaleString("de-DE")}`, `Gerät: ${navigator.userAgent}`, `Kamera: ${video.videoWidth}×${video.videoHeight}, Zoom ${settings.zoom}, verschoben ${Math.round(settings.shiftX * 100)}|${Math.round(settings.shiftY * 100)} %, Kartenständer ${settings.stand ? "an" : "aus"}, Rechenkerne ${threads}, Linse „${stream?.getVideoTracks()[0]?.label ?? "–"}“`, `Sammlung: ${collection?.collection.count ?? 0} Karten, Sicherung ${collection?.cloud.state ?? "aus"}, geöffnet ${navigator.standalone ? "vom Startbildschirm" : "im Browser"}`, `Objektive: ${lensNote || "–"}`,
    `Scans ${items.length} · richtig ${n(i => i.verdict === "richtig")} · falsch erkannt ${n(i => i.wrong)} · zur Prüfung ${n(i => i.reason)} · nicht bewertet ${n(i => !i.verdict)}`];
  const test = settings.test ? ["\n=== TESTMODUS ===", `Beginn ${new Date(testLog.start).toLocaleString("de-DE")}, Dauer ${Math.round((Date.now() - testLog.start) / 1000)} s`, ...summary(items, id => label(id).name, testLog.placed), "", "=== EINSTELLUNGEN ===", JSON.stringify(settings), `Bild ${view ? `${view.W}×${view.H}, Rahmen ${Math.round(view.region.x)}|${Math.round(view.region.y)} ${Math.round(view.region.w)}×${Math.round(view.region.h)} im Kamerabild` : "–"}`, `Kamera ${JSON.stringify(stream?.getVideoTracks()[0]?.getSettings?.() ?? {}, (k, v) => /Id$/.test(k) ? undefined : v)}`, "", "=== SCANS ==="] : [];
  const run = log ?? (settings.test ? testLog : null), lines = log ? log.lines.slice(-1500) : run?.lines, gone = run ? run.dropped + run.lines.length - lines.length : 0;
  const history = run ? ["\n=== VERLAUF ===", ...(gone ? [`(${gone} ältere Zeilen entfernt)`] : []), ...lines] : [];
  return [...head, ...test, ...[...items].reverse().map((i, k) => [`\n#${k + 1} ${i.verdict ?? "nicht bewertet"}: ${i.card ? `${i.card} ${label(i.card).name}` : "–"}${i.wrong ? ` (erkannt als ${i.wrong} ${label(i.wrong).name})` : ""}${i.reason ? ` [${i.reason}]` : ""}`,
    `  ${i.attempts} Aufnahmen, Lesen ${i.ms} ms, gesamt ${i.total} ms, Kartenbreite ${i.pixels} px${i.size ? `, Karte ${i.size} % des Rahmens` : ""}${i.loose ? ", nach Text ausgerichtet" : ""}${i.bright != null ? `, Helligkeit ${i.bright}${i.lit ? " mit Licht" : ""}` : ""}${i.levels ? `, Karte ${i.levels[0]}, Umgebung ${i.levels[1] ?? "–"}` : ""}${i.ev ? `, Belichtung ${i.ev.toFixed(1)}` : ""}`, `  Vorschläge: ${i.candidates.slice(0, 4).join(", ")}`, ...(i.looks ? [`  Bild: ${i.looks.map(l => l.join(" ")).join(", ")}${i.symbol ? ` · Symbol: ${i.symbol.map(l => l.join(" ")).join(", ")}${i.net ? `, Netz ${i.net.map(l => l.join(" ")).join(", ")}` : ""}` : ""}`] : []), ...(i.shine ? [`  Ausführung: ${i.shine}`] : []), ...(i.lamp ? [`  Lampe: ${i.lamp}`] : []), ...(i.more ? i.more.map(l => `  ${l}`) : []), ...(settings.test ? [`  Uhrzeit ${new Date(i.at).toLocaleTimeString("de-DE")}, Sprache ${i.language ?? "offen"}, Ausführung ${i.finish ?? "offen"}, Schutz ${shield(i) ?? "–"}`] : []), ...(i.lines ?? []).map(l => `  ${l[1]} ${l[2]} „${l[0]}“`)].join("\n")), ...history].join("\n");
}
$("share").onclick = async () => {
  const text = report(), file = new File([text], "scanner-protokoll.txt", { type: "text/plain" }), order = [...items].reverse();
  const jpeg = (blob, name) => new File([blob], `${name}.jpg`, { type: "image/jpeg" });
  const images = [...(settings.test ? sheets : []).flatMap((s, k) => s.blob ? [jpeg(s.blob, `test-bilder-${k + 1}`)] : []), ...proofs.filter(p => order.some(i => i.id === p.id)).map(p => jpeg(p.blob, `scan-${order.findIndex(i => i.id === p.id) + 1}`))];
  try {
    if (images.length && navigator.canShare?.({ files: [file, ...images] })) await navigator.share({ files: [file, ...images] });
    else if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
    else { await navigator.clipboard.writeText(text); $("share").textContent = "Kopiert"; setTimeout(shareState, 2000); }
  } catch (error) { if (error.name !== "AbortError") note("Fehler", `Teilen: ${error.message}`), $("share").textContent = "Teilen hat nicht geklappt"; setTimeout(shareState, 3000); }
};

// MARK: Schnell prüfen

/** Zeigt eine Karte nach der anderen: erst die unerkannten, dann die übrigen in der Reihenfolge des Stapels. Wischen oder tippen. */
let reviewing = null;
function nextReview() {
  const left = items.filter(i => isOpen(i) && !reviewing.skipped.has(i.id)).reverse(), item = left.find(i => !i.card) ?? left[0], card = $("reviewCard"), button = (textContent, className, onclick) => element("button", { type: "button", textContent, className, onclick });
  card.style.transform = ""; reviewing.item = item;
  if (!item) {
    const n = items.filter(isOpen).length;
    $("reviewCount").textContent = ""; $("reviewActions").replaceChildren(button("Fertig", "main", () => $("reviewDialog").close()));
    card.replaceChildren(element("h2", { textContent: n ? n === 1 ? "1 Karte noch offen" : `${n} Karten noch offen` : "Alles geprüft" }), element("p", { className: "sub", textContent: n ? settings.test ? "Du findest sie unter „Scannen“." : "Du findest sie auf der Startseite." : settings.test ? "Du kannst jetzt das Protokoll teilen, in den Einstellungen unter „Erweitert“." : "Deine Sammlung ist auf dem neuesten Stand." })); return;
  }
  $("reviewCount").textContent = left.length === 1 ? "Letzte Karte" : `Noch ${left.length} Karten`;
  const scan = item.image ? element("img", { src: item.image, alt: "Dein Scan" }) : element("div", { className: "nopicture", textContent: "Kein Bild gespeichert" });
  const original = id => { // Kartendaten kommen notfalls erst aus dem Netz
    const box = element("div"), put = info => box.replaceChildren(collection.picture({ card: id, language: item.language }, info, false));
    put(collection.cards.info(id)); if (!collection.cards.info(id)) collection.cards.load(id).then(put).catch(() => {});
    return box;
  };
  const skip = button("Überspringen", "", () => { reviewing.skipped.add(item.id); nextReview(); });
  if (item.card) {
    const { name, sub } = label(item.card);
    card.replaceChildren(element("div", { className: "pair" }, element("figure", {}, scan, element("figcaption", { className: "sub", textContent: "Dein Scan" })), element("figure", {}, original(item.card), element("figcaption", { className: "sub", textContent: "Erkannt als" }))),
      element("div", {}, element("h2", { textContent: name }), element("p", { className: "sub", textContent: [sub, item.finish, languages[item.language]].filter(Boolean).join(" · ") })), element("p", { className: "sub", textContent: "Wische nach rechts für richtig, nach links für falsch" }));
    $("reviewActions").replaceChildren(button("✗ Falsch", "no", () => judgeReview(false)), button("✓ Richtig", "yes", () => judgeReview(true)));
  } else {
    const ids = item.candidates.filter(id => matcher.byID.has(id)).slice(0, 4);
    card.replaceChildren(element("div", { className: "ask" }, element("figure", { className: "one" }, scan), element("div", {}, element("h2", { textContent: "Welche Karte ist es?" }), element("p", { className: "why", textContent: item.reason ?? "" }))),
      element("div", { className: "picks" }, ...ids.map(id => element("button", { type: "button", onclick: () => { byHand(item, `${label(id).name} eingetragen`, () => assign(item, id)); nextReview(); } }, original(id), label(id).name, element("small", { className: "sub", textContent: ` ${matcher.byID.get(id).local}` })))));
    $("reviewActions").replaceChildren(skip, button("Andere suchen", "", () => choose(item)));
  }
}
function judgeReview(right) {
  const item = reviewing?.item; if (!item?.card) return;
  if (right) { item.verdict = "richtig"; teach(item); save(); render(); nextReview(); } else { $("reviewCard").style.transform = ""; choose(item); }
}
$("review").onclick = $("reviewTop").onclick = () => { reviewing = { skipped: new Set() }; $("reviewDialog").showModal(); nextReview(); };
{ // Der nächste Stapel kommt ohne Pause: Zahl antippen. Noch einmal tippen nimmt es zurück.
  let before = "";
  $("count").onclick = () => {
    if (pileOf(items, settings.pileFrom)) { before = settings.pileFrom; settings.pileFrom = new Date().toISOString(); setStatus("Neuer Stapel. Noch mal tippen nimmt es zurück", "", 4); }
    else if (settings.pileFrom) { settings.pileFrom = before; before = ""; setStatus("Es wird weitergezählt", "", 2); }
    saveSettings(); render();
  };
}
$("reviewClose").onclick = () => $("reviewDialog").close();
$("reviewDialog").addEventListener("close", e => { if (e.target === $("reviewDialog")) { reviewing = null; if ($("reviewDialog").contains($("undo"))) document.body.append($("undo")); } });
$("pick").addEventListener("close", () => { if (reviewing) nextReview(); });
$("reviewCard").onpointerdown = e => {
  if (!reviewing?.item?.card || e.target.closest("button")) return;
  const card = $("reviewCard"), move = m => { const x = m.clientX - e.clientX; card.style.transform = `translateX(${x}px) rotate(${x / 40}deg)`; };
  const stop = m => { card.onpointermove = card.onpointerup = card.onpointercancel = null; const x = m.clientX - e.clientX; if (m.type === "pointerup" && Math.abs(x) > 90) judgeReview(x > 0); else card.style.transform = ""; };
  card.setPointerCapture(e.pointerId); card.onpointermove = move; card.onpointerup = card.onpointercancel = stop;
};
$("allRight").onclick = () => {
  const rest = items.filter(i => i.card && !i.verdict);
  if (!confirm(`${rest.length === 1 ? "1 erkannte Karte" : `${rest.length} erkannte Karten`} als richtig markieren?`)) return;
  for (const i of rest) i.verdict = "richtig"; save(); render();
};

// MARK: Testmodus

/** Alles, was die Erkennung bei einer einzelnen Aufnahme gesehen hat. */
function describeRead(shot, result, e) {
  const r = matcher.recognize(e), top = matcher.looks.top(e.looks, 3).map(m => `${m.card.id} ${m.score.toFixed(2)}`).join(", ");
  return [`Aufnahme ${engine.attempts + 1}, ${result.ms} ms, ${shot.places.length} mögliche Lagen, genommen ${(result.place ?? 0) + 1}, ${result.fitted ? `am Katalogbild ausgerichtet ${result.fitted.toFixed(2)}` : shot.loose ? "nach Text" : "nach Kante"}${result.fits != null ? `, ${shot.rows.length} Kandidaten verglichen, beste ${result.fits.toFixed(2)}` : ""}, Breite ${Math.round(result.size)} px`, `Nummern ${e.numbers.map(n => `${n.number}/${n.total ?? "?"}`).join(" ") || "–"}${result.closer?.length ? ` (vergrößert: ${result.closer.join(" ")})` : ""}`, `Namen ${e.names.join(" ") || "–"}`, `Set ${e.codes.join(" ") || "–"}`, `KP ${e.hp ?? "–"}`, `Jahr ${e.year ?? "–"}`, e.energy ? "Energie" : "", `Bild ${top}`,
    result.doubt != null ? `Kanten ${result.doubt < 1 ? "sicher" : "unsicher"} (${Number.isFinite(result.doubt) ? result.doubt.toFixed(2) : "–"})${result.signs && matcher.signs ? `, Set-Symbol ${[...matcher.signs.keys()].map((id, i) => [id, result.signs[i]]).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([id, v]) => `${id} ${Math.round(Math.exp(v) * 100)} %`).join(", ")}` : ""}` : "",
    result.jubilee?.score >= 0.5 ? `Jubiläumszeichen ${result.jubilee.score.toFixed(2)}${result.jubilee.kind ? ` (${result.jubilee.kind})` : ""}` : "",
    result.body?.length ? `Kartentext „${result.body.map(l => l.text).join(" / ").slice(0, 160)}“ (${result.bodyMs} ms)` : "",
    `Urteil ${{ confident: "sicher", ambiguous: "unklar", none: "nichts" }[r.kind]}${r.reason ? ` (${r.reason})` : ""} ${r.matches.slice(0, 2).map(m => `${m.card.id} ${m.score.toFixed(2)}`).join(", ")}`].filter(Boolean).join(" · ");
}
const detail = ({ matches, evidence: e }) => [`Zusammen: Nummern ${e.numbers.map(n => `${n.number}/${n.total ?? "?"}`).join(" ") || "–"} · Namen ${e.names.join(" ") || "–"} · Set ${e.codes.join(" ") || "–"} · KP ${e.hp ?? "–"} · Jahr ${e.year ?? "–"} · Sprache ${e.languageCode ?? e.languageHints.join("/") ?? "–"}`,
  ...matches.slice(0, 5).map(m => `Kandidat ${m.card.id} ${m.card.name}: Punkte ${m.score.toFixed(2)}, Name ${m.nameSimilarity.toFixed(2)}, Nummer ${m.numberMatches ? "ja" : "nein"}, Set ${m.setConfirmed ? "ja" : "nein"}${m.looks != null ? `, Bild ${m.looks.toFixed(2)}` : ""}`)];

/** Bilder aller Test-Scans, je neun auf einem Blatt. Nur im Arbeitsspeicher; fertig vorbereitet, weil iOS nach dem Tippen nicht wartet. */
let sheets = [], trial = new Collection();
function takeSheet(item, number) {
  const r = view.region, m = view.m / view.k, grow = 0.18, part = { x: r.x - r.w * grow, y: r.y - r.h * grow, w: r.w * (1 + 2 * grow), h: r.h * (1 + 2 * grow) }, w = 480, h = 660, f = w / part.w;
  let s = sheets.at(-1);
  if (!s || s.count === 9) {
    if (s) s.canvas = null;
    s = { canvas: canvas(w * 3, (h + 34) * 3), count: 0, blob: null, number: Math.floor((number - 1) / 9) + 1 }; const x = s.canvas.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, w * 3, (h + 34) * 3);
    sheets.push(s); if (sheets.length > 8) sheets.shift();
  }
  const x = s.canvas.getContext("2d"), a = s.count % 3 * w, b = Math.floor(s.count / 3) * (h + 34), cell = canvas(w, Math.round(part.h * f)), c = cell.getContext("2d"); s.count++;
  paint(c, part, cell.width, cell.height); c.strokeStyle = "#f0f"; c.lineWidth = 2; c.strokeRect((r.x + m - part.x) * f, (r.y + m - part.y) * f, (r.w - 2 * m) * f, (r.h - 2 * m) * f);
  x.save(); x.beginPath(); x.rect(a, b, w, h + 34); x.clip();
  x.fillStyle = "#000"; x.font = "22px sans-serif"; x.fillText(`#${number} ${item.card ? `${item.card} ${label(item.card).name}` : `? ${item.reason ?? ""}`}`, a + 6, b + 25); x.drawImage(cell, a, b + 34);
  x.restore(); s.canvas.toBlob(blob => { if (blob) { s.blob = blob; reports.add(`test-bilder-${s.number}.jpg`, blob); render(); } }, "image/jpeg", 0.8);
}
function newTest() {
  reports.begin(); items = []; testLog = new TestLog(); sheets = []; proofs.length = 0; $("placed").value = "";
  collection.trial = trial = new Collection(); engine = new ScanEngine(matcher, { stand: settings.stand });
  note("Start", `Version ${APP_VERSION.number}, Kartenständer ${settings.stand ? "an" : "aus"}, Licht ${settings.light}, ${lightNote}`); save(); render();
}
/** Wechselt zwischen echtem Scannen und Test. Jede Seite behält ihre eigene Liste. */
function setTest(on) {
  if (settings.test === on || !collection) return;
  save(); settings.test = on; saveSettings();
  items = stored(listName(), []); shownItems = 40; loadImages(); collection.trial = on ? trial : null; engine = new ScanEngine(matcher, { stand: settings.stand });
  if (on && !items.length) newTest(); else render();
  $("test").checked = on; setStatus(on ? "Test: Nichts kommt in deine Sammlung" : "Scans kommen in deine Sammlung", "good", 3);
}
$("forget").onclick = () => { if (confirm("Alles vergessen, was die App aus deinen Korrekturen gelernt hat? Deine Sammlung bleibt.")) { matcher.learned.clear(); relearn(); } };
$("test").onchange = () => { setTest($("test").checked); $("test").checked = settings.test; };
for (const b of document.querySelectorAll("#mode button")) b.onclick = () => setTest(b.dataset.mode === "test");
/** Schafft Platz für die Sammlung: Bilder der älteren Hälfte der Scans weichen. @returns false, wenn es keine mehr gibt */
function room() {
  if (!settings.test) { if (!lighten(items, 50, 50) && !dropImages()) return false; save(); return true; }
  const list = stored("ergebnisse", []), shown = list.filter(i => i.image); if (!lighten(list, 50, 50) && !shown.length) return false;
  shown.slice(-Math.ceil(shown.length / 2)).forEach(i => { i.image = ""; });
  try { localStorage.setItem("ergebnisse", JSON.stringify(list)); } catch { return false; } return true;
}
/** Mit der Sammlung verschwindet auch die Liste der Scans, die dorthin gehören. @returns macht es rückgängig */
function emptied() {
  const before = settings.test ? stored("ergebnisse", []) : items, put = list => { if (!settings.test) { items = list; loadImages(); save(); render(); } else try { localStorage.setItem("ergebnisse", JSON.stringify(list)); } catch { /* Speicher voll */ } };
  put([]);
  return () => put([...(settings.test ? stored("ergebnisse", []) : items), ...before]);
}
$("testNew").onclick = () => { if (!items.length || confirm("Neuen Test beginnen? Das bisherige Testprotokoll wird gelöscht. Teile es vorher, wenn du es noch brauchst.")) newTest(); };
$("placed").value = testLog.placed ?? "";
$("placed").oninput = () => { const v = $("placed").valueAsNumber; testLog.placed = v >= 0 ? Math.floor(v) : null; save(); };

// MARK: Fehlerberichte

function showReports() {
  $("live").checked = settings.live; $("liveState").textContent = !settings.live ? "Aus. Es wird nichts gesendet." : !collection?.cloud.connected ? "Dafür muss oben „Automatisch sichern“ verbunden sein." : { bereit: "An. Beginnt mit dem nächsten Scan.", gut: `✓ Zuletzt gesendet: ${new Date(live.at).toLocaleTimeString("de-DE")}`, offline: "Keine Verbindung. Wird gleich wieder versucht.", fehler: `Senden klappt nicht: ${live.error}` }[live.state]; if (settings.live && live.direct) $("liveState").textContent = "✓ Direkt mit dem Notebook verbunden";
  $("photos").checked = settings.photos; $("photoState").textContent = !settings.photos ? "Aus. Von neuen Scans wird kein Foto aufgehoben." : !collection?.cloud.connected ? "Dafür muss oben „Automatisch sichern“ verbunden sein." : archive.state === "voll" ? "Auf dem Gerät ist kein Platz für weitere Fotos." : archive.state === "fehler" ? `Hochladen klappt nicht: ${archive.error}` : archive.waiting ? `${archive.waiting} ${archive.waiting === 1 ? "Foto wartet" : "Fotos warten"} auf das Hochladen${archive.state === "offline" ? ", gerade keine Verbindung" : ""}.` : "An. Alle Fotos sind hochgeladen.";
  const cloud = collection?.cloud, on = settings.report, linked = Boolean(cloud?.connected), time = reports.at && new Date(reports.at).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  $("report").checked = on; $("reportNow").hidden = !on || !linked; $("reportNow").disabled = reports.state === "sendet";
  $("reportState").textContent = !linked ? on ? "Es wird nichts gesendet: Verbinde zuerst oben „Automatisch sichern“." : "Dafür muss oben „Automatisch sichern“ verbunden sein." : !on ? "Aus. Es wird nichts gesendet." : { bereit: "An. Der erste Bericht kommt nach dem nächsten Scan.", sendet: "Sendet …", gut: `✓ Zuletzt gesendet: ${time} Uhr`, offline: "Keine Verbindung. Wird später gesendet.", fehler: `Senden klappt nicht: ${reports.error}` }[reports.state];
}
$("report").onchange = () => { settings.report = $("report").checked; saveSettings(); note("Start", `Fehlerberichte an, Version ${APP_VERSION.number}`); showReports(); if (settings.report) { for (const p of proofs.filter(p => items.some(i => i.id === p.id))) reports.add(`scan-${[...items].reverse().findIndex(i => i.id === p.id) + 1}.jpg`, p.blob); reports.send(true); } };
$("photos").onchange = () => { settings.photos = $("photos").checked; saveSettings(); if (settings.photos) archive.start(); showReports(); };
$("live").onchange = () => { settings.live = $("live").checked; saveSettings(); if (!settings.live) live.stop(); else live.touch(); showReports(); };
$("reportNow").onclick = () => reports.send(true);

// MARK: Einstellungen

const markLook = () => { for (const b of document.querySelectorAll("#look button")) b.setAttribute("aria-pressed", b.dataset.look === settings.look); };
for (const b of document.querySelectorAll("#look button")) b.onclick = () => { settings.look = b.dataset.look; saveSettings(); showLook(); markLook(); };
const showSettings = () => { $("test").checked = settings.test; $("sound").checked = settings.sound; $("stand").checked = settings.stand; showLimits(); showShares(); $("finish").value = settings.finish; $("lamp").checked = settings.lampPhoto; markLook(); showReports(); };
// MARK: Ausschnitt einrichten

$("aimOpen").onclick = () => {
  if (!stream) { setStatus("Starte zuerst die Kamera", "warn", 3); return; }
  $("aimZoom").value = settings.zoom; $("aim").hidden = false; document.body.classList.add("aiming"); layout(); draw(null); scrollTo(0, 0); setStatus("Lege eine Karte ins Fach", "", 1e6);
};
/** Verschiebt den Ausschnitt um Bildpunkte der Kamera. */
function moveTo(x, y) {
  settings.shiftX = x / view.vw; settings.shiftY = y / view.vh; layout();
  const [mx, my] = middle(), over = Math.abs(mx - x) > 2 || Math.abs(my - y) > 2;
  settings.shiftX = mx / view.vw; settings.shiftY = my / view.vh;
  setStatus(over ? "Hier endet das Kamerabild. Rücke das Handy etwas" : "Die Karte soll den Rahmen fast füllen", over ? "warn" : "", 1e6);
}
const middle = () => [view.mid[0] - view.vw / 2, view.mid[1] - view.vh / 2];
for (const b of document.querySelectorAll("[data-move]")) b.onclick = () => { const [x, y] = b.dataset.move.split(",").map(Number), [mx, my] = middle(), step = view.guide.w / view.k * 0.06; moveTo(mx - x * step, my - y * step); saveSettings(); };
/** Gründliche Suche: liest das ganze Kamerabild und nimmt nur eine sicher erkannte Karte. @returns { name, quad } im Kamerabild oder null */
async function locateCard() {
  const image = grab(largeContext, Math.min(1800, view.vw), { x: 0, y: 0, w: view.vw, h: view.vh }), g = image.width / view.vw, { width, height } = image, { region } = view;
  await ask({ type: "locate", buffer: image.data.buffer, width, height }, [image.data.buffer]);
  const card = await findByText({ width, height, first: { x: region.x * g, y: region.y * g, w: region.w * g, h: region.h * g } }, {
    probe: async (quad, exact) => { const r = await ask({ type: "probe", quad, exact }); note("Ausrichten", () => `${exact ? "Gegenprobe" : "Suche"} bei ${quad[0].map(Math.round)} Breite ${Math.round(quad[1][0] - quad[0][0])}: ${r.lines.map(l => l.text).join(" | ")}`); return r; },
    align: async (quad, rows) => { const r = await ask({ type: "align", quad, rows }); note("Ausrichten", () => `${rows.length} Karten mit diesem Namen, beste ${matcher.looks.cardAt(r.row).id}, Ähnlichkeit ${r.score.toFixed(2)}, Breite ${Math.round(widthOf(r.quad))}`); return r; }, rows: lines => matcher.rowsByName(parse(lines)),
    card: row => matcher.looks.cardAt(row), recognize: lines => { const r = matcher.recognize(parse(lines)); return r.kind === "confident" ? r.matches[0].card : null; },
  });
  note("Ausrichten", card ? `gefunden: ${card.name}` : "keine Karte sicher erkannt, nichts verstellt");
  return card ? { name: card.name, quad: card.quad.map(p => p.map(v => v / g)) } : null;
}
/** Sucht die Karte im ganzen Kamerabild und stellt Lage und Größe danach ein. */
$("aimAuto").onclick = async () => {
  if (!view) return;
  $("aimAuto").disabled = true; setStatus("Karte wird gesucht …", "", 1e6); await new Promise(r => setTimeout(r, 60));
  try {
    if (settings.light === "auto" && !lit && !$("torch").hidden && lastBright < 110 && await setLight(true)) { light.on = true; await new Promise(r => setTimeout(r, 1000)); }
    const card = await locateCard();
    if (!card) throw new Error();
    const q = card.quad, w = (Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) + Math.hypot(q[2][0] - q[3][0], q[2][1] - q[3][1])) / 2, base = view.k / settings.zoom;
    settings.zoom = Math.min(5, Math.max(1, Math.round(view.guide.w * 0.86 / w / base * 10) / 10)); $("aimZoom").value = settings.zoom; layout();
    moveTo(q.reduce((s, p) => s + p[0], 0) / 4 - view.vw / 2, q.reduce((s, p) => s + p[1], 0) / 4 - view.vh / 2); saveSettings();
    settings.stand = engine.options.stand = true; saveSettings(); // Wer ein Fach einrichtet, scannt im Ständer. Ohne das zählen zwei gleiche Karten nacheinander nur einmal.
    if ($("status").className !== "warn") setStatus(`${card.name} erkannt und ausgerichtet. Tippe auf „Fertig“`, "good", 1e6);
  } catch { setStatus("Keine Karte sicher erkannt, nichts verstellt. Ziehe das Bild mit dem Finger", "warn", 1e6); }
  $("aimAuto").disabled = false;
};
$("aimZoom").oninput = () => { settings.zoom = +$("aimZoom").value; saveSettings(); layout(); };
$("aimReset").onclick = () => { settings.shiftX = settings.shiftY = 0; saveSettings(); layout(); };
$("aimDone").onclick = () => { $("aim").hidden = true; document.body.classList.remove("aiming"); saveSettings(); layout(); engine?.hold(); note("Ausschnitt", `Zoom ${settings.zoom}, verschoben ${(settings.shiftX * 100).toFixed(1)}|${(settings.shiftY * 100).toFixed(1)} %`); lastCells = null; setStatus("Gespeichert", "good", 2); };
$("stage").addEventListener("pointerdown", e => {
  if ($("aim").hidden || !view || e.target.closest("button, input")) return;
  const [midX, midY] = middle(), { k } = view;
  $("stage").setPointerCapture(e.pointerId);
  $("stage").onpointermove = m => { moveTo(midX - (m.clientX - e.clientX) / k, midY - (m.clientY - e.clientY) / k); };
  $("stage").onpointerup = $("stage").onpointercancel = () => { $("stage").onpointermove = $("stage").onpointerup = $("stage").onpointercancel = null; saveSettings(); };
});
const shield = item => item?.card && item.entry && !judging.has(item) ? collection?.guard(item.entry, item.card, Date.parse(item.at)) ?? null : null;
/** Preis der gescannten Karte in Worten. Er wartet wie der Schutz, bis die Ausführung geprüft ist. */
const price = item => item?.card && item.entry && !judging.has(item) ? collection?.worth(item.entry, item.card, Date.parse(item.at)) ?? null : null;
const headline = item => [[label(item.card).name, price(item)].filter(Boolean).join(" · "), shield(item)].filter(Boolean).join(" → ");
const unheard = new WeakSet(); // frisch gescannte Karten, deren Wertton noch aussteht
/** Der Preis kommt oft erst nach dem Scan. Liegt die Karte noch da, steht die Empfehlung auch über dem Kamerabild. */
function priced(card) {
  render(); const item = items[0];
  for (const i of items.slice(0, 6)) if (unheard.has(i) && !judging.has(i)) {
    const level = i.card && i.entry ? collection?.guardLevel(i.entry, i.card, Date.parse(i.at)) : null; if (!level) continue;
    unheard.delete(i); valueTone(level); note("Wertton", `${i.card}: ${level}`);
    if (i !== item && ["toploader", "premium"].includes(level)) setStatus(`Davor: ${headline(i)}`, "good", 5); // die nächste Karte liegt schon da
  }
  if (item?.card === card && engine.phase === "waiting" && !isManual && !flashing && price(item)) setStatus(headline(item), "good", 4);
}
const limitFields = { sleeve: "sleeveFrom", toploader: "topFrom", premium: "premiumFrom" };
function showLimits() {
  for (const [name, id] of Object.entries(limitFields)) $(id).value = settings[name];
  $("noGuard").textContent = `Unter ${settings.sleeve.toLocaleString("de-DE")} €: kein Schutz. Es zählt der Cardmarket-Preis je Karte.`; $("holoSleeve").checked = settings.holoSleeve; $("limitsReset").hidden = settings.holoSleeve && Object.entries(LIMITS).every(([name, v]) => settings[name] === v);
}
function showShares() { for (const name of Object.keys(SHARES)) $(`share${name}`).value = settings.shares[name]; $("sharesReset").hidden = Object.entries(SHARES).every(([name, v]) => settings.shares[name] === v); }
const setShares = shares => { settings.shares = shares; saveSettings(); showShares(); render(); };
for (const name of Object.keys(SHARES)) $(`share${name}`).onchange = () => setShares(withShare(settings.shares, name, $(`share${name}`).valueAsNumber));
$("sharesReset").onclick = () => setShares({ ...SHARES });
const setLimits = limits => { Object.assign(settings, limits); saveSettings(); showLimits(); render(); };
for (const [name, id] of Object.entries(limitFields)) $(id).onchange = () => setLimits(withLimit({ sleeve: settings.sleeve, toploader: settings.toploader, premium: settings.premium }, name, $(id).valueAsNumber));
for (const b of document.querySelectorAll("#tones button")) b.onclick = () => { audio ??= new (window.AudioContext ?? window.webkitAudioContext)(); audio.resume?.(); quietFrom = 0; valueTone(b.dataset.tone, true); };
$("limitsReset").onclick = () => setLimits({ ...LIMITS, holoSleeve: true });
$("holoSleeve").onchange = () => setLimits({ holoSleeve: $("holoSleeve").checked });
$("stand").onchange = () => { settings.stand = $("stand").checked; if (engine) engine.options.stand = settings.stand; saveSettings(); };
$("sound").onchange = () => { settings.sound = $("sound").checked; saveSettings(); };
$("finish").onchange = () => { settings.finish = $("finish").value; saveSettings(); };
$("lamp").onchange = () => { settings.lampPhoto = $("lamp").checked; saveSettings(); };
$("camera").onchange = () => { settings.camera = $("camera").value; settings.ownLens = true; saveSettings(); openCamera().catch(e => (note("Fehler", `Kamera: ${e.message}`), setStatus("Die Kamera startet nicht", "warn", 4))); };
$("clear").onclick = () => { if (items.length && confirm(`${items.length} ${settings.test ? "Test-Scans samt Verlauf" : "Scans aus der Liste"} löschen? Deine Sammlung bleibt erhalten.`)) { settings.test ? newTest() : (items = [], save(), render()); } };
// MARK: Licht

const light = new Light(), modes = { auto: "Auto", an: "An", aus: "Aus" };
let lit = false, quietUntil = 0, lightNote = "noch nicht geschaltet";
function showLight() { $("torchText").textContent = `Licht: ${modes[settings.light]}`; $("torch").setAttribute("aria-pressed", lit); }
async function setLight(on) {
  if (on === lit) { showLight(); return true; }
  quietUntil = performance.now() + 900; // Belichtung pendelt sich ein, das ist kein Kartenwechsel
  try { await stream.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: on }] }); lit = on; lightNote = `${on ? "an" : "aus"} seit ${new Date().toLocaleTimeString("de-DE")} (Helligkeit davor ${lastBright})`; note("Licht", lightNote); showLight(); return true; } catch { setStatus("Licht lässt sich nicht schalten", "warn", 3); return false; }
}
$("torch").onclick = async () => {
  settings.light = { auto: "an", an: "aus", aus: "auto" }[settings.light]; saveSettings(); light.reset(performance.now() / 1000); showLight();
  await setLight(settings.light === "an");
};
let lastLight = null;
/** Waren mehrere Karten hintereinander nicht auf den ersten Blick lesbar, geht das Licht für den ganzen Stapel an. */
function lightForPile(e, attempt) {
  if (attempt || !settings.stand || settings.light !== "auto" || lit || training.active || $("torch").hidden || !lastLight || e.energy || !e.names.length) return;
  const first = matcher.recognize(e).matches[0]; if (!first || first.nameSimilarity < 0.8) return; // leeres Fach
  const read = e.numbers.some(n => n.total != null || /^[A-Z]/.test(n.number)) || e.codes.length > 0 && e.numbers.length > 0;
  if (!light.look(read) || engine.phase !== "reading" || !light.need(performance.now() / 1000, lastLight)) return; // nur solange die Karte noch nicht gezählt ist, sonst sähe sie mit Licht aus wie eine neue
  note("Licht", "Nummern oft unscharf, Licht bleibt für den Stapel an"); engine.more(2); setStatus("Mehr Licht, damit das Bild scharf wird", "", 1.5);
  setLight(true).then(ok => { if (!ok) { light.on = false; settings.light = "aus"; showLight(); } });
}
/** Nach drei Aufnahmen ohne Ergebnis kommt das Licht dazu, auch wenn es noch nicht richtig dunkel ist. */
async function helpWithLight() {
  if (settings.light !== "auto" || !settings.stand || $("torch").hidden || lit || !lastLight || engine.phase !== "reading" || engine.attempts < 3 || seenEnergy()) return;
  if (!light.help(performance.now() / 1000, lastLight)) return;
  engine.more(3); setStatus("Nummer nicht lesbar, Licht geht an", "", 1.5);
  if (!await setLight(true)) { light.on = false; settings.light = "aus"; showLight(); }
}
/** Schaltet im Modus Auto. Beim Anlernen bleibt das Licht aus. */
function watchLight(small, guide, card, moving) {
  const value = brightness(small, guide); lastBright = value.top; lastLight = value;
  if (settings.light !== "auto" || $("torch").hidden || training.active) return;
  const change = light.update(performance.now() / 1000, value, Boolean(card) && ["settling", "reading", "waiting"].includes(engine.phase) || settings.stand && value.top < 70, moving);
  if (!change) return;
  setLight(light.on).then(ok => { if (!ok) { settings.light = "aus"; showLight(); } });
  if (change === "an") setStatus("Licht ist an", "", 1.5); else if (change === "spiegelt") setStatus("Karte spiegelt. Licht ist aus", "warn", 4);
}

/** Zweites Foto mit Lampe: nur im Kartenständer, wo Karte und Handy still liegen. Leuchtet die Lampe schon, ist das zweite Foto das ohne Licht. */
const wantsLamp = card => settings.lampPhoto && settings.stand && !settings.finish && !training.active && !$("torch").hidden && !card.energy;
let flashing = false;
const tinyContext = canvas().getContext("2d", { willReadFrequently: true });
/** Wartet, bis sich die Belichtung eingependelt hat. @returns Millisekunden */
async function steady(least, most) {
  const start = performance.now(); let last = null, calm = 0;
  while (performance.now() - start < most) {
    await new Promise(r => setTimeout(r, 60));
    if (!view) break; // Bereich gewechselt
    const { data } = grab(tinyContext, 48); let change = 0; if (last) for (let i = 1; i < data.length; i += 4) change += Math.abs(data[i] - last[i]);
    calm = last && change / (data.length / 4) < 2 ? calm + 1 : 0; last = data;
    if (calm >= 3 && performance.now() - start >= least) break;
  }
  return Math.round(performance.now() - start);
}
/** Schaltet die Lampe kurz um und nimmt dieselbe Stelle noch einmal auf. Der Ton kommt erst danach, damit die Karte so lange liegen bleibt. */
async function lampShot(double) {
  const { cut } = lastShot, was = lit; flashing = true;
  try {
    if (!await setLight(!was)) { settings.lampPhoto = false; saveSettings(); note("Lampe", "lässt sich nicht schalten"); return null; }
    const on = await steady(500, 1500); if (!view) return null;
    const image = grab(largeContext, Math.min(1800, cut.w), cut);
    await setLight(was); const off = await steady(250, 1200);
    return { image, on, off, was };
  } finally {
    if (lit !== was) await setLight(was);
    flashing = false; quietUntil = performance.now(); beep(double ? "double" : "high"); if (engine.phase === "waiting") setStatus("Passt. Nächste Karte"); if (items[0]) priced(items[0].card);
  }
}
/** Vorerst wird nur gemessen und mitgeschrieben. Grenzwerte gibt es erst, wenn echte Karten sie belegen. */
async function compareLamp(item, crop, quad, { image, on, off, was }) {
  const { width, height } = image, { result: r, second } = await ask({ type: "lamp", photo: keepsPhotos() ? photoName(Date.parse(item.at), !was) : null, swap: was, buffer: image.data.buffer, width, height, quad, crop }), n = v => v == null ? "überstrahlt" : v.toFixed(1);
  item.lamp = r ? `Glitzern Textfeld ${n(r.text)}, Bild ${n(r.picture)}, Deckung ${r.same.toFixed(2)}, Helligkeit ${Math.round(r.before)} → ${Math.round(r.after)}, überstrahlt ${Math.round(r.blown * 100)} %, Zeit ${on}+${off} ms` : `Karte bewegt, nicht messbar, Zeit ${on}+${off} ms`;
  note("Lampe", `${item.card}: ${item.lamp}`); save(); render();
  if (!settings.test) return;
  const c = canvas(2 * crop.width, crop.height), x = c.getContext("2d"), number = items.length - items.indexOf(item);
  (was ? [second, crop] : [crop, second]).forEach((p, k) => x.putImageData(new ImageData(new Uint8ClampedArray(p.data), p.width, p.height), k * crop.width, 0));
  c.toBlob(blob => { c.width = 0; if (blob) reports.add(`lampe-${number}-${item.card}.jpg`, blob); }, "image/jpeg", 0.9);
}

let ev = 0, evRange = null, evAt = 0;
/** Die Kamera richtet sich nach dem hellen Ständer. Erlaubt das Handy es, stellt die App die Belichtung nach der Karte ein, sobald sie gelesen ist. */
async function watchExposure(levels) {
  if (!evRange || !levels || lit || flashing || !settings.stand || engine.phase !== "waiting" || performance.now() - evAt < 1500) return;
  const next = exposureFor(levels.card, ev, evRange); if (next == null) return;
  evAt = performance.now(); quietUntil = evAt + 700;
  try { await stream.getVideoTracks()[0].applyConstraints({ advanced: [{ exposureCompensation: next }] }); note("Belichtung", `${ev.toFixed(1)} → ${next.toFixed(1)} (Karte ${levels.card}, Umgebung ${levels.around ?? "–"})`); ev = next; } catch (e) { evRange = null; note("Belichtung", `nicht steuerbar: ${e.message}`); }
}

// MARK: Bereiche

const views = { home: "homeView", search: "searchView", scan: "scanView", collection: "collectionView", settings: "settingsView" };
function goTo(name) {
  if (tab === name) { if (name === "search") search?.home(); return; }
  if (!collection && (name === "collection" || name === "search")) return; // Karten laden noch
  const before = tab; tab = name;
  for (const o of document.querySelectorAll("#tabs button")) if (o.dataset.tab === name) o.setAttribute("aria-current", "page"); else o.removeAttribute("aria-current");
  for (const [key, id] of Object.entries(views)) $(id).hidden = key !== name;
  scrollTo(0, 0); if (name !== "home") $("mini").hidden = true;
  if (before === "collection") collection.hide();
  if (name === "scan") { if (unseen) { unseen = false; render(); } if (stream) restartCamera(); else if (!$("start").disabled && (items.length || collection.collection.count)) $("start").onclick(); } else stream?.getTracks().forEach(t => t.stop()); // Kamera aus, spart Akku
  if (name === "home") home?.render(); else if (name === "search") search.show(); else if (name === "collection") { offerOld(); collection.show(); } else if (name === "settings") { shareState(); showSettings(); }
}
for (const b of document.querySelectorAll("#tabs button")) b.onclick = () => goTo(b.dataset.tab);
$("scanNow").onclick = $("miniScan").onclick = () => goTo("scan"); $("miniWorth").onclick = () => goTo("collection"); $("firstScan").onclick = () => goTo("scan");
$("manage").onclick = () => { goTo("settings"); $("data").scrollIntoView(); };
/** Scans aus früheren Fassungen, die es noch ohne Sammlung gab. */
function offerOld() {
  const old = settings.test ? [] : items.filter(i => i.card && !i.booked);
  $("adopt").hidden = !old.length; $("adopt").textContent = old.length === 1 ? "1 früheren Scan übernehmen" : `${old.length} frühere Scans übernehmen`;
  $("adopt").onclick = () => { [...old].reverse().forEach(book); save(); $("adopt").hidden = true; collection.show(); };
}

prepare().then(render);
