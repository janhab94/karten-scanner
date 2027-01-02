// Oberfläche der Sammlung: Übersicht und Einzelansicht.
import { describe } from "./lib/proof.js";
import { Cards, isGerman, pictureSources } from "./lib/cards.js";
import { pictureOf, tidy } from "./damage-check.js";
import { Cloud, checksum, write } from "./lib/cloud.js";
import { useExtraPrices } from "./lib/extra-prints.js";
import { assumed, Collection, CONDITIONS, dearer, facts, fitsWords, guardText, MOVE, moveOf, priceOf, PROTECTION, protection, rarityOf, readScan, sameKind, settledVariant, SHARES, shinyOf, smoothReverse, stampScan, together, valueOf, variants, wearOf, worthByDay, worthOf } from "./lib/collection.js";
import { findings, grade } from "./lib/condition.js";
import { areas, spots, suggestion } from "./lib/damage.js";
import { labelOf, shineOf } from "./lib/foil.js";
import { Tilt } from "./lib/tilt.js";
import { calm, finishOf, RAISED, WHEEL_SURE } from "./lib/shine.js";
import { key } from "./lib/text.js";
import { repair, repairOf } from "./lib/unstamp.js";
import { logoReverse, signsOf } from "./lib/variant-signs.js";

const $ = id => document.getElementById(id);
const element = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children.filter(c => c != null)); return e; };
const gone = new Set(); // Bildadressen, die es nicht gibt. Sonst würde jede bei jedem Anzeigen neu gefragt
let broken = 0; const first = u => u.startsWith("https://assets.tcgdex.net/"); // Fehlschläge der ersten Bildquelle in Folge. Fällt sie ganz aus, kommt die zweite zuerst dran, und keine Adresse gilt als verschwunden
export const euro = v => v == null ? "–" : v.toLocaleString("de-DE", { style: "currency", currency: "EUR" });
const percent = v => `${v < 0 ? "−" : "+"}${Math.abs(v).toLocaleString("de-DE", { maximumFractionDigits: 0 })}\u00a0%`;
const keys = new Map(), keyOf = t => { let k = keys.get(t); if (k == null) keys.set(t, k = key(t)); return k; }; // sonst rechnet jeder Buchstabe der Suche alle Namen neu um
const byName = new Intl.Collator("de"), byNumber = new Intl.Collator("de", { numeric: true });
const day = iso => iso ? iso.slice(0, 10).split("-").reverse().join(".") : "";
/** „EX Delta Species · 75/113“ */
const setLine = ({ set, local }) => [set.name, set.id !== "energie" && `${local}${set.official ? `/${set.official}` : ""}`].filter(Boolean).join(" · ");
const STORE = "sammlung";
const problems = {
  suche: "Karte nicht gefunden. Liegt die richtige Karte da und die richtige Seite oben?",
  kante: "Der Kartenrand ist nicht eindeutig. Lege die Karte allein auf eine dunkle, einfarbige Fläche und fotografiere ohne Blitz.",
  klein: "Die Karte ist zu klein im Bild. Gehe näher heran.",
  untergrund: "Der Untergrund ist zu hell. Weiße Kanten sind darauf nicht zu sehen. Nimm eine dunkle Fläche.",
  spiegelung: "Die Karte spiegelt. Fotografiere ohne Blitz und drehe sie etwas vom Licht weg.",
  licht: "Auf beiden Fotos kommt das Licht fast gleich an. Stelle die Lampe einmal links und einmal rechts flach neben die Karte.",
  fehler: "Die Messung hat nicht geklappt. Bitte versuche es noch einmal."
};
/** Foto auf die Größe bringen, an der die Messung eingestellt ist. */
async function pixels(blob, longest, exact = null) {
  const picture = await createImageBitmap(blob, { imageOrientation: "from-image" }), f = Math.min(1, longest / Math.max(picture.width, picture.height)), [width, height] = exact ?? [Math.round(picture.width * f), Math.round(picture.height * f)];
  const c = element("canvas", { width, height }), x = c.getContext("2d", { willReadFrequently: true });
  x.fillStyle = "#fff"; x.fillRect(0, 0, width, height); x.imageSmoothingQuality = "high"; x.drawImage(picture, 0, 0, width, height); picture.close();
  const { data } = x.getImageData(0, 0, width, height); c.width = 0;
  return { data, width, height };
}
const measure = message => new Promise((resolve, reject) => {
  const worker = new Worker("./check-worker.js", { type: "module" }), end = f => v => { clearTimeout(timer); worker.terminate(); f(v); }, timer = setTimeout(end(() => resolve({ problem: "fehler" })), 60000);
  worker.onmessage = e => end(resolve)(e.data); worker.onerror = end(() => resolve({ problem: "fehler" }));
  worker.postMessage(message);
});
/** Kartenbild mit markierten Stellen. Die Marken sind etwas vergrößert, damit man sie sieht. */
function marked({ image, mask }) {
  const { width: W, height: H } = image, data = new Uint8ClampedArray(image.data), colors = [, [255, 45, 85], [255, 45, 85], [57, 255, 20], [0, 229, 255], [200, 60, 255]];
  for (let i = 0; i < mask.length; i++) if (mask[i]) { const c = colors[mask[i]], x = i % W, y = i / W | 0; for (let b = Math.max(0, y - 2); b <= Math.min(H - 1, y + 2); b++) for (let a = Math.max(0, x - 2); a <= Math.min(W - 1, x + 2); a++) data.set(c, (b * W + a) * 4); }
  const canvas = element("canvas", { width: W, height: H }); canvas.getContext("2d").putImageData(new ImageData(data, W, H), 0, 0);
  return canvas;
}
/** „deutliche Spuren“ statt „Good (deutliche Spuren)“ */
const gradeWord = g => CONDITIONS.find(c => c[0] === g)[1].match(/\((.+)\)/)[1], big = t => t[0].toUpperCase() + t.slice(1);

export class CollectionView {
  /** @param matcher Katalog @param languages Kürzel → Name @param photoOf card-ID → eigenes Bild aus der Scanliste */
  constructor(matcher, languages, photoOf, message, { analyse = null, pick = null, teach = null, limits = () => ({}), priced = () => {}, emptied = () => () => {}, room = () => false } = {}) {
    this.tilt = new Tilt($("detail"));
    this.emptied = emptied; this.room = room;
    this.matcher = matcher; this.analyse = analyse; this.pick = pick; this.teach = teach; this.limits = limits; this.priced = priced; this.languages = languages; this.photoOf = photoOf; this.message = message;
    this.cards = new Cards(matcher.byID); this.filter = "alle"; this.failed = 0; this.visible = false; this.limit = 120;
    this.collection = new Collection();
    this.trial = null; // Testmodus: Scans landen hier statt in der Sammlung und werden nie gespeichert
    this.readable = true;
    try { const raw = localStorage.getItem(STORE); if (raw) this.collection = new Collection(Collection.parse(JSON.parse(raw)).slice()); } catch { this.readable = false; }
    addEventListener("storage", e => { // in einem zweiten Fenster geändert: nicht mit dem alten Stand überschreiben
      if (e.key !== STORE || !e.newValue) return; try { this.collection = new Collection(Collection.parse(JSON.parse(e.newValue)).slice()); this.readable = true; this.renderCloud(); if (this.visible) this.render(); } catch { /* dann gilt der eigene Stand */ }
    });
    this.ready = this.cards.restore().then(() => { for (const id of new Set(this.collection.entries.map(e => e.card))) if (this.cards.info(id)) this.collection.settle(id, this.cards.info(id)); });
    for (const b of document.querySelectorAll("#filters button")) b.onclick = () => { this.filter = b.dataset.filter; this.limit = 120; this.render(); };
    $("showAll").onclick = () => { this.filter = "alle"; $("find").value = $("bySet").value = ""; this.limit = 120; this.render(); };
    $("find").oninput = $("sort").onchange = $("bySet").onchange = () => { this.limit = 120; this.render(); };
    $("more").onclick = () => { this.limit += 240; this.render(); };
    $("shiny").onclick = () => {
      const open = () => this.collection.entries.filter(e => this.row(e).open).length, before = open();
      if (!confirm("Alle Karten mit offener Ausführung als Holo oder Reverse Holo einordnen?")) return;
      this.collection.markShiny(id => this.cards.info(id)); this.save(); this.render();
      const left = open(); alert(`${before - left} eingetragen.${left ? ` Bei ${left} gibt es mehrere glänzende Ausführungen. Tippe sie an und wähle selbst.` : ""}`);
    };
    $("spoken").onclick = () => { this.collection.confirmLanguages(this.shown); this.filter = "alle"; this.save(); this.render(); };
    $("export").onclick = () => this.export(); $("import").onclick = () => $("importFile").click(); $("importFile").onchange = () => this.import();
    this.cloud = new Cloud({
      store: { get: () => { try { return JSON.parse(localStorage.getItem("github")); } catch { return null; } }, set: v => { if (v && this.kept === false) return void this.keepBase(v); try { v ? localStorage.setItem("github", JSON.stringify(v)) : localStorage.removeItem("github"); } catch { /* Speicher voll: gilt bis zum Schließen */ } } },
      entries: () => this.readable ? this.collection.entries : null, name: id => this.card(id).name, changed: () => { this.renderCloud(); this.onCloud?.(); if (this.cloud.state === "gut") setTimeout(() => this.keepPrices()); },
      lost: () => { try { return localStorage.getItem(STORE) == null && !this.collection.entries.length; } catch { return false; } },
      replace: entries => {
        const before = this.collection; this.collection = new Collection(entries);
        if (!this.readable) try { localStorage.setItem(`${STORE}-beschaedigt`, localStorage.getItem(STORE) ?? ""); } catch { /* kein Platz für die Kopie */ }
        if (!this.store()) { this.collection = before; return false; }
        this.readable = this.kept = true;
        if ($("detail").open && !this.collection.get(this.open)) $("detail").close();
        if (this.visible) this.show(); return true;
      }
    });
    if (this.readable) tidy(new Set(this.collection.entries.map(e => e.damage?.key).filter(Boolean)));
    $("cloudButton").onclick = $("cloudChip").onclick = () => this.showCloud();
    this.picking = null; const choosing = on => { this.picking = on ? new Set() : null; this.span = false; this.runs = null; this.render(); };
    $("filterOpen").onclick = () => { const open = $("filterBox").hidden; $("filterBox").hidden = !open; $("filterOpen").setAttribute("aria-expanded", open); };
    $("choose").onclick = () => choosing(!this.picking); $("chosenDone").onclick = () => choosing(false);
    for (const b of document.querySelectorAll("#chosenKinds button")) b.onclick = () => this.markAll([...this.picking], b.dataset.kind, b.textContent);
    const menu = (id, title, list, apply) => { const s = $(id); s.replaceChildren(new Option(title, "-"), ...list.map(([v, t]) => new Option(t, v))); s.onchange = () => { const v = s.value, t = s.selectedOptions[0].text; s.value = "-"; if (v !== "-") apply(v, t); }; };
    // Manche Sprachen haben zwei Kürzel. Es gilt das, in dem es die Karte gibt.
    const as = (e, name) => Object.keys(this.languages).find(l => this.languages[l] === name && (e.card.startsWith("energie-") || this.matcher.byID.get(e.card)?.names[l]));
    menu("chosenLanguage", "Sprache", [...new Set(Object.values(this.languages))].map(n => [n, n]), name => this.setAll(e => ({ language: as(e, name) }), name, { allowed: e => !!as(e, name), why: "weil es diese Karte in der Sprache nicht gibt" }));
    menu("chosenCondition", "Zustand", CONDITIONS, (condition, name) => this.setAll(e => ({ condition, ...(e.damage ? { damage: { ...e.damage, seen: true } } : {}) }), name));
    const edition = first => this.several(first ? "1. Auflage" : "ohne Stempel", "weil es diese Karte so nicht gibt", () => this.collection.setAll([...this.picking], e => ({ variant: this.otherEdition(e, first), sure: true }), e => !!this.otherEdition(e, first)));
    menu("chosenOther", "Mehr", [["sure", "Ausführung stimmt"], ["first", "1. Auflage"], ["open", "Ohne Stempel (unbegrenzte Auflage)"], ["again", "Neu analysieren"]], what => ({
      sure: () => this.setAll({ sure: true }, "Ausführung stimmt", { allowed: e => !!e.variant, why: "weil die Ausführung noch offen ist" }), first: () => edition(true), open: () => edition(false), again: () => this.recheck([...this.picking]) })[what]());
    $("chosenRange").onchange = () => { const v = $("chosenRange").value; $("chosenRange").value = "-"; if (v === "all") this.picking = new Set(this.shown); else if (v === "none") this.picking = new Set(); else if (v === "span") { this.span = true; this.render(); $("chosenText").textContent = "Jetzt die erste und die letzte Karte antippen"; return; } else if (v !== "-") this.pickRun(+v); this.render(); };
    $("recheckDone").onclick = () => $("recheck").close(); $("recheck").addEventListener("close", () => { this.checking = null; for (const i of $("recheckList").querySelectorAll("img")) if (i.src.startsWith("blob:")) URL.revokeObjectURL(i.src); $("recheckList").replaceChildren(); });
    $("plain").onclick = () => this.markAll(this.collection.entries.filter(e => this.row(e).open).map(e => e.id), "normal", "Normal");
    $("chosenDelete").onclick = () => this.discardChosen();
    $("wipeOpen").onclick = () => this.askWipe(); $("wipeSave").onclick = () => this.export();
    try { useExtraPrices(JSON.parse(localStorage.getItem("sonderpreise"))); } catch { /* noch keine geholt */ }
    const daily = () => { this.extraPrices().catch(() => {}); this.updatePrices().catch(() => {}); }; // ohne Internet beim nächsten Mal
    daily(); setInterval(daily, 3600e3); addEventListener("online", daily); addEventListener("pageshow", daily); document.addEventListener("visibilitychange", daily);
    addEventListener("online", () => this.cloud.sync()); document.addEventListener("visibilitychange", () => { if (!this.cloud.conflict) this.cloud.sync(); });
    this.renderCloud(); this.cloud.sync();
    $("detail").addEventListener("close", () => { this.open = null; document.body.append($("undo")); this.render(); });
  }

  save() {
    if (!this.readable) return this.message("Die gespeicherte Sammlung ist nicht lesbar und wird nicht überschrieben. Bitte melden.", "warn", 8);
    const kept = this.kept = this.store(); this.cloud.touch(); this.renderCloud(); // auch bei vollem Gerät: Auf GitHub ist noch Platz
    this.changed?.();
    if (kept) return true;
    this.message(this.cloud.connected ? "Speicher des Geräts voll. Neue Karten stehen nur auf GitHub, sobald oben „✓ Gesichert“ steht" : "Sammlung nicht gespeichert: Speicher voll. Sichere sie jetzt als Datei", "warn", 8);
  }
  /** Ist kein Platz, weichen zuerst die Bilder der Scan-Liste. */
  store() { const text = JSON.stringify(this.collection.export()); for (;;) try { localStorage.setItem(STORE, text); return true; } catch { if (!this.room()) return false; } }
  /** Die Karten stehen nur auf GitHub, das Gerät hat noch den älteren Stand. Er gilt als gemeinsamer Stand, damit nach einem Neustart GitHub ihn ersetzt und nicht umgekehrt. */
  async keepBase(v) {
    if (v.trying || !v.base) return; const copy = structuredClone(v);
    try { const base = await checksum(write(Collection.parse(JSON.parse(localStorage.getItem(STORE))))); if (this.kept === false) localStorage.setItem("github", JSON.stringify({ ...copy, base })); } catch { /* dann fragt die App nach dem Neustart */ }
  }
  /** Sichert die Tagespreise für den Wertverlauf, je Monat eine Datei. Auf einem neuen Gerät kommen sie so zurück. Höchstens alle sechs Stunden. */
  async keepPrices() {
    const c = this.cloud, { saved } = c;
    if (!c.connected || !this.readable || this.keeping || !this.collection.count || Date.now() - (saved.prices ?? 0) < 6 * 3600e3) return;
    this.keeping = true;
    try {
      await this.ready; const there = Object.fromEntries((await c.list("verlauf")).filter(f => /^\d{4}-\d\d\.json$/.test(f.name)).map(f => [f.name.slice(0, 7), f.sha]));
      const own = () => this.cards.prices(this.collection.entries.map(e => e.card)), textOf = cards => `{\n${Object.entries(cards ?? {}).map(([id, v]) => `${JSON.stringify(id)}:${JSON.stringify(v)}`).join(",\n")}\n}\n`;
      for (const m of [...new Set([...Object.keys(there), ...Object.keys(own())])].sort()) {
        let text = textOf(own()[m]); if (await checksum(text) === there[m]) continue;
        // Erst übernehmen, was dort steht, dann ergänzt zurückschreiben: So geht kein Tag verloren.
        if (there[m]) { try { await this.cards.addPrices({ [m]: JSON.parse(await c.text(`verlauf/${m}.json`)) }); } catch (e) { if (!(e instanceof SyntaxError)) throw e; } text = textOf(own()[m]); }
        if (c.saved !== saved) return; // inzwischen getrennt
        if (await checksum(text) !== there[m]) await c.put(`verlauf/${m}.json`, new Blob([text]), `Wertverlauf ${m}`, there[m] ?? null);
      }
      if (c.saved === saved) c.note({ prices: Date.now() });
      if (this.visible) { this.worthShown = null; this.render(); }
    } catch { /* beim nächsten Sichern wieder */ } finally { this.keeping = false; }
  }

  // MARK: Vom Scanner

  add(card, language, finish, guess = false, at = Date.now(), proof = null) {
    const known = this.matcher.looks?.displayed(card), into = this.trial ?? this.collection, real = !this.trial, entry = into.add({ card, language, guess, finish, at, proof, photo: known ? null : this.photoOf(card) });
    this.cards.info(card) && into.settle(card, this.cards.info(card));
    if (real) this.save();
    if (this.cards.isStale(card)) this.cards.load(card).then(info => { if (info && into.settle(card, info) && real) this.save(); if (this.visible) this.render(); if (info) this.priced(card); }).catch(() => {});
    return entry.id;
  }
  remove(id, card, at = null) { if (this.trial) { this.trial.remove(id, card, at); return; } if (this.collection.remove(id, card, at)) this.save(); }
  /** Genau dieses Exemplar, wie es jetzt eingetragen ist, um es später zurückzuholen */
  copyOf(id, card, at) { const e = (this.trial ?? this.collection).holding(id, card, at); return e?.card === card ? { ...structuredClone(e), count: 1, scans: [stampScan(card, at)] } : null; }
  returnCopy(copy) { const into = this.trial ?? this.collection; into.putBack(copy, 1); if (!this.trial) this.save(); return into.holding(copy.id, copy.card, readScan(copy.card, copy.scans[0]).at)?.id ?? copy.id; }
  /** Nach der Korrektur einer Karte: Zustand, Prüfung und Schäden gelten für dasselbe Stück weiter. Gibt dessen Eintrag zurück oder null. */
  keepState(id, card, at, before) {
    const values = Object.fromEntries(["condition", "check", "damage"].filter(k => before[k]).map(k => [k, before[k]])), into = this.trial ?? this.collection, e = Object.keys(values).length ? into.holding(id, card, at) : null; if (!e || e.card !== card) return null;
    const own = e.count > 1 ? into.split(e.id, values, at) : into.change(e.id, values); if (!this.trial) this.save(); return own?.id ?? null;
  }
  /** Ausführungen, die es von einer gescannten Karte gibt, mit Preis je Stück */
  kinds(id, card, at) {
    const e = this.#scanned(id, card, at), info = this.cards.info(card); if (!e || !info) return [];
    return variants(info).filter(v => !v.special || v.extra || v.id === e.variant).map(v => { const value = priceOf(info, v.id)?.trend; return { id: v.id, name: v.name, now: v.id === e.variant, price: value == null ? "kein Preis" : euro(value) }; });
  }
  setKind(id, card, at, variant) { const e = (this.trial ?? this.collection).setVariant(id, card, at, variant); if (e && !this.trial) this.save(); return e?.id ?? null; }

  /** Preis je Stück für einen Scan in Worten: „ab“ bei offener Ausführung, null, solange die Kartendaten fehlen */
  worth(id, card, at) {
    const e = this.#scanned(id, card, at), info = e && this.cards.info(e.card); if (!info) return null;
    return this.priceText(this.row(e));
  }
  /** Gesamtwert dieser Scans in Worten oder "", solange noch kein Preis da ist */
  pileWorth(items) {
    const byID = new Map(this.collection.entries.flatMap(e => [[e.id, e], ...(e.scans ?? []).map(s => [`${e.card}|${s}`, e])])); let sum = 0, any = false, vague = false, cut = false;
    for (const i of items) { const e = byID.get(`${i.card}|${stampScan(i.card, Date.parse(i.at))}`) ?? byID.get(i.entry), info = e && e.card === i.card && this.cards.info(e.card); if (!info) continue; const { value, exact } = valueOf(info, e), worth = worthOf(value, e, this.shares()); if (value != null) { sum += worth; any = true; vague ||= !exact; cut ||= worth !== value; } }
    return any ? `${cut ? "ca. " : vague ? "ab " : ""}${euro(sum)}` : "";
  }
  /** Eintrag zu einem Scan. Die Testkarten sind nach einem Neustart weg, die Liste nicht. */
  #scanned(id, card, at) { const from = this.trial ?? this.collection; return from.holding(id, card, at) ?? from.entries.find(e => e.card === card) ?? (this.trial ? { card, count: 1 } : null); }
  /** Empfohlener Schutz für einen Scan in Worten oder null, solange kein Preis da ist */
  guard(id, card, at) {
    const e = this.#scanned(id, card, at); if (!e) return null; const info = this.cards.info(e.card); return guardText(protection(valueOf(info, e), this.limits(), shinyOf(info, e)));
  }

  /** Wertstufe dazu: "ohne", "huelle", "toploader", "premium" oder null */
  guardLevel(id, card, at) { const e = this.#scanned(id, card, at), info = e && this.cards.info(e.card); return info ? protection(valueOf(info, e), this.limits(), shinyOf(info, e)).level : null; }

  variantFor(card, finish, language) { const info = this.cards.info(card); return info ? settledVariant(info, finish, language) : null; }
  /** Vergleicht die Aufnahme mit dem Originalbild und trägt die Ausführung ein, wenn sie klar ist.
   *  @param compare führt die Messung im Hintergrund aus @returns { entry, name, note } oder null */
  async judge({ entry: id, language, at: when }, card, compare, stamp = null) {
    const into = this.trial ?? this.collection, real = !this.trial, at = Date.parse(when);
    const info = this.cards.info(card) ?? await this.cards.load(card);
    if (!info) return null;
    const usual = variants(info).filter(v => !v.special), types = new Set(usual.map(v => v.type));
    if (usual.length === 1) return { note: `${usual[0].name}, andere Ausführungen gibt es nicht`, only: usual[0].name };
    // Holo oder nicht steht bei alten Karten durch die Nummer fest, die Auflage zeigt der Stempel.
    if (stamp && usual.some(v => v.first) && types.size === 1) {
      const kind = usual[0].name.split(" · ")[0], said = { stempel: "1. Auflage", ohne: "ohne Stempel" }[stamp.finish] ?? "Auflage offen", only = `${kind}, ${said}`, note = `Stempel ${stamp.whole.toFixed(2)}, Schriftbogen ${stamp.arc.toFixed(2)} → ${said}`;
      if (!stamp.finish) return { note, only };
      return { note, only, finish: stamp.finish, apply: () => {
        const e = into.judge(id, card, stamp.finish, info, false, at); if (!e) return null;
        if (real) this.save(); if (this.visible) this.render();
        return { entry: e.id, name: variants(info).find(v => v.id === e.variant)?.name ?? only };
      } };
    }
    // Alte Karten: Holo oder nicht steht durch die Nummer fest, offen ist nur, ob es die 1. Auflage ist.
    if (usual.length > 1 && types.size === 1) { const name = `${usual[0].name.split(" · ")[0]}, Auflage offen`; return { note: `${name} (Stempel der 1. Auflage wird noch nicht geprüft)`, only: name }; }
    const enter = (finish, note, wheel = false) => ({ note, finish, apply: () => {
      const e = into.judge(id, card, finish, info, wheel, at);
      if (!e) return null;
      if (real) this.save(); if (this.visible) this.render();
      return { entry: e.id, name: variants(info).find(v => v.id === e.variant)?.name ?? null };
    } });
    // Glanz lässt sich ohne Vergleichsbild nicht messen. Bei kleinem Preisunterschied gilt die gewöhnliche Ausführung, sonst bleibt sie offen.
    const without = why => assumed(info, language) ? enter("annahme", `${why}, ${variants(info).find(v => v.id === assumed(info, language)).name} angenommen`) : { note: `offen, ${why}` };
    if (!info.image && types.has("reverse") && types.size > 1) return without("kein Vergleichsbild vorhanden");
    if (!info.image || !types.has("reverse") || types.size < 2) return null;
    // Das Originalbild muss dieselbe Sprache haben, sonst gilt der andere Text als Muster.
    const stamped = types.has("reverse") && /^ex([7-9]|1[0-6])$/.test(info.set?.id ?? "") && usual.some(v => v.inPicture); // hier zählt nur das Logo im Bild, das ist in jeder Sprache gleich
    const url = info.image.replace(/^(https:\/\/assets\.tcgdex\.net\/)[^/]+/, `$1${language ?? "de"}`), load = address => fetch(address, { signal: AbortSignal.timeout(15000) }).catch(() => null), english = info.image.replace(/^(https:\/\/assets\.tcgdex\.net\/)[^/]+/, "$1en"); let response = await load(`${url}/high.webp`); if (stamped && !response?.ok && english !== url) response = await load(`${english}/high.webp`); // ein fehlendes Bild meldet der Server als Ladefehler
    if (!response?.ok) return response ? without(`kein Vergleichsbild in dieser Sprache (${language ?? "de"}) geladen`) : { note: "offen, Vergleichsbild nicht geladen" };
    const picture = await createImageBitmap(await response.blob()), c = element("canvas", { width: 600, height: 825 }), x = c.getContext("2d", { willReadFrequently: true });
    x.drawImage(picture, 0, 0, 600, 825); picture.close();
    const mark = stamped ? await load(`https://assets.tcgdex.net/en/ex/${info.set.id}/logo.webp`) : null; let logo = null;
    if (stamped && !mark?.ok) return { note: "offen, Logo des Sets nicht geladen" };
    if (mark) { const p = await createImageBitmap(await mark.blob()), l = element("canvas", { width: Math.min(200, p.width), height: Math.round(Math.min(200, p.width) * p.height / p.width) }), y = l.getContext("2d", { willReadFrequently: true }); y.imageSmoothingQuality = "high"; y.drawImage(p, 0, 0, l.width, l.height); logo = { data: y.getImageData(0, 0, l.width, l.height).data, width: l.width, height: l.height }; p.close(); l.width = 0; }
    const result = await compare({ data: x.getImageData(0, 0, 600, 825).data, width: 600, height: 825 }, { logo, foil: info.set?.id === "ex6" }), sure = finishOf(result, info), measured = /^(sv|me|swsh)\d/.test(card) && !/^(Energie|Energy)$/i.test(info.category ?? "");
    // Wo Reverse-Karten gemessen sind, gilt die Annahme nur im harten Licht und bei kleinem Preisunterschied.
    const finish = sure || (!stamped && !(info.set?.id === "ex6" && (result?.match < 0.8 || result?.foil?.left >= 5.8 || result?.foil?.same < 0.8)) && calm(result) && (!measured || result.base >= RAISED && assumed(info, language)) ? "annahme" : "");
    const number = v => v == null ? "–" : v.toFixed(2), note = `Zahnrad ${number(result?.wheel)}, Muster ${number(result?.pattern)}, Übereinstimmung ${number(result?.match)}, Schärfe ${number(result?.sharp)}${stamped ? `, Set-Logo ${number(result?.stamp)}` : ""}${result?.foil ? `, Folie im Bild ${number(result.foil.left)}/${number(result.foil.same)}/${number(result.foil.text)}` : ""}${result?.base >= RAISED ? `, Licht hebt alle auf ${number(result.base)}` : ""} → ${finish || "offen"}`;
    const reading = stamped ? undefined : { ...result, info }; // verglichen mit dem englischen Bild: sagt nichts über das Licht
    if (!finish) return { note, reading };
    return { ...enter(finish, note, result?.wheel >= WHEEL_SURE), reading };
  }

  /** Lädt das Originalbild, möglichst in der Sprache der Karte. text: Schrift ist dieselbe */
  async original(info, language, size = [600, 825]) {
    const own = info.image.replace(/^(https:\/\/assets\.tcgdex\.net\/)[^/]+/, `$1${language ?? "de"}`);
    for (const url of new Set([own, info.image])) { const r = await fetch(`${url}/high.webp`, { signal: AbortSignal.timeout(15000) }).catch(() => null); if (r?.ok) return { picture: await pixels(await r.blob(), 0, size), text: url === own && !!language }; }
    throw new Error("Originalbild fehlt");
  }
  /** Für die Schadenssuche nach dem Zählen. Null, wenn es zu der Karte kein Bild gibt. */
  async originalOf(card, language) { const info = this.cards.info(card) ?? await this.cards.load(card); return info?.image ? this.original(info, language) : null; }
  /** Mögliche Schäden beim Exemplar vermerken. @returns Kennung des Eintrags */
  harm(id, card, damage, at) { const e = (this.trial ?? this.collection).harm(id, card, damage, at); if (!e) return null; if (!this.trial) this.save(); if (this.visible) this.render(); if (this.open === e.id) this.renderDetail(); return e.id; }

  // MARK: Übersicht

  async show() {
    this.visible = true; await this.ready; this.render(); await this.updatePrices();
  }
  /** Lädt die Preise des Tages für die ganze Sammlung. Läuft beim Start, beim Zurückkehren in die App und stündlich, nicht erst beim Öffnen der Sammlung. */
  async updatePrices() {
    await this.ready;
    if (this.updating || document.hidden || navigator.onLine === false || !this.collection.entries.some(e => this.cards.isStale(e.card))) return;
    this.updating = true;
    let last = 0, saved = performance.now(), open = false; // beim Laden von Tausenden Karten nicht jedes Mal die ganze Sammlung schreiben
    try {
      this.failed = await this.cards.refresh(this.collection.entries.map(e => e.card), (id, n, total) => {
        const info = this.cards.info(id);
        if (info && this.collection.settle(id, info)) open = true;
        if (open && (n === total || performance.now() - saved > 1000)) { open = false; saved = performance.now(); this.save(); }
        this.progress = `Preise werden geladen: ${n} von ${total}`;
        if (performance.now() - last > 700 && this.visible) { last = performance.now(); this.render(); }
      });
    } finally { if (open) this.save(); this.updating = false; this.progress = null; if (this.visible) this.render(); else this.changed?.(); if (this.open) this.renderDetail(); }
  }
  /** Preise der Sonderauflagen aus dem privaten Speicher, bis der Stand von heute da ist höchstens stündlich */
  async extraPrices() {
    if (!this.cloud.connected || document.hidden || navigator.onLine === false || this.extraDay === new Date().toDateString() || Date.now() - (this.extraAsked ?? 0) < 3500e3) return;
    this.extraAsked = Date.now(); const data = await this.cloud.prices();
    if (new Date(data.updated).toDateString() === new Date().toDateString()) this.extraDay = new Date().toDateString();
    if (!useExtraPrices(data)) return;
    try { localStorage.setItem("sonderpreise", JSON.stringify(data)); } catch { /* Speicher voll: gilt bis zum Schließen */ }
    if (this.visible) this.render(); else this.changed?.(); if (this.open) this.renderDetail();
  }
  hide() { this.visible = false; if (this.picking) { this.picking = null; this.render(); } if ($("detail").open) $("detail").close(); }

  card(id) { return this.matcher.byID.get(id) ?? { id, name: id, local: "", set: { name: "", official: 0, id: "" }, names: {} }; }
  row(entry) {
    const card = this.card(entry.card), info = this.cards.info(entry.card), price = valueOf(info, entry), worth = worthOf(price.value, entry, this.shares());
    return { entry, card, info, price, worth, cut: worth !== price.value, wear: wearOf(entry), move: moveOf(info, entry), guard: protection(price, this.limits(), shinyOf(info, entry)), options: variants(info), dearer: dearer(info, entry), open: !entry.variant && variants(info).filter(v => !v.extra).length > 1 };
  }
  /** Was auf dem Etikett steht. Nur Feststehendes: Ist die Ausführung offen, steht das da. */
  label(r, variant = r.options.find(v => v.id === r.entry.variant)) {
    return labelOf(r.info, variant) ?? (r.entry.finish === "stempel" && !r.entry.variant ? { text: "1. Auflage", tone: "normal" } : r.open ? { text: "Offen", tone: "open" } : { text: "", tone: "normal" });
  }
  /** Karte im Etui: Das Etikett nennt die Ausführung. Mit `film` schillern dazu die hellen Stellen des Kartenbilds. */
  encased(r, variant, { film = false, large = false } = {}) {
    const { text, tone } = this.label(r, variant), card = this.shiny(r.entry, r.info, variant, large, film);
    return element("div", { className: `case ${tone}` }, element("span", { className: "label", textContent: text }), card);
  }
  /** Kartenbild mit Folie. Als Maske dient das Bild selbst, deshalb kann nichts verrutschen. */
  shiny(entry, info, variant, large, film) {
    const box = element("div", { className: "foil" }, this.picture(entry, info, large, variant)), { area, pattern } = shineOf(info, variant);
    if (film && area) {
      const img = box.querySelector("img:not(.own)"), put = () => { if (!img.naturalWidth || img.style.visibility) return; box.style.setProperty("--art", `url("${img.currentSrc || img.src}")`); box.classList.add("lit"); };
      box.append(element("i", { className: `film ${area}` }, element("i", {}))); if (/^(kosmos|pokeball|meisterball)$/.test(pattern)) box.append(element("i", { className: `pattern ${pattern} ${area}` }));
      img?.addEventListener("load", () => setTimeout(put)); // nach dem Ausbessern des Stempels, das an `onload` hängt
    }
    if (logoReverse(info, variant)) box.append(element("img", { className: "logo", alt: "", crossOrigin: "anonymous", loading: "lazy", src: `https://assets.tcgdex.net/en/ex/${info.set.id}/logo.webp`, onerror: e => e.target.remove() }));
    return box;
  }
  picture(entry, info, large = false, variant = variants(info).find(v => v.id === entry.variant)) {
    const own = entry.photo ?? this.photoOf(entry.card), name = this.card(entry.card).name;
    const fallback = () => own ? element("img", { className: "own", src: own, alt: name }) : element("div", { className: "nopicture", textContent: name });
    const all = pictureSources(entry.card, info, large, entry.language), urls = all.filter(u => !gone.has(u)); if (!urls.length) return fallback(); if (broken >= 8) urls.sort((a, b) => first(a) - first(b));
    const img = element("img", { crossOrigin: "anonymous", loading: large ? "eager" : "lazy", alt: name });
    const bare = variant ? !variant.first : entry.finish === "ohne";
    const load = () => {
      const url = urls.shift(), german = isGerman(url), kind = first(url) ? repairOf(entry.card, bare, german) : ""; // das Katalogbild trägt den Stempel, dieses Exemplar nicht
      img.style.visibility = kind ? "hidden" : ""; img.onload = kind ? () => { img.onload = null; const fixed = repair(img, entry.card, kind, german); if (fixed) img.src = fixed; img.style.visibility = ""; } : null;
      if (first(url)) img.addEventListener("load", () => { if (img.src === url) broken = 0; }, { once: true });
      img.onerror = () => { if (navigator.onLine) { if (first(url)) broken++; if (broken < 8) gone.add(url); } if (urls.length) load(); else img.replaceWith(fallback()); };
      img.src = url;
    };
    load();
    return img;
  }
  spokenName(e) { return this.languages[e.language] ? this.languages[e.language] + (e.guess ? " (angenommen)" : "") : "Sprache offen"; }
  variantName(r) { return r.entry.variant ? r.options.find(v => v.id === r.entry.variant)?.name ?? "Unbekannt" : r.entry.finish === "stempel" ? "1. Auflage" : r.open ? "Ausführung offen" : null; }

  shares() { return this.limits().shares ?? SHARES; }
  /** Wert je Stück in Worten: „ca.“ bei einer Schätzung nach Zustand, „ab“ bei offener Ausführung */
  priceText(r) { return r.worth == null ? "kein Preis" : `${r.cut ? "ca. " : r.price.exact ? "" : "ab "}${euro(r.worth)}`; }

  /** Kartenzahl, Gesamtwert und Tageswerte für die Startseite. */
  overview(all) {
    const count = this.collection.count, without = all.filter(r => r.price.value == null).reduce((s, r) => s + r.entry.count, 0), total = all.reduce((s, r) => s + (r.worth ?? 0) * r.entry.count, 0);
    return { count, text: without === count ? "–" : `${all.some(r => r.cut) ? "ca. " : all.some(r => r.price.value != null && !r.price.exact) ? "ab " : ""}${euro(total)}`, days: worthByDay(this.collection.entries, id => this.cards.info(id), id => this.cards.known.get(id)?.history, this.shares()) };
  }
  render() {
    this.changed?.();
    const all = this.collection.entries.map(e => this.row(e)), words = $("find").value.trim().split(/\s+/).map(key).filter(Boolean), needle = words.length > 0, set = $("bySet").value;
    const total = all.reduce((s, r) => s + (r.worth ?? 0) * r.entry.count, 0), cut = all.some(r => r.cut), without = all.filter(r => r.price.value == null).reduce((s, r) => s + r.entry.count, 0), vague = all.some(r => r.price.value != null && !r.price.exact);
    const dates = all.map(r => r.info?.pricing?.cardmarket?.updated?.slice(0, 10) ?? r.options.find(v => v.market)?.market.updated?.slice(0, 10)).filter(Boolean).sort();
    const different = new Set(all.map(r => sameKind(r.entry))).size, count = this.collection.count;
    $("summary").textContent = all.length ? [`${different} verschiedene`, dates.length && `Preise vom ${dates[0] === dates.at(-1) ? day(dates[0]) : `${day(dates[0])} bis ${day(dates.at(-1))}`}`].filter(Boolean).join(" · ") : ""; $("welcome").hidden = all.length > 0; $("value").hidden = !all.length;
    $("amount").textContent = count.toLocaleString("de-DE");
    $("total").textContent = all.length && without === count ? "–" : `${cut ? "ca. " : vague ? "ab " : ""}${euro(total)}`;
    const loaded = Math.max(0, ...this.collection.entries.map(e => this.cards.known.get(e.card)?.fetched ?? 0)), when = new Date(loaded).toDateString() === new Date().toDateString() ? "heute" : `am ${new Date(loaded).toLocaleDateString("de-DE")}`;
    const alerts = [this.progress, !this.updating && this.failed ? "Einige Preise konnten nicht geladen werden. Beim nächsten Öffnen wird es erneut versucht." : null].filter(Boolean);
    $("alerts").textContent = alerts.join(" "); $("alerts").hidden = !alerts.length;
    const notes = [dates.length ? "Es zählt der Cardmarket-Preistrend." : null, loaded ? `Preise zuletzt geladen: ${when} um ${new Date(loaded).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr.` : null, vague ? "„ab“: Bei Karten mit offener Ausführung zählt der niedrigste mögliche Preis." : null, cut ? "„ca.“: Bei Karten mit eingetragenen Spuren ist der Wert nach dem Zustand geschätzt." : null, without && !this.updating ? `${without} ${without === 1 ? "Karte" : "Karten"} ohne Cardmarket-Preis, nicht mitgerechnet.` : null].filter(Boolean);
    $("notes").replaceChildren(...notes.map(t => element("p", { textContent: t })));
    $("collectionTools").hidden = $("line").hidden = !all.length; if (!all.length) { $("filterBox").hidden = true; $("filterOpen").setAttribute("aria-expanded", false); }
    const inSet = new Map(); for (const r of all) inSet.set(r.card.set.id, (inSet.get(r.card.set.id) ?? 0) + r.entry.count);
    const sets = [...new Map(all.map(r => [r.card.set.id, r.card.set])).values()].sort((a, b) => (b.year ?? 0) - (a.year ?? 0) || a.name.localeCompare(b.name));
    $("bySet").replaceChildren(new Option("Alle Sets", ""), ...sets.map(s => new Option(`${s.name} (${inSet.get(s.id)})`, s.id, false, s.id === set)));
    const copies = new Map(); for (const e of this.collection.entries) copies.set(sameKind(e), (copies.get(sameKind(e)) ?? 0) + e.count);
    const fits = (r, f) => f === "alle" || (f === "doppelt" ? copies.get(sameKind(r.entry)) > 1 : f === "offen" ? r.open : f === "pruefen" ? !!r.dearer : f === "ohnepreis" ? r.price.value == null && !!r.info : f === "sprache" ? r.entry.guess || !r.entry.language : f === "schaden" ? !!r.wear : f === "steigt" ? r.move?.way === 1 : f === "faellt" ? r.move?.way === -1 : r.guard.level === f), names = { alle: "Alle", steigt: "▲ Gestiegen", faellt: "▼ Gefallen", doppelt: "Doppelte", schaden: "Beschädigt", offen: "Ausführung offen", pruefen: "Ausführung prüfen", ohnepreis: "Ohne Preis", sprache: "Sprache prüfen", premium: "Premium-Schutz", toploader: "Toploader", huelle: "Sleeve" };
    for (const b of document.querySelectorAll("#filters button")) { const f = b.dataset.filter; const n = all.reduce((n, r) => fits(r, f) ? n + r.entry.count : n, 0); b.setAttribute("aria-pressed", f === this.filter); b.textContent = `${names[f]} ${n}`; b.hidden = !n && f !== this.filter && ["steigt", "faellt", "pruefen", "ohnepreis", "sprache", "premium", "schaden"].includes(f); }
    const worth = [count, total, loaded, all.length].join("|"); if (all.length && this.worthShown !== worth && (!this.updating || !this.worthShown)) { this.worthShown = worth; this.renderWorth(); } // nicht bei jedem Buchstaben der Suche neu rechnen
    const rows = all.filter(r => fits(r, this.filter) && (!$("bySet").value || r.card.set.id === $("bySet").value)
      && fitsWords(words, [...Object.values(r.card.names), r.card.name, r.card.set.name, `${r.card.local}${r.card.set.official}`, rarityOf(r.info) ?? "", this.variantName(r) ?? "", variants(r.info).find(v => v.id === r.entry.variant)?.inPicture ? "Reverse Holo" : ""].map(keyOf), r.card.local));
    const order = { neu: (a, b) => b.entry.added - a.entry.added, wert: (a, b) => (b.worth ?? -1) - (a.worth ?? -1), name: (a, b) => byName.compare(a.card.name, b.card.name), nummer: (a, b) => byName.compare(a.card.set.name, b.card.set.name) || byName.compare(a.card.set.id, b.card.set.id) || byNumber.compare(a.card.local, b.card.local) }[$("sort").value];
    rows.sort(order);
    const assumed = this.filter === "sprache" ? rows.filter(r => r.entry.guess) : [], tongues = [...new Set(assumed.map(r => this.languages[r.entry.language]))];
    $("spoken").hidden = !assumed.length; $("spoken").textContent = tongues.length === 1 ? `Stimmt, alle sind ${tongues[0]}` : `Angenommene Sprachen stimmen (${tongues.join(", ")})`;
    $("plain").hidden = $("shiny").hidden = this.filter !== "offen" || !rows.length; $("nothing").hidden = !all.length || rows.length > 0;
    const limits = [this.filter !== "alle" && names[this.filter], $("bySet").value && sets.find(s => s.id === $("bySet").value)?.name, needle && `„${$("find").value.trim()}“`].filter(Boolean);
    const chosenFilters = limits.length - (needle ? 1 : 0); $("filterOpen").textContent = chosenFilters ? `Filter (${chosenFilters})` : "Filter"; $("filterOpen").classList.toggle("set", !!chosenFilters);
    $("sorted").textContent = { neu: "Neueste zuerst", wert: "Wertvollste zuerst", name: "Nach Name", nummer: "Nach Set und Nummer" }[$("sort").value]; $("nothing").textContent = needle ? `Keine Karte zu „${$("find").value.trim()}“ gefunden.` : "Keine Karte passt zum Filter.";
    $("active").hidden = !limits.length; $("activeText").textContent = limits.length ? `${rows.reduce((n, r) => n + r.entry.count, 0).toLocaleString("de-DE")} von ${count.toLocaleString("de-DE")} Karten: ${limits.join(", ")}` : "";
    const groups = together(rows, ["name", "nummer"].includes($("sort").value)); $("more").hidden = groups.length <= this.limit; // jede Karte je Ausführung einmal, mit Anzahl. Nach Neueste und Wert steht jede Ausführung an ihrem eigenen Platz.
    this.shown = rows.map(r => r.entry.id);
    if (this.picking) for (const id of this.picking) if (!this.collection.get(id)) this.picking.delete(id);
    const chosen = this.picking ? this.collection.entries.filter(e => this.picking.has(e.id)).reduce((n, e) => n + e.count, 0) : 0;
    document.body.classList.toggle("choosing", !!this.picking); $("choose").hidden = !!this.picking; $("chosen").hidden = !this.picking; $("chosenText").textContent = this.picking ? chosen ? `${chosen} ${chosen === 1 ? "Karte" : "Karten"} · ${this.chosenWorth()}` : "Karten antippen" : ""; if (this.picking) this.renderRuns(); $("chosenDelete").disabled = !chosen; for (const b of document.querySelectorAll("#chosenKinds button, #chosenMore > *")) b.disabled = !chosen;
    // Vorhandene Kacheln behalten, damit Bilder beim Aktualisieren nicht flackern.
    const old = new Map([...$("cards").children].map(li => [li.dataset.id, li]));
    $("cards").replaceChildren(...groups.slice(0, this.limit).map(({ rows, count, kind: same }) => {
      const r = rows[0], ids = rows.map(x => x.entry.id), values = rows.map(x => x.worth).filter(v => v != null), low = values.length ? Math.min(...values) : null, from = rows.some(x => x.price.value != null && !x.price.exact) || new Set(values).size > 1;
      const variant = [...new Set(rows.map(x => this.variantName(x)).filter(Boolean))].join(", ") || null, wear = rows.some(x => x.wear === "?") ? "?" : Object.keys(SHARES).findLast(c => rows.some(x => x.wear === c)) ?? null, price = `${low == null ? "" : from ? "ab " : r.cut ? "ca. " : ""}${low == null ? "kein Preis" : euro(low)}`, picked = this.picking ? ids.every(id => this.picking.has(id)) : null, tag = this.label(r), more = variant && ![tag.text, "Ausführung offen"].includes(variant) ? variant : null, state = [picked, count, ids, variant, tag.text, price, wear, r.move?.way && r.move.percent, r.info?.image, r.card.name].join("|");
      const before = old.get(same);
      if (before?.dataset.state === state) return before;
      const li = element("li", {}, element("button", { type: "button", ariaPressed: picked, onclick: () => { if (!this.picking) { this.show1(r.entry.id); return; } if (this.span) { this.pickSpan(ids[0]); return; } for (const id of ids) picked ? this.picking.delete(id) : this.picking.add(id); this.render(); } }, this.encased(r, r.options.find(v => v.id === r.entry.variant)), count > 1 ? element("span", { className: "times", textContent: `×${count}`, ariaLabel: `${count} Stück` }) : null, wear ? element("span", { className: `wear${wear === "?" ? " ask" : ""}`, textContent: wear, ariaLabel: wear === "?" ? "Möglicher Schaden, bitte anschauen" : `Zustand: ${gradeWord(wear)}` }) : null,
        element("strong", { textContent: r.card.name }), element("small", { className: "set", textContent: setLine(r.card) }), element("span", { className: "price", textContent: price }), r.move?.way ? element("small", { className: r.move.way > 0 ? "up" : "down", textContent: `${r.move.way > 0 ? "▲" : "▼"} ${percent(r.move.percent)}` }) : null, more ? element("small", { className: rows.some(x => x.open) ? "open" : "kind", textContent: more }) : null));
      li.dataset.id = same; li.dataset.state = state;
      return li;
    }));
    if ($("sort").value === "nummer") this.setHeads(groups.slice(0, this.limit).map(g => g.rows[0].card.set), rows);
  }

  /** Nach Set sortiert: über jedem Set eine Zeile mit Name und Zahl der Karten. */
  setHeads(sets, rows) {
    const count = new Map(); for (const r of rows) count.set(r.card.set.id, (count.get(r.card.set.id) ?? 0) + r.entry.count);
    [...$("cards").children].forEach((li, i) => { const s = sets[i], n = count.get(s.id); if (s.id !== sets[i - 1]?.id) li.before(element("li", { className: "sethead" }, element("h2", { textContent: s.name }), element("span", { textContent: `${n} ${n === 1 ? "Karte" : "Karten"}` }))); });
  }

  // MARK: Einzelansicht

  show1(id) {
    this.open = id; this.renderDetail(); $("detail").showModal(); this.tilt.sweep(); $("detail").scrollTop = 0;
    const entry = this.collection.get(id), card = entry.card, again = () => { if (this.open && this.collection.get(this.open)?.card === card) this.renderDetail(); };
    (async () => {
      if (this.cards.isStale(card)) { const info = await this.cards.load(card); if (info && this.collection.settle(card, info)) this.save(); again(); }
      const info = this.cards.info(card);
      if (info && !this.cards.sets.has(info.set?.id)) { await this.cards.loadSet(info); again(); }
    })().catch(() => {});
  }

  edit(values) {
    const e = this.collection.change(this.open, values);
    if (e) { this.open = e.id; this.save(); this.renderDetail(); }
  }

  // MARK: Zustand prüfen

  async check(id) {
    const entry = this.collection.get(id); if (!entry) return;
    const run = this.checking = {}, info = this.cards.info(entry.card), dialog = $("check"), body = $("checkBody"), alive = () => this.checking === run && dialog.open;
    const intro = element("p", { className: "hint", textContent: "Nimm die Karte aus der Hülle. Lege sie allein auf eine dunkle, einfarbige Fläche. Fotografiere gerade von oben, ohne Blitz. Die Karte soll das Bild fast ausfüllen." }), result = {}, reply = element("div", { id: "checkResult" });
    const variant = variants(info).find(v => v.id === entry.variant), shiny = variant ? variant.type !== "normal" : !["normal", "flach", "annahme"].includes(entry.finish);
    let original = null;
    const reference = async () => { // möglichst in der Sprache der Karte, sonst ohne Vergleich der Schrift
      return original ??= await this.original(info, entry.language);
    };
    const side = (name, front) => {
      const state = element("p", { className: "sub", role: "status" }), picture = element("div"), file = element("input", { type: "file", accept: "image/*", hidden: true }); file.setAttribute("capture", "environment");
      const button = element("button", { type: "button", className: "main", textContent: `${name} fotografieren`, onclick: () => file.click() });
      file.onchange = async () => {
        const blob = file.files[0]; file.value = ""; if (!blob) return;
        button.disabled = true; result[name] = null; picture.replaceChildren(); reply.replaceChildren(); state.textContent = "Wird gemessen …";
        let r, text;
        try {
          let o = null;
          if (front) try { o = await reference(); } catch { text = "Das Originalbild zum Vergleich lässt sich nicht laden. Dafür brauchst du Internet."; }
          if (!text) { const photo = await pixels(blob, 2016); r = await measure({ photo, reference: o?.picture ?? null, options: { text: o?.text ?? true, shiny: front && shiny, framed: !/^ecard/.test(this.card(entry.card).set.id) } }); }
        } catch { r = { problem: "fehler" }; }
        if (!alive()) return;
        button.disabled = false; state.textContent = text ?? (r.problem ? problems[r.problem] : ""); state.className = text || r.problem ? "warning" : "sub";
        button.textContent = `${name} ${r && !r.problem ? "neu" : "noch einmal"} fotografieren`; button.className = r && !r.problem ? "" : "main";
        if (!r || r.problem) return;
        const c = marked(r); c.setAttribute("role", "img"); c.setAttribute("aria-label", `${name} mit markierten Stellen`); c.onclick = () => body.classList.toggle("wide");
        picture.replaceChildren(c); delete r.image; delete r.mask; result[name] = r; finish();
      };
      return element("section", {}, element("h3", { textContent: name }), picture, state, button, file);
    };
    // Freiwillig: zwei Fotos mit Licht von links und rechts
    const bends = () => {
      const shots = {}, state = element("p", { className: "sub", role: "status" }), picture = element("div"), buttons = ["links", "rechts"].map(where => {
        const file = element("input", { type: "file", accept: "image/*", hidden: true }), button = element("button", { type: "button", textContent: `Licht von ${where}`, onclick: () => file.click() }); file.setAttribute("capture", "environment");
        file.onchange = async () => {
          const blob = file.files[0]; file.value = ""; if (!blob) return;
          shots[where] = blob; button.textContent = `Licht von ${where} ✓`; result.Knicke = null; picture.replaceChildren(); finish(false); state.className = "sub";
          if (!shots.links || !shots.rechts) { state.textContent = "Jetzt das zweite Foto mit der Lampe auf der anderen Seite."; return; }
          for (const b of buttons) b.disabled = true; state.textContent = "Wird verglichen …";
          let r, text;
          try { const o = await reference().catch(() => null); if (!o) text = "Das Originalbild zum Vergleich lässt sich nicht laden. Dafür brauchst du Internet."; else r = await measure({ photo: await pixels(shots.links, 2016), second: await pixels(shots.rechts, 2016), reference: o.picture }); } catch { r = { problem: "fehler" }; }
          if (!alive()) return;
          for (const b of buttons) b.disabled = false;
          if (text || r.problem) { state.className = "warning"; state.textContent = text ?? problems[r.problem]; return; }
          result.Knicke = r.lines; state.textContent = r.lines.length ? "Lila markiert: Hier fällt der Schatten je nach Lampe anders. Schau dir die Stelle an der Karte an." : "Keine längere Linie gefunden.";
          const c = marked(r); c.setAttribute("role", "img"); c.setAttribute("aria-label", "Karte mit markierten Knicken"); c.onclick = () => body.classList.toggle("wide"); picture.replaceChildren(c); finish(false);
        };
        return Object.assign(button, { file });
      });
      return element("details", {}, element("summary", { textContent: "Knicke suchen (freiwillig)" }), element("p", { className: "hint", textContent: "Dunkle den Raum ab. Mache zwei Fotos der Vorderseite: einmal mit einer Lampe flach von links, einmal flach von rechts. Die Karte soll das Bild fast ausfüllen. Auf dunklen Farben und ganz am Rand findet die App keine Knicke." }), element("div", { className: "sides" }, ...buttons), ...buttons.map(b => b.file), state, picture);
    };
    const finish = (jump = true) => {
      const front = result.Vorderseite, back = result["Rückseite"]; if (!front || !back) return;
      const lines = result.Knicke ?? null, g = grade([front, back], lines), long = v => CONDITIONS.find(c => c[0] === v)[1].replace(/ \(.*/, "");
      reply.replaceChildren(element("h3", { textContent: "Ergebnis" }), element("p", { className: "worth", textContent: `${long(g.best)} bis ${long(g.worst)}` }),
        element("dl", {}, ...findings(front, back, lines).map(([k, v]) => element("div", { className: "fact" }, element("dt", { textContent: k }), element("dd", { textContent: v })))),
        element("p", { className: "hint", textContent: "Rot: Farbe fehlt. Grün: dunkler Fleck. Blau: helle Stelle. Lila: Knick. Tippe auf ein Bild, um es groß zu sehen." }),
        element("p", { className: "hint", textContent: "Das ist eine Schätzung, keine offizielle Bewertung. Feine Kratzer und kleine Druckstellen sieht die App nicht. Prüfe sie selbst im schrägen Licht." }),
        element("button", { type: "button", className: "main", textContent: `Als ${long(g.worst)} eintragen`, onclick: () => {
          const e = this.collection.checked(id, g); dialog.close();
          if (e) { this.open = e.id; this.save(); this.renderDetail(); }
        } }), element("p", { className: "hint", textContent: "Eingetragen wird vorsichtshalber die schlechtere der beiden Stufen. Du kannst sie danach ändern." }));
      if (jump) reply.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    body.className = ""; body.replaceChildren(element("h2", { textContent: "Zustand prüfen" }), ...info?.image ? [intro, element("div", { className: "sides" }, side("Vorderseite", true), side("Rückseite", false)), bends(), reply] : [element("p", { className: "hint", textContent: info ? "Für diese Karte gibt es kein Originalbild zum Vergleich. Den Zustand musst du hier selbst wählen." : "Kartendaten sind noch nicht geladen. Dafür brauchst du Internet." })]);
    dialog.onclose = () => { if (this.checking === run) this.checking = null; body.replaceChildren(); };
    dialog.showModal(); dialog.scrollTop = 0;
  }

  /** Löscht Exemplare nach Rückfrage. Kurz danach lässt es sich noch zurücknehmen. */
  discard(entry, n) {
    const { name } = this.card(entry.card), copy = structuredClone(entry), all = n >= entry.count;
    if (!confirm(`${n > 1 ? `${this.collection.entries.some(e => e !== entry && sameKind(e) === sameKind(entry)) ? "Diese" : "Alle"} ${n} Exemplare von ${name}` : name} aus der Sammlung löschen?`)) return;
    this.collection.setCount(entry.id, entry.count - n); this.save();
    const rest = all && this.collection.entries.find(e => sameKind(e) === sameKind(copy)); if (rest) this.open = rest.id; // weitere Exemplare derselben Karte und Ausführung: dort weitermachen
    if (all && !rest) $("detail").close(); else this.renderDetail();
    this.offerUndo(`${n > 1 ? `${n}× ` : ""}${name} gelöscht`, () => { this.collection.putBack(copy, n); if (!this.collection.get(this.open)) this.open = this.collection.entries.find(e => sameKind(e) === sameKind(copy))?.id; }, all && !rest ? document.body : $("detail"));
  }
  offerUndo(text, restore, place = document.body, seconds = 10) {
    clearTimeout(this.undoTimer); $("undoText").textContent = text; $("undo").hidden = false; place.append($("undo"));
    const hide = () => { $("undo").hidden = true; }; this.undoTimer = setTimeout(hide, seconds * 1000);
    $("undoButton").onclick = () => { clearTimeout(this.undoTimer); hide(); restore(); this.save(); if ($("detail").open) this.renderDetail(); this.render(); };
  }
  /** Gesamtwert der gewählten Karten */
  chosenWorth() { const rows = this.collection.entries.filter(e => this.picking.has(e.id)).map(e => this.row(e)), none = rows.every(r => r.worth == null); return none ? "kein Preis" : euro(rows.reduce((s, r) => s + (r.worth ?? 0) * r.entry.count, 0)); }
  /** Scan-Durchgänge: Liegen mehr als 15 Minuten dazwischen, beginnt ein neuer. Der neueste zuerst. */
  renderRuns() {
    if (this.runs) return; const all = this.collection.entries.flatMap(e => (e.scans ?? []).map(s => readScan(e.card, s).at)).sort((a, b) => b - a), runs = []; this.runs = runs;
    for (const at of all) { const r = runs.at(-1); if (r && r.from - at < 900000) { r.from = at; r.n++; } else if (runs.length < 12) runs.push({ from: at, to: at, n: 1 }); else break; }
    const time = t => new Date(t).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }), date = t => new Date(t).toDateString() === new Date().toDateString() ? "Heute" : new Date(t).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" }), group = element("optgroup", { label: "Gescannt" }, ...runs.map((r, i) => new Option(`${date(r.from)}, ${time(r.from)} bis ${time(r.to)} · ${r.n} ${r.n === 1 ? "Karte" : "Karten"}`, i)));
    $("chosenRange").replaceChildren(new Option("Auswahl", "-"), new Option("Alle angezeigten", "all"), new Option("Von Karte bis Karte", "span"), new Option("Keine", "none"), ...(runs.length ? [group] : []));
  }
  /** Wählt alle Karten eines Durchgangs. Exemplare aus anderen Durchgängen werden dafür abgetrennt gezählt und bleiben außen vor. */
  pickRun(i) {
    const r = this.runs[i], within = e => (e.scans ?? []).filter(s => { const { at } = readScan(e.card, s); return at >= r.from && at <= r.to; }).length, hit = this.collection.entries.filter(within), whole = hit.filter(e => within(e) === e.count), mixed = hit.length - whole.length;
    this.filter = "alle"; $("find").value = $("bySet").value = ""; this.picking = new Set(whole.map(e => e.id));
    if (mixed) alert(`${mixed === 1 ? "Eine Karte hast du" : `${mixed} Karten hast du`} auch in einem anderen Durchgang gescannt. ${mixed === 1 ? "Sie ist" : "Sie sind"} nicht mit ausgewählt.`);
  }
  /** Zwei Karten antippen: alles dazwischen ist gewählt */
  pickSpan(id) {
    if (!this.spanFrom) { this.spanFrom = id; this.picking.add(id); this.render(); $("chosenText").textContent = "Jetzt die letzte Karte antippen"; return; }
    const [a, b] = [this.shown.indexOf(this.spanFrom), this.shown.indexOf(id)].sort((x, y) => x - y); if (a >= 0) for (const x of this.shown.slice(a, b + 1)) this.picking.add(x); this.spanFrom = null; this.span = false; this.render();
  }
  /** Dieselbe Karte mit oder ohne Stempel der 1. Auflage */
  otherEdition(e, first) { const all = variants(this.cards.info(e.card)).filter(v => !v.special && v.first === first), own = variants(this.cards.info(e.card)).find(v => v.id === e.variant), same = all.filter(v => !own || v.type === own.type); return first !== undefined && variants(this.cards.info(e.card)).some(v => v.first) ? (same[0] ?? null)?.id ?? null : null; }

  // MARK: Neu analysieren

  /** Prüft Karten an ihren aufgehobenen Fotos noch einmal. Übernommen wird nur, was der Nutzer antippt. */
  async recheck(ids) {
    const jobs = ids.flatMap(id => { const e = this.collection.get(id); return (e?.scans ?? []).map(s => ({ id, card: e.card, at: readScan(e.card, s).at })); }), run = this.checking = {}, many = n => n === 1 ? "1 Karte" : `${n} Karten`, list = $("recheckList"), open = []; let none = 0, same = 0, done = 0, failed = null;
    const say = text => { $("recheckText").textContent = text; }; $("recheckAll").hidden = true; $("recheckDone").textContent = "Abbrechen"; $("recheckBar").hidden = false; $("recheckBar").value = 0; list.replaceChildren(); $("recheck").showModal(); say(jobs.length ? `Karte 1 von ${jobs.length} …` : "Zu dieser Karte ist kein Scan gespeichert.");
    for (const job of jobs) {
      let found = null; try { found = await this.analyse(job.at, job.card); } catch (e) { failed = e.message; if (e.kind === "offline" || e.kind === "schluessel") break; } if (this.checking !== run) return;
      $("recheckBar").value = ++done / jobs.length; if (done < jobs.length) say(`Karte ${done + 1} von ${jobs.length} …`);
      const now = this.collection.holding(job.id, job.card, job.at); if (!found || !now) { none++; continue; }
      if (found.proof && found.card === now.card && now.proof !== found.proof) { now.proof = found.proof; this.save(); }
      const change = this.news(now, found); if (!change) { same++; continue; }
      const apply = () => { const e = this.collection.correct(now.id, job.at, change.values); if (e) { if (change.values.card) this.teach?.(job.at, e.card, job.card); this.cards.load(e.card).then(info => { if (info && this.collection.settle(e.card, info)) this.save(); this.render(); }).catch(() => {}); this.save(); if (this.open) this.open = e.id; } return !!e; }, item = { apply, li: null };
      const act = element("button", { type: "button", className: "main", textContent: "Übernehmen", onclick: () => { take(item); } });
      item.li = element("li", {}, element("img", { src: URL.createObjectURL(found.photo), alt: "Dein Foto" }), element("div", {}, element("strong", { textContent: this.card(now.card).name }), ...change.lines.map(([what, from, to]) => element("p", {}, element("span", { textContent: `${what}: ${from}` }), element("b", { textContent: `→ ${to}` }))), act)); open.push(item); list.append(item.li);
    }
    const take = item => { if (!open.includes(item)) return; open.splice(open.indexOf(item), 1); const ok = item.apply(); item.li.querySelector("button").replaceWith(element("em", { textContent: ok ? "Übernommen" : "Nicht mehr möglich" })); $("recheckAll").hidden = open.length < 2; if ($("detail").open) this.renderDetail(); this.render(); };
    $("recheckBar").hidden = true; $("recheckDone").textContent = "Fertig"; $("recheckAll").hidden = open.length < 2; $("recheckAll").onclick = () => { for (const i of [...open]) take(i); };
    say([failed && `Abgebrochen: ${failed}`, open.length && `${many(open.length)} mit Unterschieden. Tippe auf „Übernehmen“, wenn das Neue stimmt.`, same && `${many(same)}: alles bestätigt.`, none && `${many(none)} ohne Foto. Fotos gibt es von Scans ab Version 9.11.`].filter(Boolean).join(" ") || "Zu dieser Karte ist kein Scan gespeichert.");
  }
  /** Was sich gegenüber dem Eintrag ändern würde. Nur sicher Erkanntes, und nichts gegen deine eigene Bestätigung. */
  news(entry, found) {
    const lines = [], values = {}, speak = l => this.languages[l] ?? "offen", kind = (card, id) => variants(this.cards.info(card)).find(v => v.id === id)?.name ?? "offen", full = id => { const c = this.card(id); return `${c.name}, ${c.set.name} ${c.local}`; };
    if (found.sure && found.card !== entry.card) { values.card = found.card; lines.push(["Karte", full(entry.card), full(found.card)]); }
    const card = values.card ?? entry.card; if (!values.card && !found.sure) return null;
    if (found.language && !found.guessed && (values.card || found.language !== entry.language || entry.guess)) { values.language = found.language; if (found.language !== entry.language) lines.push(["Sprache", speak(entry.language), speak(found.language)]); } else if (values.card) { values.language = entry.language; if (entry.guess) values.guess = true; }
    if (found.variant && found.finish !== "annahme" && (values.card || found.variant !== entry.variant && !entry.sure)) { values.variant = found.variant; values.finish = found.finish; if (!values.card || kind(card, found.variant) !== kind(entry.card, entry.variant)) lines.push(["Ausführung", kind(entry.card, entry.variant), kind(card, found.variant)]); }
    return lines.length ? { lines, values } : null;
  }
  /** Eine falsch erkannte Karte direkt in der Sammlung austauschen */
  async exchange(entry) {
    const id = await this.pick("Welche Karte ist es wirklich?"); if (!id || id === entry.card || !this.collection.get(entry.id)) return;
    const wrong = entry.card, before = structuredClone(this.collection.entries), total = this.collection.count, name = this.card(id).name, spoken = this.card(id).names[entry.language] ? { language: entry.language, ...(entry.guess ? { guess: true } : {}) } : {}, e = this.collection.correct(entry.id, null, { card: id, ...spoken }); if (!e) return;
    const scan = e.scans?.[0], forget = scan ? this.teach?.(readScan(id, scan).at, id, wrong) : null;
    this.open = e.id; this.save(); this.renderDetail(); this.render(); this.cards.load(id).then(info => { if (info && this.collection.settle(id, info)) this.save(); if (this.open === e.id) this.renderDetail(); this.render(); }).catch(() => {});
    this.offerUndo(`${name} eingetragen`, () => { if (this.collection.count === total) { this.collection.entries = before; this.open = entry.id; forget?.(); } }, $("detail"));
  }
  /** Ausführung für viele Karten auf einmal */
  markAll(ids, kind, name) {
    const many = n => n === 1 ? "1 Karte" : `${n.toLocaleString("de-DE")} Karten`, n = this.collection.entries.filter(e => ids.includes(e.id)).reduce((s, e) => s + e.count, 0);
    if (!n || !confirm(`${many(n)} auf „${name}“ stellen?`)) return;
    this.several(name, "weil es diese Ausführung nicht oder mehrfach gibt", () => this.collection.markAll(ids, kind, id => this.cards.info(id)));
  }
  /** Sprache, Zustand oder Bestätigung für alle gewählten Karten */
  setAll(values, name, { allowed, why = "" } = {}) {
    const ids = [...this.picking], n = this.collection.entries.filter(e => ids.includes(e.id)).reduce((s, e) => s + e.count, 0);
    if (!n || !confirm(`${n === 1 ? "1 Karte" : `${n.toLocaleString("de-DE")} Karten`}: „${name}“ eintragen?`)) return;
    this.several(name, why, () => this.collection.setAll(ids, values, allowed));
  }
  several(name, why, work) {
    const many = n => n === 1 ? "1 Karte" : `${n.toLocaleString("de-DE")} Karten`, before = structuredClone(this.collection.entries), { changed, left } = work(), total = this.collection.count;
    this.picking = null; if (changed) this.save(); this.render();
    if (left) alert(`${many(changed)} auf „${name}“ gestellt. Bei ${left === 1 ? "einer" : left} geht das nicht, ${why}. ${left === 1 ? "Sie bleibt" : "Sie bleiben"}, wie ${left === 1 ? "sie ist" : "sie sind"}.`);
    if (changed) this.offerUndo(`${many(changed)}: ${name}`, () => { if (this.collection.count === total) this.collection.entries = before; else alert("Inzwischen sind Karten dazugekommen. Das lässt sich nicht mehr zurücknehmen."); });
  }
  discardChosen() {
    const gone = this.collection.entries.filter(e => this.picking.has(e.id)).map(e => structuredClone(e)), n = gone.reduce((s, e) => s + e.count, 0), text = n === 1 ? "1 Karte" : `${n} Karten`;
    if (!n || !confirm(`${text} aus der Sammlung löschen?`)) return;
    for (const e of gone) this.collection.setCount(e.id, 0);
    this.save(); this.picking = null; this.render();
    this.offerUndo(`${text} gelöscht`, () => { for (const e of gone) this.collection.putBack(e, e.count); });
  }
  /** Leert die ganze Sammlung nach Rückfrage. Der letzte Stand auf GitHub bleibt dort im Verlauf. */
  askWipe() {
    const n = this.collection.count, text = n === 1 ? "1 Karte" : `${n.toLocaleString("de-DE")} Karten`;
    if (!this.readable) return this.message("Die gespeicherte Sammlung ist nicht lesbar und wird nicht überschrieben. Bitte melden.", "warn", 8);
    if (!n) { alert("Deine Sammlung ist schon leer."); return; }
    $("wipeText").textContent = `${text} und die Scan-Liste werden gelöscht. ${this.cloud.state === "gut" ? "Der jetzige Stand liegt auf GitHub. Du kannst ihn dort später über den Verlauf zurückholen." : "Der jetzige Stand ist nicht auf GitHub gesichert. Brauchst du die Karten noch, sichere sie vorher."}`;
    $("wipeYes").textContent = `${text} löschen`; $("wipe").returnValue = "";
    $("wipe").onclose = () => {
      if ($("wipe").returnValue !== "yes") return;
      const gone = this.collection.entries.map(e => structuredClone(e)), bringBack = this.emptied();
      this.collection = new Collection(); this.save(); this.render();
      this.offerUndo("Sammlung geleert", () => { for (const e of gone) this.collection.putBack(e, e.count); bringBack(); }, document.body, 20);
    };
    $("wipe").showModal();
  }

  /** Mögliche Schäden aus dem Scan mit markiertem Bild. Der Nutzer entscheidet. */
  harmBox(entry) {
    const { damage } = entry, grade = suggestion(damage), name = gradeWord(grade), figure = element("figure", { className: "harm", hidden: true });
    if (damage.key) pictureOf(damage.key).then(blob => {
      if (!blob) return;
      const url = URL.createObjectURL(blob), img = element("img", { src: url, alt: "Deine Karte mit markierten Stellen", onload: () => URL.revokeObjectURL(url) });
      const marks = damage.places.map(([, , [a, b, c, d]]) => { const m = element("i"); Object.assign(m.style, { left: `${a * 100}%`, top: `${b * 100}%`, width: `${(c - a) * 100}%`, height: `${(d - b) * 100}%` }); return m; });
      figure.append(img, ...marks); figure.hidden = false;
    });
    const full = this.row(entry).price.value, after = worthOf(full, { condition: grade }, this.shares());
    const rows = areas(damage).map(([k, g, list]) => element("div", { className: "fact" }, element("dt", {}, k, element("small", { textContent: [...new Set(list.map(p => spots([p]).replace(/^(Ecke|Rand) /, "")))].join(", ") })), element("dd", { textContent: big(gradeWord(g)) })));
    const done = values => { this.collection.change(entry.id, { ...values, damage: { ...damage, seen: true } }); this.save(); this.renderDetail(); };
    const actions = damage.seen ? [] : [element("button", { type: "button", textContent: `„${big(name)}“ eintragen`, onclick: () => done({ condition: grade }) })];
    return [element("h3", { textContent: damage.seen ? "Schäden" : "Mögliche Schäden" }), element("div", { className: "box" }, figure, ...rows, ...actions,
      element("button", { type: "button", textContent: "Stimmt nicht, Hinweis entfernen", onclick: () => { const e = this.collection.unharm(entry.id); if (e) this.open = e.id; this.save(); this.renderDetail(); } })),
      element("p", { className: "hint", textContent: `${damage.seen ? "" : `Das hat die Kamera beim Scannen gesehen. Schau dir die Stellen an der Karte an. Der schwächste Bereich bestimmt den Vorschlag. ${full ? `Trägst du ihn ein, sinkt der Wert von ${euro(full)} auf etwa ${euro(after)}. ` : ""}`}Feine Kratzer, Knicke und die Rückseite sieht sie nicht.` })];
  }

  renderDetail() {
    const entry = this.collection.get(this.open);
    if (!entry) { $("detail").close(); return; }
    const r = this.row(entry), { card, info, options } = r, price = entry.variant ? priceOf(info, entry.variant) : null, set = this.cards.sets.get(info?.set?.id);
    const line = (name, value, className = "") => element("div", { className: `fact ${className}` }, element("dt", { textContent: name }), element("dd", {}, value));
    const select = (name, list, value, change) => element("label", { className: "fact" }, element("span", { textContent: name }), element("select", { ariaLabel: name, onchange: e => change(e.target.value) }, ...list.map(([v, t]) => new Option(t, v, false, v === (value ?? "")))));
    const number = element("div", { className: "stepper" }, element("button", { type: "button", textContent: "−", ariaLabel: "Eine Karte weniger", onclick: () => {
      if (entry.count === 1 && !confirm(`${card.name} aus der Sammlung entfernen?`)) return;
      this.collection.setCount(entry.id, entry.count - 1); this.save(); this.renderDetail();
    } }), element("output", { textContent: entry.count }), element("button", { type: "button", textContent: "+", ariaLabel: "Eine Karte mehr", onclick: () => { this.collection.more(entry.id); this.save(); this.renderDetail(); if (entry.check || entry.damage) alert("Die weitere Karte steht als eigener Eintrag in der Sammlung, weil der geprüfte Zustand nur für diese hier gilt."); } }));
    const parts = [element("div", { className: "large" }, this.encased(r, options.find(v => v.id === entry.variant), { film: true, large: true }))];
    const title = element("div", { className: "title" }, element("h2", { textContent: card.name }),
      element("p", { className: "sub", textContent: setLine(card) })); parts.push(title);
    const rarity = rarityOf(info), badges = [/^(keine|none)$/i.test(rarity ?? "") ? null : rarity, this.variantName(r)].filter(Boolean);
    if (badges.length) title.append(element("p", { className: "badges" }, ...badges.map(t => element("span", { textContent: t, className: t === "Ausführung offen" ? "open" : "" }))));

    // Mehrere Einträge derselben Karte in derselben Ausführung, etwa in zwei Sprachen: hier umschalten. Normal, Holo und Reverse sind eigene Karten.
    const copies = this.collection.entries.filter(e => sameKind(e) === sameKind(entry)), total = copies.reduce((n, e) => n + e.count, 0);
    if (copies.length > 1) parts.push(element("h3", { textContent: `Du hast diese Karte ${total}-mal` }), element("div", { className: "copies" }, ...copies.map(e => element("button", { type: "button", ariaPressed: e === entry, onclick: () => { this.open = e.id; this.renderDetail(); },
      textContent: `${e.count}× ${[this.spokenName(e), this.variantName(this.row(e)), e.condition].filter(Boolean).join(" · ")}` }))));

    if (entry.damage) parts.push(...this.harmBox(entry));

    // Preis, Verlauf und Schutz in einem Kasten
    const past = Object.entries(this.cards.known.get(entry.card)?.history ?? {}).map(([d, v]) => [d, v[entry.variant]]).filter(([, v]) => v != null).sort((a, b) => a[0] < b[0] ? -1 : 1), value = [], below = [];
    const trend = (name, text, days = []) => value.push(element("div", { className: "trend" }, element("div", {}, element("p", { className: "sub", textContent: name }), element("p", { className: "worth", textContent: text })), this.step(days)));
    if (r.cut) trend(`Geschätzt: ${gradeWord(entry.condition)}`, `ca. ${euro(r.worth)}`);
    if (price?.trend != null) { trend(price.listed == null ? "Preistrend Cardmarket" : "Durchschnitt bei Cardmarket", euro(price.trend), past); below.push(price.listed == null ? `Stand ${day(price.updated)}.` : `Stand ${day(price.updated)}. Der Preistrend steht gerade auf ${euro(price.listed)}. Einzelne Verkäufe können ihn verziehen, deshalb zählt der mittlere Wert aus Trend, 7 und 30 Tagen.`); }
    else if (r.price.value != null) { trend("Preistrend Cardmarket", r.price.top > r.price.value ? `${euro(r.price.value)} bis ${euro(r.price.top)}` : euro(r.price.value)); value.push(element("p", { className: "sub", textContent: "Wähle unten die Ausführung, dann steht hier der genaue Preis." })); }
    else value.push(element("p", { className: "sub", textContent: info ? "Für diese Ausführung gibt es keinen Cardmarket-Preis." : entry.card.startsWith("energie-") ? "Für Basis-Energien ohne Kartennummer gibt es keine Preise und Kartendaten. Das Bild ist ein Beispiel, der Hintergrund kann je nach Druckjahr etwas anders aussehen." : "Kartendaten sind noch nicht geladen. Dafür brauchst du Internet." }));
    if (r.move?.way) value.push(element("p", { className: `move-note ${r.move.way > 0 ? "up" : "down"}`, textContent: `${r.move.way > 0 ? "▲ Gestiegen" : "▼ Gefallen"}: 7 Tage ${euro(r.move.to)}, 30 Tage ${euro(r.move.from)} (${percent(r.move.percent)})` }));
    if (price) value.push(this.chart(past, "Preis"));
    if (price?.trend != null && entry.count > 1) value.push(line(`${entry.count} Stück zusammen`, `${r.cut ? "ca. " : ""}${euro(r.worth * entry.count)}`));
    if (r.guard.level) { value.push(line("Schutz", guardText(r.guard), ["toploader", "premium"].includes(r.guard.level) ? "strong" : "")); if (r.guard.more) below.push(`Je nach Ausführung wäre es „${PROTECTION[r.guard.more]}“. Wähle die Ausführung, dann steht der Schutz fest.`); }
    if (price) {
      const rows = [["Günstigstes Angebot", price.low], ["Durchschnitt 30 Tage", price.avg30], ["Durchschnitt 7 Tage", price.avg7], ["Durchschnitt 1 Tag", price.avg1]].filter(([, v]) => v != null).map(([k, v]) => line(k, euro(v)));
      if (price.us != null) rows.push(line("US-Markt (TCGplayer)", price.us.toLocaleString("de-DE", { style: "currency", currency: "USD" })));
      if (price.product) rows.push(line("Cardmarket-Produktnummer", String(price.product)));
      value.push(...rows.splice(0, 2)); if (rows.length) value.push(element("details", { open: !!this.allPrices, ontoggle: e => { this.allPrices = e.target.open; } }, element("summary", { textContent: "Alle Preise" }), ...rows));
    }
    if (r.cut) below.push(`Die Schätzung nimmt ${this.shares()[entry.condition].toLocaleString("de-DE")}\u00a0% vom Marktpreis. Den Anteil kannst du in den Einstellungen ändern. Der Schutz richtet sich nach dem vollen Preis.`);
    if (r.price.value != null) below.push("Der Preis gilt für alle Zustände und Sprachen zusammen. Cardmarket gibt ihn nicht getrennt heraus.");
    parts.push(element("h3", { textContent: "Preis" }), element("div", { className: "box" }, ...value)); if (below.length) parts.push(element("p", { className: "hint", textContent: below.join(" ") }));
    const own = options.find(v => v.id === entry.variant), other = own && options.find(v => !v.special && v.type === own.type && v.first !== own.first && v.market?.idProduct && v.market.idProduct === own.market?.idProduct);
    if (other) parts.push(element("p", { className: "hint", textContent: `Cardmarket führt diese Karte mit und ohne Stempel „Edition 1“ als ein Produkt. ${own.first ? "Mit Stempel ist sie oft mehr wert als der angezeigte Preis." : "Angebote mit Stempel sind im Preis enthalten."}` }));

    // Mein Exemplar
    const mine = [];
    if (options.length) mine.push(select("Ausführung", [...(entry.variant ? [] : [["", "Bitte wählen"]]), ...options.map(v => [v.id, v.name])], entry.variant, v => v && this.edit({ variant: v, sure: true })));
    if (r.dearer) mine.push(element("p", { className: "sub", textContent: `Könnte auch „${r.dearer.name}“ sein, dann rund ${euro(r.dearer.price)}. Die Kamera konnte das nicht ausschließen.` }), element("button", { type: "button", textContent: "Ausführung stimmt", onclick: () => this.edit({ sure: true }) }));
    const seen = entry.damage ? { damage: { ...entry.damage, seen: true } } : {};
    mine.push(select(entry.count > 1 ? `Zustand aller ${entry.count}` : "Zustand", CONDITIONS, entry.condition, v => this.edit({ condition: v, ...seen })));
    if (entry.count > 1) mine.push(select("Nur eine davon", [["-", "Wählen"], ...CONDITIONS.filter(c => c[0] && c[0] !== entry.condition)], "-", v => { const e = this.collection.split(entry.id, { condition: v }); if (e) { this.open = e.id; this.save(); this.renderDetail(); } }));
    if (entry.check) mine.push(element("p", { className: "hint", textContent: `Geprüft am ${new Date(entry.check.at).toLocaleDateString("de-DE")}: geschätzt ${entry.check.best} bis ${entry.check.worst}.` }));
    mine.push(element("button", { type: "button", textContent: entry.count > 1 ? "Zustand einer Karte prüfen" : entry.check ? "Zustand neu prüfen" : "Zustand prüfen", onclick: () => this.check(entry.id) }));
    const spoken = Object.keys(card.names).filter(l => this.languages[l]);
    if (spoken.length) mine.push(select("Sprache", [...(entry.language ? [] : [["", "Nicht erkannt"]]), ...spoken.map(l => [l, this.languages[l]])], entry.language, v => v && this.edit({ language: v })));
    if (entry.guess) mine.push(element("p", { className: "hint", textContent: "Die Sprache war nicht zu lesen und ist nach deinen anderen Karten angenommen." }), element("button", { type: "button", textContent: `✓ ${this.languages[entry.language]} stimmt`, onclick: () => this.edit({ language: entry.language }) }));
    mine.push(element("div", { className: "fact" }, element("span", { textContent: "Anzahl" }), number));
    if (entry.count > 1 && options.length > 1) mine.push(element("button", { type: "button", textContent: "Ein Exemplar hat eine andere Ausführung", onclick: () => {
      const other = $("other"); other.replaceChildren(...options.filter(v => v.id !== entry.variant).map(v => element("button", { type: "button", textContent: v.name, onclick: () => { const e = this.collection.split(entry.id, { variant: v.id }); if (e) { this.open = e.id; this.save(); this.renderDetail(); $("detail").scrollTop = 0; } } }))); other.hidden = false;
    } }), element("div", { id: "other", hidden: true }));
    parts.push(element("h3", { textContent: "Meine Karte" }), element("div", { className: "box" }, ...mine));
    { // Was geprüft ist und was nur angenommen
      const mark = { "+": "✓", "-": "✗", "?": "–" }, own = { "+": "ok", "-": "bad", "?": "" }, only = options.filter(v => !v.special).length === 1, how = entry.sure ? ["von dir bestätigt", "+"] : !entry.variant ? ["noch offen", "?"] : only ? ["es gibt nur diese", "+"] : ["reverse", "flach", "stempel", "ohne"].includes(entry.finish) ? r.dearer || entry.finish === "flach" && smoothReverse(entry.card) && options.some(v => v.type === "reverse") ? ["teilweise geprüft", "?"] : ["von der Kamera geprüft", "+"] : ["angenommen", "?"];
      const checks = [...describe(entry.proof), ["Ausführung", ...how], ["Sprache", ...(entry.guess ? ["angenommen", "?"] : entry.language ? ["steht fest", "+"] : ["nicht erkannt", "?"])]];
      parts.push(element("h3", { textContent: "Was geprüft ist" }), element("div", { className: "box checks" }, ...checks.map(([k, v, m]) => element("p", { className: own[m] }, element("span", { textContent: k }), element("b", { textContent: `${mark[m]} ${v}` }))), element("button", { type: "button", textContent: "Neu analysieren", onclick: () => this.recheck([entry.id]) }), element("button", { type: "button", textContent: entry.count > 1 ? "Ein Exemplar ist eine andere Karte" : "Das ist eine andere Karte", onclick: () => this.exchange(entry) })));
      if (!entry.proof) parts.push(element("p", { className: "hint", textContent: "Name, Nummer und Bild stehen hier erst bei Karten, die du ab jetzt scannst." }));
    }
    { // Wann welches Exemplar gescannt wurde, das neueste zuerst
      const scans = (entry.scans ?? []).map(s => readScan(entry.card, s)).reverse(), rest = entry.count - scans.length, when = at => `${new Date(at).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })} Uhr`;
      const rows = scans.map(s => line(when(s.at), s.valid ? `Code ${s.code}` : `Code ${s.code} passt nicht`, s.valid ? "scanned" : "scanned odd")); if (rest) rows.push(element("p", { className: "sub", textContent: scans.length ? `${rest} weitere${rest === 1 ? "s" : ""} ohne Zeitpunkt` : "Zeitpunkt nicht bekannt" }));
      parts.push(element("h3", { textContent: "Gescannt" }), element("div", { className: "box" }, ...rows.splice(0, 4), ...(rows.length ? [element("details", {}, element("summary", { textContent: "Alle anzeigen" }), ...rows)] : [])), element("p", { className: "hint", textContent: "Der Prüfcode gehört zu Karte und Zeitpunkt. Damit zählt derselbe Scan nie zweimal." }));
    }
    parts.push(element("div", { className: "delete" }, ...(entry.count > 1 ? [[1, "Eine löschen"], [entry.count, `${copies.length > 1 ? "Diese" : "Alle"} ${entry.count} löschen`]] : [[1, copies.length > 1 ? "Dieses Exemplar löschen" : "Karte löschen"]]).map(([n, textContent]) => element("button", { type: "button", className: "danger", textContent, onclick: () => this.discard(entry, n) }))));
    if (entry.finish === "annahme" && entry.variant && entry.variant === settledVariant(info, "annahme", entry.guess ? null : entry.language)) parts.push(element("p", { className: "hint", textContent: "Ausführung angenommen: Die Kamera hat keinen Glanz gesehen oder konnte ihn nicht vergleichen. Stimmt sie nicht, ändere sie oben." }));
    if (["reverse", "flach", "stempel", "ohne"].includes(entry.finish) && entry.variant && entry.variant === settledVariant(info, entry.finish, entry.guess ? null : entry.language, true)) parts.push(element("p", { className: "hint", textContent: `Ausführung von der Kamera erkannt. ${options.some(v => v.foil && !v.special) ? "Seltene Sonderdrucke mit eigenem Muster erkennt sie noch nicht. " : ""}Stimmt sie nicht, ändere sie oben.` }));

    const german = isGerman(pictureSources(entry.card, info, false, entry.language).find(u => !gone.has(u)) ?? "");
    if (options.length) parts.push(element("h3", { textContent: options.length > 1 ? "Daran erkennst du die Ausführung" : "Ausführung" }), element("div", { className: "box looks" }, ...options.map(v => { const picture = this.encased(r, v, { film: true }), sign = signsOf(v, options, info, shineOf(info, v).area, german); if (sign.spot && info.image) picture.lastChild.append(element("i", { className: `spot ${sign.has ? "" : "none"}`, style: `left:${sign.spot[0] * 100}%;top:${sign.spot[1] * 100}%` })); return element("figure", {}, picture, element("figcaption", {}, element("strong", { textContent: v.name }), v.id === entry.variant ? element("em", { textContent: "Deine Karte" }) : null, element("span", { textContent: euro(priceOf(info, v.id)?.trend) }), element("ul", {}, ...sign.text.map(t => element("li", { textContent: t }))), sign.missing ? element("small", { textContent: sign.missing }) : null)); })),
      element("p", { className: "hint", textContent: `Die Datenbank hat je Karte nur ein Foto. ${options.some(v => v.type !== "normal") ? "Etikett und Glanz ergänzt die App. In echt sieht der Glanz je nach Licht anders aus. " : ""}${options.some(v => v.first) && repairOf(entry.card, true, german) ? "Der gestrichelte Kreis zeigt, wo der Stempel fehlt." : ""}`.trim() }));

    const list = facts(info, set);
    if (list.length) parts.push(element("h3", { textContent: "Karteninfos" }), element("dl", { className: "box" }, ...list.map(([k, v]) => line(k, v))));
    const moves = [...(info?.abilities ?? []).map(a => ({ kind: a.type ?? "Fähigkeit", ...a })), ...(info?.attacks ?? []).map(a => ({ kind: a.cost?.join(", "), ...a }))];
    if (moves.length) parts.push(element("h3", { textContent: "Fähigkeiten und Attacken" }), element("div", { className: "box" }, ...moves.map(m => element("div", { className: "move" }, element("div", {}, element("strong", { textContent: m.name ?? "" }), m.damage != null ? element("b", { textContent: m.damage }) : null), m.kind ? element("small", { textContent: m.kind }) : null, m.effect ? element("p", { textContent: m.effect }) : null))));
    if (info?.effect) parts.push(element("h3", { textContent: "Kartentext" }), element("p", { className: "box text", textContent: info.effect }));
    if (info?.description) parts.push(element("h3", { textContent: "Beschreibung" }), element("p", { className: "box text", textContent: info.description }));
    parts.push(element("p", { className: "hint", textContent: `Kartendaten und Preise: TCGdex.` }));

    // Bild nicht neu laden, wenn sich nur Angaben ändern.
    const body = $("detailBody"), before = body.querySelector(".large"), image = `${entry.card}|${info?.image}|${entry.variant}`;
    if (before && body.dataset.image === image) parts[0] = before;
    body.dataset.image = image; body.replaceChildren(...parts);
  }

  /** Wert der ganzen Sammlung über die gespeicherten Tage */
  renderWorth() {
    const days = worthByDay(this.collection.entries, id => this.cards.info(id), id => this.cards.known.get(id)?.history), several = days.length > 1, chart = this.chart(days, "Wert");
    $("curve").hidden = $("step").hidden = !several; $("curve").replaceChildren(...(several ? [chart] : [])); $("step").replaceChildren(...(several ? this.step(days).childNodes : []));
    $("worthBody").replaceChildren(several ? element("p", { textContent: "Der Verlauf ist mit den Karten gerechnet, die du heute hast." }) : chart,
      element("p", { textContent: `Eine Karte gilt als gestiegen oder gefallen, wenn der Durchschnitt der letzten 7 Tage mindestens ${MOVE.percent}\u00a0% und ${euro(MOVE.amount)} vom 30-Tage-Durchschnitt abweicht. Karten unter ${euro(MOVE.price)} zählen nicht, ihre Preise schwanken zu stark.` }));
  }

  /** Veränderung seit dem ersten gespeicherten Tag */
  step(days) {
    if (days.length < 2) return null;
    const change = days.at(-1)[1] - days[0][1], way = Math.abs(change) < 0.005 ? 0 : Math.sign(change);
    return element("p", { className: "step" }, element("b", { className: ["down", "", "up"][way + 1], textContent: way ? `${way > 0 ? "▲ +" : "▼ −"}${euro(Math.abs(change))}` : "Unverändert" }), " ", element("span", { textContent: `seit ${day(days[0][0])}` }));
  }
  /** Nur echte, an verschiedenen Tagen gespeicherte Werte. */
  chart(days, name) {
    if (days.length < 2) return element("p", { className: "sub", textContent: "Ab dem zweiten Tag siehst du hier eine Kurve. Jeder Tag, an dem du die Sammlung öffnest, wird gespeichert." });
    const W = 340, H = 120, t = days.map(d => Date.parse(d[0])), v = days.map(d => d[1]), low = Math.min(...v), high = Math.max(...v), x = i => (t[i] - t[0]) / (t.at(-1) - t[0]) * W, y = i => high === low ? H / 2 : H - 10 - (v[i] - low) / (high - low) * (H - 20);
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"), add = (tag, attributes) => { const e = document.createElementNS(svg.namespaceURI, tag); for (const [k, a] of Object.entries(attributes)) e.setAttribute(k, a); svg.append(e); };
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("preserveAspectRatio", "none"); svg.setAttribute("role", "img"); svg.setAttribute("aria-label", `${name} von ${euro(v[0])} am ${day(days[0][0])} bis ${euro(v.at(-1))} am ${day(days.at(-1)[0])}`);
    const points = v.map((_, i) => `${x(i)},${y(i)}`).join(" "); add("polygon", { points: `0,${H} ${points} ${W},${H}` }); add("polyline", { points });
    return element("figure", {}, svg, element("figcaption", {}, element("span", { textContent: `${day(days[0][0])}: ${euro(v[0])}` }), element("span", { textContent: `${day(days.at(-1)[0])}: ${euro(v.at(-1))}` })));
  }

  // MARK: Sicherung auf GitHub

  /** Meldung für Start und Scanner, wenn neue Karten nicht gesichert werden, sonst null: [Überschrift, Erklärung] */
  backupTrouble(now = Date.now()) {
    const c = this.cloud; if (!c.connected) return null;
    if (c.state === "streit") return ["Sicherung wartet auf dich", "Es gibt zwei Stände. Tippe, um zu wählen."]; if (c.state === "fehler") return ["Sicherung steht still", "Neue Karten sind nur auf diesem Handy. Tippe für die Lösung."];
    return c.at && ["offline", "wartet"].includes(c.state) && now - c.at > 24 * 3600e3 ? ["Seit über einem Tag nicht gesichert", "Sobald du Internet hast, holt Foliant es nach."] : null;
  }
  cloudText() {
    const c = this.cloud, when = c.at ? new Date(c.at).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : null, last = when ? ` Zuletzt gesichert: ${when}.` : "";
    return { aus: this.collection.count ? `Nicht verbunden. ${this.collection.count === 1 ? "1 Karte ist" : `${this.collection.count.toLocaleString("de-DE")} Karten sind`} nur auf diesem Gerät gespeichert.` : "Noch nicht verbunden.", bereit: `Verbunden.${last}`, wartet: `Neue Änderungen werden gleich gesichert.${last}`, laeuft: "Wird gesichert …", gut: this.collection.count ? `Alles gesichert: ${this.collection.count === 1 ? "1 Karte" : `${this.collection.count.toLocaleString("de-DE")} Karten`}, ${when}.` : "Verbunden, aber die Sammlung auf diesem Gerät ist leer. Es gibt noch nichts zu sichern.", offline: `${c.error}${last}`, fehler: `${c.error}${last}`, streit: "Auf GitHub liegt ein anderer Stand. Bitte entscheide, welcher gilt." }[c.state];
  }
  renderCloud() {
    const bad = ["fehler", "streit"].includes(this.cloud.state) || !this.cloud.connected && this.collection.count > 0, text = this.cloudText();
    $("cloudButton").replaceChildren(element("strong", { textContent: "Automatisch sichern" }), element("small", { textContent: text })); $("cloudButton").classList.toggle("bad", bad);
    const c = this.cloud; $("cloudChip").textContent = !c.connected ? "Nicht gesichert" : { gut: "✓ Gesichert", bereit: "Verbunden", wartet: "Wird gleich gesichert", laeuft: "Sichert …", offline: "Offline", fehler: "Sicherung prüfen", streit: "Bitte entscheiden" }[c.state]; $("cloudChip").classList.toggle("bad", bad || c.state === "offline"); $("cloudChip").hidden = !c.connected && !this.collection.count;
    if (!$("cloud").open) return;
    const status = $("cloudStatus"); if (!status || this.cloudShown !== `${this.cloud.connected}${Boolean(this.cloud.conflict)}${this.cloud.broken}`) return this.drawCloud();
    status.textContent = text; status.classList.toggle("warning", bad);
  }
  showCloud() { this.renewing = false; $("cloud").showModal(); this.drawCloud(); $("cloud").scrollTop = 0; }
  drawCloud() {
    const c = this.cloud, bad = ["fehler", "streit"].includes(c.state); this.cloudShown = `${c.connected}${Boolean(c.conflict)}${c.broken}`;
    const parts = [element("h2", { textContent: "Automatisch sichern" }), element("p", { id: "cloudStatus", className: bad ? "warning" : "", role: "status", textContent: this.cloudText() })];
    if (c.conflict) parts.push(element("p", { textContent: `Auf diesem Gerät: ${this.collection.count} Karten. Auf GitHub: ${c.conflict.count} Karten. Der andere Stand bleibt im Verlauf und geht nicht verloren.` }),
      element("p", { className: "hint", textContent: "„Beide zusammenlegen“ behält die Karten von beiden. Das ist richtig, wenn du auf zwei Geräten gescannt hast oder hier schon neue Karten dazugekommen sind." }),
      ...[["beide", "Beide zusammenlegen"], ["geraet", "Stand dieses Geräts behalten"], ["github", "Stand von GitHub übernehmen"]].map(([keep, textContent]) => element("button", { type: "button", textContent, className: keep === "beide" ? "main" : "", onclick: () => c.decide(keep) })));
    else if (c.connected && !this.renewing) {
      const list = element("div"), load = element("button", { type: "button", textContent: "Verlauf anzeigen", onclick: async () => {
        load.disabled = true; list.replaceChildren(element("p", { className: "sub", textContent: "Wird geladen …" }));
        try { const all = await c.history(); list.replaceChildren(all.length ? element("ol", {}, ...all.map((v, i) => this.cloudVersion(v, i === 0 && this.readable))) : element("p", { textContent: "Noch keine Stände." })); } catch (e) { list.replaceChildren(element("p", { className: "warning", textContent: e.message })); }
        load.disabled = false;
      } });
      if (c.broken && this.collection.count) parts.push(element("button", { type: "button", textContent: "Mit den Karten dieses Geräts ersetzen", onclick: () => c.repair() }));
      parts.push(element("button", { type: "button", className: "main", textContent: "Jetzt sichern", onclick: () => c.sync() }), load, list,
        element("p", { className: "hint", textContent: `Speicherort: ${c.saved.repo}. Die App sichert nach jeder Änderung von selbst.` }),
        element("button", { type: "button", textContent: "Neuen Schlüssel eintragen", onclick: () => { this.renewing = true; this.drawCloud(); } }),
        element("button", { type: "button", className: "danger", textContent: "Verbindung trennen", onclick: () => { if (confirm("Verbindung trennen? Der Schlüssel wird von diesem Gerät gelöscht. Deine Karten bleiben hier und auf GitHub erhalten.")) c.disconnect(); } }));
    } else {
      const owner = location.hostname.endsWith(".github.io") ? location.hostname.split(".")[0] : "", repo = element("input", { type: "text", name: "speicherort", value: c.saved.repo ?? (owner ? `${owner}/karten-sammlung` : ""), autocomplete: "off", autocapitalize: "off", spellcheck: false, required: true });
      const secret = element("input", { type: "password", name: "schluessel", autocomplete: "off", required: true, placeholder: "github_pat_…" }), button = element("button", { className: "main", textContent: "Verbinden" }), note = element("p", { className: "warning", role: "alert" });
      const link = element("a", { href: `https://github.com/settings/personal-access-tokens/new?name=Karten-Scanner&expires_in=365&contents=write${owner ? `&target_name=${owner}` : ""}`, target: "_blank", rel: "noopener noreferrer", textContent: "Schlüssel auf GitHub erstellen" });
      const form = element("form", { onsubmit: async event => {
        event.preventDefault(); button.disabled = true; button.textContent = "Wird geprüft …"; note.textContent = "";
        try { await c.connect(repo.value, secret.value); this.renewing = false; secret.value = ""; this.drawCloud(); } catch (e) { note.textContent = e.message; }
        button.disabled = false; button.textContent = "Verbinden";
      } }, element("label", {}, "Speicherort", repo), element("label", {}, "Schlüssel", secret), button, note);
      parts.push(element("p", { textContent: "Foliant sichert deine Sammlung nach jeder Änderung auf GitHub, in einem Speicherort, den nur du siehst. Ältere Stände kannst du zurückholen." }),
        element("ol", { className: "steps" }, element("li", {}, link), element("li", { textContent: "Bei „Repository access“ wähle „Only select repositories“ und dort nur „karten-sammlung“." }), element("li", { textContent: "Bei „Permissions“ muss „Contents“ auf „Read and write“ stehen." }), element("li", { textContent: "Tippe unten auf „Generate token“, kopiere den Schlüssel und füge ihn hier ein." })), form,
        element("p", { className: "hint", textContent: "Der Schlüssel ist ein Passwort nur für diesen einen Speicherort und bleibt auf diesem Gerät. Gib ihn niemandem und schicke ihn nicht in einem Chat." }));
    }
    $("cloudBody").replaceChildren(...parts);
  }
  cloudVersion(v, newest) {
    const button = element("button", { type: "button", textContent: "Diesen Stand zurückholen", onclick: async () => {
      button.disabled = true;
      try {
        const entries = await this.cloud.version(v.sha), n = entries.reduce((s, e) => s + e.count, 0);
        if (confirm(`Deine Sammlung (${this.collection.count} Karten) durch diesen Stand (${n} Karten) ersetzen? Der jetzige Stand bleibt im Verlauf.`)) { await this.cloud.restore(entries); this.drawCloud(); }
      } catch (e) { alert(e instanceof SyntaxError ? "Dieser Stand ist nicht lesbar." : e.message); }
      button.disabled = false;
    } });
    return element("li", {}, element("details", {}, element("summary", {}, element("strong", { textContent: v.title }), element("small", { textContent: new Date(v.at).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" }) + (newest ? " · neuester Stand" : "") })), v.details ? element("pre", { textContent: v.details }) : null, newest ? null : button));
  }

  // MARK: Sicherung als Datei

  async export() {
    const file = new File([JSON.stringify({ ...this.collection.export(), prices: this.cards.prices(this.collection.entries.map(e => e.card)) })], `sammlung-${new Date().toISOString().slice(0, 10)}.json`, { type: "application/json" });
    try {
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return; }
      const url = URL.createObjectURL(file); element("a", { href: url, download: file.name }).click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (error) { if (error.name !== "AbortError") alert(`Sichern nicht möglich: ${error.message}`); }
  }
  async import() {
    const file = $("importFile").files[0]; $("importFile").value = "";
    if (!file) return;
    try {
      const data = JSON.parse(await file.text()), next = new Collection(Collection.parse(data));
      if (this.collection.count && !confirm(`Deine jetzige Sammlung (${this.collection.count} Karten) durch die Sicherung (${next.count} Karten) ersetzen?`)) return;
      const before = this.collection, could = this.readable; this.collection = next; this.readable = true;
      if (!this.store()) { this.collection = before; this.readable = could; throw new Error("Die Sicherung passt nicht in den Speicher dieses Geräts. Deine jetzige Sammlung bleibt unverändert."); }
      await this.cards.addPrices(data.prices).catch(() => {}); this.save(); this.worthShown = null; this.show();
    } catch (error) { alert(error instanceof SyntaxError ? "Die Datei ist beschädigt oder keine Sicherung dieser App." : error.message); }
  }
}
