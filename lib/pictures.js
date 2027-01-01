// Kleine Bilder der Scans in der Datenbank des Browsers. In localStorage ist nur für wenige Megabyte Platz, das reichte für einige Hundert Karten
// und jeder Scan schrieb alle Bilder neu. Fällt die Datenbank aus, bleiben die Bilder wie früher in der Liste.

const wait = r => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });

/** Von fertig zugeordneten Scans, deren Bericht auf GitHub liegt (sent), bleibt nur, was die Liste braucht. Ihre gelesenen Texte und Messwerte würden sonst mit der Zeit
 *  den Platz der Sammlung belegen. Offene Scans behalten alles, bis sie geklärt sind. @param items neueste zuerst @param keep so viele bleiben immer ganz @param most so viele höchstens, auch ohne Bericht
 *  @returns Zahl der erleichterten Scans */
export function lighten(items, keep = 50, most = 400) {
  let n = 0;
  for (const [k, i] of items.entries()) if (k >= keep && (i.sent || k >= most) && i.card && i.lines?.length) { n++; i.lines = []; i.candidates = (i.candidates ?? []).slice(0, 5); i.tongues = Object.fromEntries(Object.entries(i.tongues ?? {}).filter(([id]) => i.candidates.includes(id) || id === i.card)); for (const k of ["looks", "symbol", "net", "mark", "more", "lamp"]) delete i[k]; }
  return n;
}

export class Pictures {
  /** Bilder, die sicher in der Datenbank stehen: id → Bild */
  #kept = new Map(); #base;
  /** @param base Speicher mit get(ids), set(id, Bild) und clean(Set der ids, die bleiben); jeweils mit Promise */
  constructor(base = browser()) { this.#base = base; }

  /** Legt neue oder geänderte Bilder ab. */
  async keep(items) {
    for (const i of items) if (i.image && this.#kept.get(i.id) !== i.image) {
      const { id, image } = i; try { await this.#base.set(id, image); this.#kept.set(id, image); } catch { return; /* voll oder gesperrt */ }
    }
  }
  /** Ist dieses Bild abgelegt? Dann braucht es keinen Platz in der Liste. */
  has(item) { return !!item.image && this.#kept.get(item.id) === item.image; }
  /** Die Liste zum Speichern, ohne die abgelegten Bilder */
  slim(items) { return items.map(i => this.has(i) ? { ...i, image: undefined } : i); }
  /** Holt fehlende Bilder zurück. */
  async fill(items) {
    const empty = items.filter(i => i.image === undefined); if (!empty.length) return;
    try { const found = await this.#base.get(empty.map(i => i.id)); empty.forEach((i, k) => { if (found[k] && i.image === undefined) { i.image = found[k]; this.#kept.set(i.id, found[k]); } }); } catch { /* dann ohne Bild */ }
  }
  /** Räumt Bilder gelöschter Scans weg. Nur beim Start, damit sich ein Löschen vorher zurücknehmen lässt. */
  async clean(ids) { try { await this.#base.clean(new Set(ids)); } catch { /* beim nächsten Start */ } }
}

function browser() {
  const base = new Promise((resolve, reject) => { const r = indexedDB.open("scanbilder", 1); r.onupgradeneeded = () => r.result.createObjectStore("bilder"); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
  base.catch(() => {});
  const store = async mode => (await base).transaction("bilder", mode).objectStore("bilder");
  return {
    set: async (id, image) => wait((await store("readwrite")).put(image, id)),
    get: async ids => { const s = await store("readonly"); return Promise.all(ids.map(id => wait(s.get(id)))); },
    clean: async keep => { const s = await store("readwrite"); for (const id of await wait(s.getAllKeys())) if (!keep.has(id)) s.delete(id); },
  };
}
