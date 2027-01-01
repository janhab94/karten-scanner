// Fehlerberichte: legt Protokoll und Bilder im privaten Speicherort auf GitHub ab, damit Probleme ohne Teilen ausgewertet werden können.
// Läuft nebenher und stört das Scannen nie. Jeder Start der Seite bekommt einen eigenen Ordner.

const LIMIT = 80; // so viele Bilder warten höchstens, wenn das Netz fehlt
export class Reports {
  state = "bereit"; error = null; at = null; #timer = null; #first = 0; #running = null; #files = new Map(); #known = new Map(); #last = null; #folder = null; #fresh = false;
  /** @param put(path, blob, message, sha) legt eine Datei ab und liefert ihre Prüfsumme @param text liefert das Protokoll @param ready darf gesendet werden? @param sent das Protokoll ist angekommen @param changed neuer Zustand für die Anzeige */
  constructor({ put, text, ready, sent = () => {}, changed = () => {}, wait = 30000, now = () => new Date() }) { Object.assign(this, { put, text, ready, sent, changed, wait, now }); }
  get waiting() { return this.#files.size; }
  #set(state, error = null) { this.state = state; this.error = error; this.changed(); }

  /** Neuer Ordner, zum Beispiel für einen neuen Test. Noch wartende Bilder gehören zum alten. */
  begin() { this.#folder = null; this.#last = null; }
  get #place() { return this.#folder ??= `diagnose/${this.now().toISOString().slice(0, 19).replace("T", "_").replaceAll(":", "-")}`; }

  /** Merkt ein Bild zum Senden vor. Gleicher Name ersetzt das ältere. @param done wird nach dem Senden aufgerufen */
  add(name, blob, done = null) {
    if (!this.ready()) return false;
    const path = `${this.#place}/${name}`; this.#files.delete(path); this.#files.set(path, { blob, done });
    if (this.#files.size > LIMIT) this.#files.delete(this.#files.keys().next().value);
    this.touch(); return true;
  }
  /** Es gibt Neues. Gesendet wird in einer Pause, spätestens nach zwei Minuten. */
  touch() {
    if (!this.ready()) return;
    this.#fresh = true; this.#first ||= Date.now(); clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.send(), Math.max(0, Math.min(this.wait, this.#first + 120000 - Date.now())));
  }
  /** Ohne Neues passiert nichts, außer mit `force`. @returns true, wenn alles angekommen ist */
  send(force = false) {
    if (!force && !this.#fresh) return Promise.resolve(false);
    clearTimeout(this.#timer); this.#timer = null; this.#first = 0; return this.ready() ? this.#running ??= this.#work().finally(() => { this.#running = null; }) : Promise.resolve(false);
  }
  async #work() {
    this.#set("sendet"); this.#fresh = false;
    try {
      const text = this.text(), path = `${this.#place}/protokoll.txt`;
      if (text !== this.#last) { await this.#store(path, new Blob([text], { type: "text/plain" })); this.#last = text; }
      this.sent();
      for (const [name, file] of [...this.#files]) {
        await this.#store(name, file.blob);
        if (this.#files.get(name) === file) this.#files.delete(name);
        file.done?.(); this.changed();
      }
      this.at = Date.now(); this.#set("gut"); return true;
    } catch (e) {
      this.#fresh = true; this.#set(e.kind === "offline" ? "offline" : "fehler", e.message);
      if (e.kind === "offline" || e.kind === "veraltet") { clearTimeout(this.#timer); this.#timer = setTimeout(() => this.send(), 60000); }
      return false;
    }
  }
  async #store(path, blob) { this.#known.set(path, await this.put(path, blob, `Bericht: ${path.split("/").pop()}`, this.#known.get(path) ?? null)); }
}
