// Sichert die Sammlung in einen privaten Speicherort auf GitHub. Jede Übertragung ist dort ein eigener Stand, ältere bleiben abrufbar.
// Zuerst wird immer auf dem Gerät gespeichert. Ein fremder Stand wird nie überschrieben, ohne dass der Nutzer entscheidet.
import { Collection } from "./collection.js";

const FILE = "sammlung.json", BROKEN = "Die Datei auf GitHub ist beschädigt. Deine früheren Stände findest du unter „Verlauf anzeigen“.", KEYS = ["id", "card", "language", "guess", "finish", "variant", "sure", "proof", "condition", "count", "added", "scans", "check", "damage", "photo"];

/** Immer gleich aufgebaut, eine Karte je Zeile: So zeigt GitHub genau die geänderten Karten. */
export function write(entries) {
  const line = e => JSON.stringify(Object.fromEntries(KEYS.filter(k => e[k] != null && e[k] !== "").map(k => [k, k === "check" ? { best: e.check.best, worst: e.check.worst, at: e.check.at } : k === "damage" ? { places: e.damage.places, total: e.damage.total, at: e.damage.at, key: e.damage.key } : e[k]])));
  return `{"app":"karten-scanner","format":1,"entries":[\n${[...entries].sort((a, b) => a.id < b.id ? -1 : 1).map(line).join(",\n")}\n]}\n`;
}
export const read = text => Collection.parse(JSON.parse(text)).slice();

/** Prüfsumme, die GitHub für denselben Inhalt vergibt. */
export async function checksum(text) {
  const body = new TextEncoder().encode(text), head = new TextEncoder().encode(`blob ${body.length}\0`), all = new Uint8Array(head.length + body.length);
  all.set(head); all.set(body, head.length);
  return [...new Uint8Array(await crypto.subtle.digest("SHA-1", all))].map(b => b.toString(16).padStart(2, "0")).join("");
}
function base64(text) { const b = new TextEncoder().encode(text); let s = ""; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); }

/** Karte → [Anzahl, lesbarer Stand], zum Beschreiben der Änderungen */
export function overview(entries) {
  const cards = {};
  for (const e of [...entries].sort((a, b) => a.id < b.id ? -1 : 1)) { const c = cards[e.card] ??= [0, []]; c[0] += e.count; c[1].push(`${e.count}× ${[e.language && e.language + (e.guess ? " angenommen" : ""), e.variant || e.finish || "Ausführung offen", e.condition || "Zustand offen"].filter(Boolean).join(", ")}`); }
  for (const c of Object.values(cards)) c[1] = c[1].join(" + ");
  return cards;
}
/** Überschrift und Einzelheiten eines Stands, z. B. „+2 Karten: Glurak, Turtok“ */
export function describe(before, after, name) {
  const plus = [], minus = [], other = [], lines = []; let more = 0, less = 0;
  for (const id of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const [a, old] = before[id] ?? [0, "nicht vorhanden"], [b, now] = after[id] ?? [0, "entfernt"];
    if (a === b && old === now) continue;
    if (b > a) { plus.push(name(id)); more += b - a; } else if (b < a) { minus.push(name(id)); less += a - b; } else other.push(name(id));
    lines.push(`- ${name(id)} (${id}): ${old} → ${now}`);
  }
  const list = l => l.slice(0, 3).join(", ") + (l.length > 3 ? ` und ${l.length - 3} weitere` : ""), cards = n => n === 1 ? "Karte" : "Karten";
  const title = [more && `+${more} ${cards(more)}: ${list(plus)}`, less && `−${less} ${cards(less)}: ${list(minus)}`, other.length && `Geändert: ${list(other)}`].filter(Boolean).join(" · ") || "Sammlung gesichert";
  return lines.length ? `${title}\n\n${lines.slice(0, 300).join("\n")}` : title;
}

/** Legt zwei Stände zusammen. Mit dem letzten gemeinsamen Stand zählen auf beiden Seiten nur die Änderungen seitdem, ohne ihn bleibt jede Karte von beiden. */
/** Was hier geändert wurde, gilt. Alles andere kommt von drüben, auch am selben Eintrag. */
function blend(here, there, old) {
  const e = { ...there };
  // Wurde drüben eine andere Karte daraus, gehören Ausführung, Glanz und Sprache zu dieser Karte. Hiesige Änderungen daran galten der alten.
  if (there.card !== old.card && here.card === old.card) here = { ...here, variant: old.variant, finish: old.finish, language: old.language, guess: old.guess };
  else if (here.card !== old.card) for (const k of ["variant", "finish", "language", "guess"]) if (here[k] === undefined) delete e[k]; else e[k] = here[k];
  for (const k of new Set([...Object.keys(here), ...Object.keys(old)])) if (JSON.stringify(here[k]) !== JSON.stringify(old[k])) { if (here[k] === undefined) delete e[k]; else e[k] = here[k]; }
  return e;
}
export function merge(mine, other, base = null) {
  const before = new Map(base?.map(e => [e.id, e])), here = new Map(mine.map(e => [e.id, e])), all = new Map(other.map(e => [e.id, { ...e }]));
  const looks = e => write([{ ...e, count: 1, added: 0, scans: null }]);
  const only = (e, old) => (e.scans ?? []).filter(s => !old?.scans?.includes(s)); // Scans, die seit dem gemeinsamen Stand dazukamen
  const both = (e, there, old, count) => { // was eine Seite gelöscht hat, bleibt gelöscht
    const all = [...new Set([...e.scans ?? [], ...there.scans ?? []])].filter(s => !old?.scans?.includes(s) || e.scans?.includes(s) && there.scans?.includes(s));
    return all.sort((a, b) => parseInt(a, 36) - parseInt(b, 36)).slice(0, Math.max(0, count));
  };
  for (const e of mine) {
    const old = before.get(e.id), there = all.get(e.id);
    if (!there) { if (!old || e.count > old.count || looks(e) !== looks(old)) all.set(e.id, { ...e, count: old && looks(e) === looks(old) ? e.count - old.count : e.count, scans: only(e, old && looks(e) === looks(old) ? old : null) }); continue; } // drüben gelöscht: Es bleibt nur, was hier dazukam
    const count = old ? there.count + e.count - old.count : Math.max(there.count, e.count);
    if (count < 1) all.delete(e.id); else all.set(e.id, { ...(old ? blend(e, there, old) : e), added: Math.max(e.added, there.added), count, scans: both(e, there, old, count) });
  }
  for (const [id, old] of before) if (!here.has(id) && all.has(id)) { const e = all.get(id); e.count -= old.count; e.scans = only(e, old); if (e.count < 1) all.delete(id); } // hier gelöscht
  for (const e of all.values()) if (!e.scans?.length) delete e.scans;
  const result = new Collection([...all.values()]);
  for (const id of all.keys()) result.change(id, {}); // gleiche Karten zu einem Eintrag
  return result.entries;
}

class CloudError extends Error { constructor(message, kind = "fehler") { super(message); this.kind = kind; } }

export class Cloud {
  state = "aus"; error = null; conflict = null; /** Prüfsumme einer beschädigten Datei auf GitHub */ broken = null; #running = null; #timer = null; #first = 0;
  /** @param store { get(), set(v) } merkt sich Zugang und letzten Stand @param entries liefert die Karten @param replace(entries) übernimmt einen anderen Stand auf dem Gerät, false = nicht möglich
   *  @param lost true, wenn der Speicher des Geräts verloren ging. Eine vom Nutzer geleerte Sammlung ist nicht verloren
   *  @param name card-ID → Name @param changed meldet einen neuen Zustand der Oberfläche */
  constructor({ store, entries, replace, name, lost = () => false, changed = () => {}, request = (...a) => fetch(...a), wait = 15000 }) {
    Object.assign(this, { store, entries, replace, name, lost, changed, request, wait }); this.saved = store.get() ?? {};
    if (this.connected) this.state = "bereit";
  }
  get connected() { return Boolean(this.saved.key); }
  get at() { return this.saved.at ?? null; }
  #remember(values) { Object.assign(this.saved, values); this.store.set(this.saved); }
  #set(state, error = null) { this.state = state; this.error = error; this.changed(); }

  async #ask(path, { key = this.saved.key, repo = this.saved.repo, raw = false, ...options } = {}) {
    let response;
    try {
      response = await this.request(`https://api.github.com/repos/${repo}${path}`, { ...options, cache: "no-store", signal: AbortSignal.timeout(30000), headers: { Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json", Authorization: `Bearer ${key}`, ...(options.body ? { "Content-Type": "application/json" } : {}) } });
    } catch { throw new CloudError("Keine Verbindung. Die Änderungen sind auf dem Gerät gespeichert und werden später übertragen.", "offline"); }
    if (response.ok) return response.status === 204 ? null : raw ? response.text() : response.json();
    const limited = response.status === 429 || response.status === 403 && (response.headers.get("x-ratelimit-remaining") === "0" || response.headers.get("retry-after") || /rate limit|abuse/i.test(await response.text?.().catch(() => "") ?? "")); // zu viele Abrufe oder zu viele Schreibvorgänge kurz hintereinander
    if (limited || response.status >= 500) throw new CloudError("GitHub antwortet gerade nicht. Es wird später erneut versucht.", "offline");
    if (response.status === 401) throw new CloudError("Der Schlüssel ist ungültig oder abgelaufen. Bitte trage einen neuen ein.", "schluessel");
    if (response.status === 403) throw new CloudError("Der Schlüssel darf hier nicht schreiben. Stelle bei „Contents“ auf „Read and write“.", "schluessel");
    if (response.status === 404) throw new CloudError("Speicherort nicht gefunden. Stimmt der Name, und gilt der Schlüssel dafür?", "fehlt");
    if (response.status === 409 || response.status === 422) throw new CloudError("Der Stand auf GitHub hat sich gerade geändert.", "veraltet");
    throw new CloudError(`GitHub meldet Fehler ${response.status}.`);
  }
  /** Prüfsumme der gesicherten Sammlung oder null, wenn es noch keine gibt */
  async #remote() {
    try { return (await this.#ask("/contents")).find(f => f.name === FILE)?.sha ?? null; }
    catch (e) { if (e.kind === "fehlt" && !this.saved.base) return null; throw e; } // ein ganz leerer Speicherort antwortet genauso
  }
  async #put(text, sha, message) {
    const mine = await checksum(text); this.#remember({ trying: mine }); // geht nur die Antwort verloren, erkennt der nächste Versuch den eigenen Stand wieder
    await this.#ask(`/contents/${FILE}`, { method: "PUT", body: JSON.stringify({ message, content: base64(text), ...(sha ? { sha } : {}) }) });
    return mine;
  }
  #done(sha, entries) { this.#remember({ base: sha, trying: null, known: overview(entries), at: Date.now() }); this.conflict = null; }

  async connect(repo, key) {
    repo = repo.trim(); key = key.trim();
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error("Der Speicherort hat die Form name/karten-sammlung.");
    if (!key.startsWith("github_pat_")) throw new Error("Das ist kein passender Schlüssel. Er beginnt mit „github_pat_“ und gilt nur für einen Speicherort.");
    const info = await this.#ask("", { repo, key });
    if (!info.private) throw new Error("Dieser Speicherort ist öffentlich. Jeder könnte deine Sammlung sehen. Stelle ihn auf GitHub zuerst auf „Private“.");
    if (repo !== this.saved.repo) this.saved = {};
    this.#remember({ repo, key }); this.conflict = null;
    await this.sync();
  }
  disconnect() { clearTimeout(this.#timer); this.#timer = null; this.saved = {}; this.store.set(null); this.conflict = null; this.#set("aus"); }

  /** Nach jeder Änderung. Beim Massenscan wird gesammelt, spätestens nach zwei Minuten übertragen. */
  touch() {
    if (!this.connected || this.conflict) return;
    this.#first ||= Date.now(); clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.sync(), Math.max(0, Math.min(this.wait, this.#first + 120000 - Date.now())));
    if (this.state !== "wartet" && this.state !== "laeuft") this.#set("wartet");
  }
  /** Der letzte gemeinsame Stand oder null */
  async #base() {
    if (!this.saved.base) return null;
    try { return read(await this.#ask(`/git/blobs/${this.saved.base}`, { raw: true })); } catch (e) { if (e.kind === "offline") throw e; return null; }
  }
  /** Gleicht Gerät und GitHub ab. @returns true, wenn danach beide gleich sind */
  sync() {
    if (!this.connected) return Promise.resolve(false);
    clearTimeout(this.#timer); this.#timer = null; this.#first = 0;
    return this.#running ??= this.#work().finally(() => { this.#running = null; });
  }
  async #work() {
    const saved = this.saved;
    this.#set("laeuft"); this.broken = null;
    try {
      // Nur die Sammlung ist weg, die Verbindung noch da: wie ein neues Gerät behandeln, sonst würde die leere Sammlung die volle Sicherung ersetzen.
      if (saved.base && this.lost()) this.#remember({ base: null, trying: null, known: {}, prices: null });
      for (let round = 0; round < 4; round++) {
        const entries = this.entries(); if (!entries) throw new CloudError("Die Sammlung auf diesem Gerät ist beschädigt, es wird nichts übertragen. Hole unter „Verlauf anzeigen“ den neuesten Stand zurück.");
        const text = write(entries), mine = await checksum(text), remote = await this.#remote(), shape = overview(entries);
        if (saved !== this.saved) return false; // inzwischen getrennt
        if (remote === mine) this.#done(mine, entries);
        else if (!remote || remote === saved.base || remote === saved.trying) {
          try { await this.#put(text, remote, describe(saved.known ?? {}, shape, this.name)); } catch (e) { if (e.kind === "veraltet") continue; throw e; }
          if (saved !== this.saved) return false;
          this.#remember({ base: mine, trying: null, known: shape, at: Date.now() }); this.conflict = null;
        } else {
          let other, base; const there = await this.#ask(`/contents/${FILE}`, { raw: true });
          try { other = read(there); } catch { this.broken = remote; throw new CloudError(BROKEN); }
          const untouched = write(this.entries()) === text;
          if (saved !== this.saved) return false;
          if (!untouched) continue;
          if (!saved.base && !other.length) { this.#remember({ base: remote, known: {} }); continue; } // erste Verbindung, auf GitHub liegt noch keine Karte
          if (mine === saved.base || !saved.base && !entries.length) { // hier wurde nichts geändert: neueren Stand übernehmen
            if (this.replace(other) === false) throw new CloudError("Der Stand von GitHub passt nicht mehr in den Speicher dieses Geräts.");
            this.#done(remote, other);
          } else if (entries.length && other.length && (base = await this.#base())) { // beide geändert, der gemeinsame Stand ist bekannt: von selbst zusammenlegen
            if (saved !== this.saved) return false;
            if (write(this.entries()) !== text) continue;
            if (this.replace(merge(entries, other, base)) === false) throw new CloudError("Der Stand von GitHub passt nicht mehr in den Speicher dieses Geräts.");
            this.#remember({ base: remote, known: overview(other) }); continue;
          } else { this.conflict = { sha: remote, entries: other, count: other.reduce((s, e) => s + e.count, 0) }; this.#set("streit"); return false; }
        }
        if (write(this.entries()) === write(entries) || this.saved.base === await checksum(write(this.entries()))) { this.#set("gut"); return true; }
      }
      this.#set("bereit"); this.touch(); return false;
    } catch (e) {
      if (saved !== this.saved) return false;
      this.#set(e.kind === "offline" ? "offline" : "fehler", e.message);
      if (e.kind === "offline") this.#timer = setTimeout(() => this.sync(), 60000);
      return false;
    }
  }
  /** Legt eine weitere Datei neben der Sammlung ab. Wartet, bis die Sammlung gesichert ist, die hat Vorrang.
   *  @param sha Prüfsumme der Datei, die ersetzt wird @returns neue Prüfsumme */
  async put(path, blob, message, sha = null) {
    const bytes = new Uint8Array(await blob.arrayBuffer()); let s = ""; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
    const body = { message, content: btoa(s) };
    for (let round = 0; ; round++) {
      while (this.#running) await this.#running;
      try { return (await this.#ask(`/contents/${path}`, { method: "PUT", body: JSON.stringify({ ...body, ...(sha ? { sha } : {}) }) })).content.sha; } catch (e) {
        if (e.kind !== "veraltet" || round > 2) throw e;
        const folder = path.slice(0, path.lastIndexOf("/")); // ging beim letzten Mal nur die Antwort verloren, liegt die Datei schon dort
        try { sha = (await this.#ask(`/contents/${folder}`)).find(f => f.path === path)?.sha ?? null; } catch (e) { if (e.kind !== "fehlt") throw e; sha = null; }
      }
    }
  }
  /** Ein Kartenfoto hochladen. Sichtbar wird es erst mit photos(). @returns Prüfsumme */
  async blob(blob) {
    while (this.#running) await this.#running;
    const bytes = new Uint8Array(await blob.arrayBuffer()); let s = ""; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return (await this.#ask("/git/blobs", { method: "POST", body: JSON.stringify({ encoding: "base64", content: btoa(s) }) })).sha;
  }
  /** Trägt Fotos auf dem eigenen Zweig „fotos“ ein und nimmt andere heraus. So bleibt der Zweig mit der Sammlung klein. @param add [{ name, sha }] @param remove Namen */
  async photos(add, remove) {
    const post = (path, value, method = "POST") => this.#ask(path, { method, body: JSON.stringify(value) });
    for (let round = 0; ; round++) {
      while (this.#running) await this.#running;
      let head = null; try { head = (await this.#ask("/git/ref/heads/fotos")).object.sha; } catch (e) { if (e.kind !== "fehlt") throw e; }
      if (!head && !add.length) return;
      const entry = (name, sha) => ({ path: `fotos/${name}`, mode: "100644", type: "blob", sha });
      const base = head ? (await this.#ask(`/git/commits/${head}`)).tree.sha : null, tree = await post("/git/trees", { ...(base ? { base_tree: base } : {}), tree: [...add.map(a => entry(a.name, a.sha)), ...remove.map(n => entry(n, null))] });
      const { sha } = await post("/git/commits", { message: [add.length && `+${add.length} Fotos`, remove.length && `−${remove.length} Fotos`].filter(Boolean).join(", "), tree: tree.sha, parents: head ? [head] : [] });
      try { await (head ? post("/git/refs/heads/fotos", { sha }, "PATCH") : post("/git/refs", { ref: "refs/heads/fotos", sha })); return; } catch (e) { if (e.kind !== "veraltet" || round > 2) throw e; } // ein anderes Gerät war schneller
    }
  }
  async photoNames() {
    try { const t = await this.#ask("/git/trees/fotos?recursive=1"); return t.tree.filter(f => f.type === "blob" && f.path.startsWith("fotos/")).map(f => f.path.slice(6)); } catch (e) { if (e.kind === "fehlt") return []; throw e; }
  }
  /** @returns das Foto als Blob oder null, wenn es keins gibt */
  async photo(name) {
    try { const f = await this.#ask(`/contents/fotos/${name}?ref=fotos`), text = atob(f.content.replace(/\s/g, "")); return new Blob([Uint8Array.from(text, c => c.charCodeAt(0))], { type: "image/jpeg" }); } catch (e) { if (e.kind === "fehlt") return null; throw e; }
  }
  /** Live-Ansicht auf dem eigenen Zweig „live“. Der erste Stand legt ihn neu an, ohne Vorgänger; danach wird nur die Datei ersetzt, das ist ein einziger Schreibvorgang. */
  live = {
    put: async text => {
      const body = (method, value) => ({ method, body: JSON.stringify(value) });
      if (this.#liveFile) try { this.#liveFile = (await this.#ask("/contents/live.json", body("PUT", { message: "Live-Ansicht", branch: "live", content: base64(text), sha: this.#liveFile }))).content.sha; return; } catch (e) { if (!["veraltet", "fehlt"].includes(e.kind)) throw e; this.#liveFile = null; }
      const tree = await this.#ask("/git/trees", body("POST", { tree: [{ path: "live.json", mode: "100644", type: "blob", content: text }] })), { sha } = await this.#ask("/git/commits", body("POST", { message: "Live-Ansicht", tree: tree.sha, parents: [] }));
      try { await this.#ask("/git/refs/heads/live", body("PATCH", { sha, force: true })); } catch (e) { if (!["veraltet", "fehlt"].includes(e.kind)) throw e; await this.#ask("/git/refs", body("POST", { ref: "refs/heads/live", sha })); } // beim ersten Mal gibt es den Zweig noch nicht
      this.#liveFile = tree.tree.find(f => f.path === "live.json").sha;
    },
    answer: async () => JSON.parse(await this.#ask("/contents/antwort.json?ref=live", { raw: true })),
    remove: async () => { this.#liveFile = null; try { await this.#ask("/git/refs/heads/live", { method: "DELETE" }); } catch (e) { if (!["veraltet", "fehlt"].includes(e.kind)) throw e; } },
  };
  #liveFile = null;
  /** Dateien eines Ordners als [{ name, sha }] */
  async list(folder) { try { return (await this.#ask(`/contents/${folder}`)).map(({ name, sha }) => ({ name, sha })); } catch (e) { if (e.kind === "fehlt") return []; throw e; } }
  /** Preise der Sonderauflagen. Eine tägliche Aufgabe im Speicher legt sie in einem eigenen Zweig ab. */
  async prices() { return JSON.parse(await this.#ask("/contents/preise.json?ref=preise", { raw: true })); }
  text(path) { return this.#ask(`/contents/${path}`, { raw: true }); }
  /** Merkt sich etwas zur Verbindung, zum Beispiel, was schon übertragen ist */
  note(values) { if (this.connected) this.#remember(values); }

  /** Zwei verschiedene Stände: Der andere bleibt in jedem Fall im Verlauf erhalten. @param keep "beide", "geraet" oder "github" */
  async decide(keep) {
    const c = this.conflict; if (!c) return false;
    if (keep === "beide") {
      const { saved } = this; let base = null; this.#set("laeuft");
      if (saved.base) try { base = read(await this.#ask(`/git/blobs/${saved.base}`, { raw: true })); } catch (e) { if (e.kind === "offline") { this.#set("streit"); return false; } } // ohne gemeinsamen Stand bleibt jede Karte von beiden
      if (saved !== this.saved || this.conflict !== c) return false;
      if (this.replace(merge(this.entries(), c.entries, base)) === false) { this.#set("streit"); return false; }
    }
    this.#remember({ base: c.sha, known: overview(c.entries) }); this.conflict = null;
    if (keep !== "github") return this.sync();
    if (!await this.sync()) return false; // erst den Stand dieses Geräts ablegen, dann tauschen
    if (this.replace(c.entries) === false) { this.#set("fehler", "Der Stand von GitHub passt nicht in den Speicher dieses Geräts."); return false; }
    return this.sync();
  }
  /** Die letzten Stände: [{ sha, at, title, details }] */
  async history() {
    const list = await this.#ask(`/commits?path=${FILE}&per_page=50`).catch(e => { if (e.kind === "veraltet") return []; throw e; }); // so antwortet ein leerer Speicherort
    return list.map(({ sha, commit }) => { const [title, ...rest] = commit.message.split("\n"); return { sha, at: commit.committer.date, title, details: rest.join("\n").trim() }; });
  }
  async version(sha) { return read(await this.#ask(`/contents/${FILE}?ref=${encodeURIComponent(sha)}`, { raw: true })); }
  /** Holt einen älteren Stand zurück. Der jetzige wird vorher gesichert. */
  async restore(entries) {
    const now = this.entries();
    if (!now || this.broken && !now.length) this.#remember({ base: await this.#remote(), trying: null, known: {} }); // hier oder auf GitHub gibt es nichts Lesbares, das vorher zu sichern wäre
    else {
      if (this.broken) this.#remember({ base: this.broken, known: {} }); // die beschädigte Datei bleibt im Verlauf
      if (!await this.sync()) throw new Error(this.error ?? "Zuerst muss der jetzige Stand gesichert sein.");
    }
    if (this.replace(entries) === false) throw new Error("Dieser Stand passt nicht in den Speicher des Geräts.");
    return this.sync();
  }
  /** Ersetzt eine beschädigte Datei auf GitHub durch den Stand dieses Geräts. */
  repair() { if (this.broken) this.#remember({ base: this.broken, known: {} }); return this.sync(); }
}
