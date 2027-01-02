// Suchen: jede Karte des Katalogs mit ihrem heutigen Preis, auch wenn man sie nicht besitzt. Ändert nichts an der Sammlung.
import { euro } from "./collection-view.js";
import { setLogo } from "./lib/cards.js";
import { facts, priceOf, rarityOf, variants } from "./lib/collection.js";
import { cardsOf, compare, find, meant, newest, span } from "./lib/find.js";
import { Tilt } from "./lib/tilt.js";

const $ = id => document.getElementById(id);
const element = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children.filter(c => c != null)); return e; };
const RECENT = "gesucht", PAGE = 40, SORTABLE = 500; // mehr Preise am Stück zu laden, dauert zu lange
const byName = new Intl.Collator("de", { numeric: true }), many = n => `${n.toLocaleString("de-DE")} ${n === 1 ? "Karte" : "Karten"}`;
const place = c => `${c.local}${c.set.official ? `/${c.set.official}` : ""}`, arrow = () => { const s = document.createElement("span"); s.innerHTML = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>'; return s.firstChild; };
const press = (box, name, value) => { for (const b of $(box).children) b.setAttribute("aria-pressed", b.dataset[name] === value); };

export class SearchView {
  #waiting = []; #active = 0; #rows = new Map(); #run = 0; #typing = 0; #cards = new Map();
  constructor(collection) {
    Object.assign(this, { collection, matcher: collection.matcher, cards: collection.cards, kind: "new", order: "best", part: "all", set: null, found: null, limit: PAGE, setLimit: 60 });
    this.tilt = new Tilt($("offer")); this.scroll = 0; this.mine = new Map(); this.failed = new Set();
    // Preis und Bild erst holen, wenn die Zeile fast zu sehen ist
    this.watch = new IntersectionObserver(list => { for (const e of list) if (e.isIntersecting) { this.watch.unobserve(e.target); this.#want(e.target); } }, { rootMargin: "300px" });
    $("seek").oninput = () => { clearTimeout(this.#typing); this.#typing = setTimeout(() => this.search(), 120); };
    $("seek").onkeydown = e => { if (e.key === "Enter") { clearTimeout(this.#typing); this.search(); this.remember(); $("seek").blur(); } };
    for (const b of $("setKinds").children) b.onclick = () => { this.kind = b.dataset.kind; this.renderSets(); };
    for (const b of $("hitOrder").children) b.onclick = () => { this.order = b.dataset.order; this.limit = PAGE; this.sort(); };
    for (const b of $("setShow").children) b.onclick = () => { this.part = b.dataset.show; this.setLimit = 60; this.renderSet(); };
    $("hitMore").onclick = () => { this.limit += PAGE; this.renderHits(); }; $("setMore").onclick = () => { this.setLimit += 60; this.renderSet(); };
    $("allSets").onclick = () => { this.kind = "all"; this.renderSets(); };
    $("setSeek").oninput = () => { this.setLimit = 60; this.renderSet(); }; $("setSeek").onkeydown = e => { if (e.key === "Enter") $("setSeek").blur(); };
    $("setBack").onclick = () => this.leaveSet(); $("recentClear").onclick = () => { localStorage.removeItem(RECENT); this.renderRecent(); };
    $("offer").addEventListener("close", () => { this.open = null; });
    for (const e of ["online", "offline"]) addEventListener(e, () => this.visible() && this.show());
  }
  visible() { return !$("searchView").hidden; }
  /** Wie oft man jede Karte hat */
  owned() { const n = new Map(); for (const e of this.collection.collection.entries) n.set(e.card, (n.get(e.card) ?? 0) + e.count); return n; }
  show() {
    $("seekOffline").hidden = navigator.onLine !== false;
    if (this.set) this.renderSet(); else if ($("seek").value.trim()) this.renderHits(); else this.renderStart();
  }
  /** Noch einmal auf „Suchen“ getippt: zurück zum Anfang */
  home() { this.set = null; $("seek").value = ""; $("searchMain").hidden = false; $("setPage").hidden = true; this.search(); scrollTo(0, 0); }

  // MARK: Anfang

  renderStart() { $("seekStart").hidden = false; $("hits").hidden = true; this.renderRecent(); this.renderSets(); }
  recent() { try { const l = JSON.parse(localStorage.getItem(RECENT)); return Array.isArray(l) ? l.filter(t => typeof t === "string").slice(0, 8) : []; } catch { return []; } }
  remember() {
    const text = $("seek").value.trim().slice(0, 60); if (text.length < 2) return;
    try { localStorage.setItem(RECENT, JSON.stringify([text, ...this.recent().filter(t => t.toLowerCase() !== text.toLowerCase())].slice(0, 8))); } catch { /* ohne Speicher eben nicht gemerkt */ }
  }
  renderRecent() {
    const list = this.recent(); $("recent").hidden = !list.length;
    $("recent").lastElementChild.replaceChildren(...list.map(t => element("button", { type: "button", textContent: t, onclick: () => { $("seek").value = t; this.search(); this.remember(); } })));
  }
  cardsIn(set) { let l = this.#cards.get(set); if (!l) this.#cards.set(set, l = cardsOf(this.matcher, set)); return l; }
  /** Karten je Set zu zählen kostet einmal Zeit, danach nichts mehr */
  sizes() { if (!this.size) { this.size = new Map(); for (const c of this.matcher.cards) if (!this.matcher.doubles.has(c)) this.size.set(c.set, (this.size.get(c.set) ?? 0) + 1); } return this.size; }
  renderSets() {
    const size = this.sizes(), have = new Map(), own = this.owned(); for (const id of own.keys()) { const s = this.matcher.byID.get(id)?.set; if (s && size.has(s)) have.set(s, (have.get(s) ?? 0) + 1); }
    if (this.kind === "mine" && !have.size) this.kind = "new";
    $("setKinds").children[1].hidden = !have.size; press("setKinds", "kind", this.kind);
    const sets = this.matcher.sets.filter(s => size.has(s)), west = sets.filter(s => s.region !== "asia"), sort = (a, b) => byName.compare(a.name, b.name);
    const lines = this.kind === "new" ? west.sort(newest).slice(0, 8) : this.kind === "mine" ? [...have.keys()].sort((a, b) => have.get(b) - have.get(a)) : [...west.sort(sort), "Japan und Asien", ...sets.filter(s => s.region === "asia").sort(sort)];
    $("sets").replaceChildren(...lines.map(s => typeof s === "string" ? element("li", { className: "part", textContent: s }) : this.setLine(s, have.get(s))));
    $("allSets").hidden = this.kind !== "new"; $("allSets").textContent = `Alle ${sets.length} Sets`;
  }
  setLine(set, have = 0) {
    const n = this.sizes().get(set) ?? 0;
    return element("li", {}, element("button", { type: "button", onclick: () => { if ($("seek").value.trim()) this.remember(); this.openSet(set); } }, this.emblem(set),
      element("span", {}, element("strong", { textContent: set.name }), element("small", { textContent: [many(n), set.year].filter(Boolean).join(" · ") }), have ? element("small", { className: "have", textContent: `${have.toLocaleString("de-DE")} davon hast du` }) : null), arrow()));
  }
  emblem(set) {
    const box = element("div", { className: "emblem" }), url = setLogo(set.id), text = () => element("b", { textContent: set.abbreviation ?? "" });
    box.append(url ? element("img", { src: url, alt: "", crossOrigin: "anonymous", loading: "lazy", onerror: e => e.target.replaceWith(text()) }) : text()); return box;
  }

  // MARK: Treffer

  search() {
    const text = $("seek").value.trim(); this.#run++; this.limit = PAGE; this.order = "best"; // sonst lüde jeder Buchstabe alle Preise
    $("hitMore").hidden = true;
    if (!text) { this.found = null; this.renderStart(); return; }
    let found = find(this.matcher, text), instead = null;
    if (!found.cards.length && !found.sets.length && (instead = meant(this.matcher, text))) found = find(this.matcher, instead);
    this.found = { ...found, text, instead }; this.sort();
  }
  /** Nach Preis geht es erst, wenn von allen Treffern der Preis da ist. */
  async sort() {
    const run = ++this.#run, { cards } = this.found; press("hitOrder", "order", this.order); this.sorted = cards; this.busy = "";
    if (this.order === "new") this.sorted = [...cards].sort((a, b) => (a.set.region === "asia") - (b.set.region === "asia") || newest(a.set, b.set) || byName.compare(a.local, b.local));
    if ((this.order === "cheap" || this.order === "dear") && cards.length) {
      if (cards.length > SORTABLE) this.busy = "Zum Sortieren nach Preis sind das zu viele. Schreib noch ein Set oder eine Nummer dazu.";
      else {
        const own = this.owned(), stale = cards.filter(c => this.cards.isStale(c.id)); let failed = 0;
        if (stale.length) {
          this.busy = `Preise werden geladen … 0 von ${stale.length}`; this.renderHits();
          failed = await this.cards.refresh(stale.map(c => c.id), (_, n, all) => { if (run === this.#run) $("hitCount").textContent = this.busy = `Preise werden geladen … ${n} von ${all}`; }, { store: id => own.has(id), stop: () => run !== this.#run });
          if (run !== this.#run) return;
        }
        const sign = this.order === "cheap" ? 1 : -1, price = new Map(cards.map(c => [c, span(this.cards.info(c.id))?.low ?? null]));
        this.sorted = [...cards].sort((a, b) => (price.get(a) == null) - (price.get(b) == null) || sign * (price.get(a) - price.get(b)));
        const without = [...price.values()].filter(p => p == null).length; this.busy = failed ? "Nicht alle Preise ließen sich laden. Diese Karten stehen am Ende." : without ? `${many(without)} ohne Preis ${without === 1 ? "steht" : "stehen"} am Ende.` : "";
      }
    }
    this.renderHits();
  }
  renderHits() {
    if (!this.found) { this.search(); return; }
    const { cards, sets, text, instead } = this.found, own = this.mine = this.owned(), list = this.sorted ?? cards; $("seekStart").hidden = true; $("hits").hidden = false;
    $("hitOrder").hidden = cards.length < 2; $("hitSets").hidden = !sets.length; $("hitSets").replaceChildren(...sets.slice(0, 5).map(s => this.setLine(s)));
    $("hitCount").textContent = [instead ? `Nichts zu „${text}“. Gezeigt wird „${instead}“.` : "", cards.length ? `${many(cards.length)} gefunden.` : sets.length ? "" : `Keine Karte zu „${text}“ gefunden. Prüfe die Schreibweise oder suche nur nach der Nummer.`, this.busy].filter(Boolean).join(" ");
    $("hitCount").hidden = !$("hitCount").textContent;
    this.#fill($("hitCards"), list.slice(0, this.limit), c => this.hit(c, own.get(c.id))); $("hitCards").hidden = !cards.length; $("hitMore").hidden = list.length <= this.limit;
  }
  hit(card, have) {
    const info = this.cards.info(card.id), kinds = variants(info).filter(v => !v.special && !v.extra).map(v => v.name);
    return element("button", { type: "button", onclick: () => { this.remember(); this.openCard(card.id); } }, this.picture(card, info),
      element("span", {}, element("strong", { textContent: card.name }), element("small", { textContent: `${card.set.name} · ${place(card)}` }), kinds.length ? element("small", { textContent: [...new Set(kinds)].join(" · ") }) : null, have ? element("small", { className: "have", textContent: `${have}× in deiner Sammlung` }) : null), this.price(card, info));
  }
  entry(card) { return { card: card.id, variant: null, finish: "", language: card.set.region === "asia" ? "ja" : "de" }; }
  picture(card, info) { return info || !this.cards.isStale(card.id) || this.failed.has(card.id) ? this.collection.picture(this.entry(card), info ?? {}) : element("i", { className: "wait" }); }
  price(card, info) {
    const s = span(info); if (s) return element("b", { textContent: `${s.high > s.low ? "ab " : ""}${euro(s.low)}` });
    return element("b", { className: "none", textContent: info || !this.cards.isStale(card.id) ? "kein Preis" : this.failed.has(card.id) ? "nicht geladen" : "…" });
  }
  #state(c) { const info = this.cards.info(c.id); return [c.name, this.mine.get(c.id), info?.image, JSON.stringify(span(info)), !info && this.cards.isStale(c.id), this.failed.has(c.id)].join("|"); }
  /** Füllt eine Liste. Zeilen, an denen sich nichts ändert, bleiben stehen, sonst flackern die Bilder. */
  #fill(box, cards, make) {
    const old = new Map([...box.children].map(li => [li.dataset.id, li]));
    box.replaceChildren(...cards.map(c => {
      const state = this.#state(c), before = old.get(c.id); if (before?.dataset.state === state) return before;
      const li = element("li", {}, make(c)); li.dataset.id = c.id; li.dataset.state = state; li.make = make; if (this.cards.isStale(c.id)) this.watch.observe(li); return li;
    }));
  }

  // MARK: Laden

  #want(li) { this.#waiting.push(li); this.#next(); }
  #next() {
    while (this.#active < 6 && this.#waiting.length) {
      const li = this.#waiting.pop(), id = li.dataset.id; if (!li.isConnected) continue; // weitergescrollt oder neu gesucht
      this.#active++; (this.cards.isStale(id) ? this.cards.load(id, this.owned().has(id)) : Promise.resolve()).then(() => this.failed.delete(id), () => this.failed.add(id)).then(() => { this.#active--; if (li.isConnected) { const c = this.matcher.byID.get(id); li.replaceChildren(li.make(c)); li.dataset.state = this.#state(c); } this.#next(); });
    }
  }

  // MARK: Set

  openSet(set) {
    this.scroll = scrollY; this.set = set; this.part = "all"; this.setLimit = 60; $("setSeek").value = ""; $("searchMain").hidden = true; $("setPage").hidden = false; $("setCards").replaceChildren();
    $("setBack").textContent = $("seek").value.trim() ? "‹ Treffer" : "‹ Suchen"; this.renderSet(true); scrollTo(0, 0);
  }
  leaveSet() { this.set = null; $("setPage").hidden = true; $("searchMain").hidden = false; this.show(); scrollTo(0, this.scroll); }
  renderSet(head = false) {
    const set = this.set, all = this.cardsIn(set), own = this.mine = this.owned(), have = all.filter(c => own.has(c.id)).length, text = $("setSeek").value.trim();
    if (head || $("setHead").dataset.have !== String(have)) {
      $("setHead").dataset.have = have; $("setHead").replaceChildren(this.emblem(set), element("h2", { textContent: set.name }), element("small", { textContent: [many(all.length), set.year].filter(Boolean).join(" · ") }), element("progress", { max: all.length || 1, value: have, ariaLabel: "Gesammelt" }), element("small", { textContent: have === all.length ? "Komplett! Du hast alle." : have ? `Du hast ${have.toLocaleString("de-DE")} davon` : "Davon hast du noch keine" }));
    }
    press("setShow", "show", this.part); $("setShow").hidden = !have;
    const hits = text ? new Set(find(this.matcher, text, set).cards) : null, list = all.filter(c => (!hits || hits.has(c)) && (this.part === "all" || own.has(c.id) === (this.part === "mine")));
    this.#fill($("setCards"), list.slice(0, this.setLimit), c => this.tile(c, this.owned().get(c.id))); $("setMore").hidden = list.length <= this.setLimit;
    $("setNone").hidden = !!list.length; $("setNone").textContent = text ? `Keine Karte zu „${text}“ in diesem Set.` : "Hier fehlt dir keine.";
  }
  tile(card, have) {
    const info = this.cards.info(card.id);
    return element("button", { type: "button", className: have ? "" : "missing", onclick: () => this.openCard(card.id) }, this.picture(card, info), have ? element("span", { className: "tick", textContent: have > 1 ? `×${have}` : "✓", ariaLabel: `${have}× in deiner Sammlung` }) : null,
      element("strong", { textContent: card.name }), element("small", { textContent: place(card) }), this.price(card, info));
  }

  // MARK: Karte

  openCard(id) {
    this.open = id; this.chosen = null; this.trouble = false; $("offerBody").replaceChildren(); this.renderCard(); if (!$("offer").open) $("offer").showModal(); $("offer").scrollTop = 0; this.tilt.sweep();
    const again = () => { if (this.open === id) this.renderCard(); };
    (async () => {
      if (this.cards.isStale(id)) { await this.cards.load(id, this.owned().has(id)); this.failed.delete(id); again(); }
      const info = this.cards.info(id); if (info && !this.cards.sets.has(info.set?.id)) { await this.cards.loadSet(info); again(); }
    })().catch(() => { this.trouble = true; again(); });
  }
  renderCard() {
    const card = this.matcher.byID.get(this.open), info = this.cards.info(card.id), options = variants(info), have = this.owned().get(card.id) ?? 0;
    const cost = new Map(options.map(v => [v.id, priceOf(info, v.id)])), usual = options.filter(v => !v.special), cheapest = (usual.some(v => cost.get(v.id)?.trend != null) ? usual : options).filter(v => cost.get(v.id)?.trend != null).sort((a, b) => cost.get(a.id).trend - cost.get(b.id).trend)[0];
    const variant = options.find(v => v.id === this.chosen) ?? cheapest ?? options[0], price = variant ? cost.get(variant.id) : null, entry = { ...this.entry(card), variant: variant?.id ?? null };
    const rarity = rarityOf(info), r = { entry, card, info, options, open: false }, parts = [element("div", { className: "large" }, this.collection.encased(r, variant, { film: true, large: true }))];
    parts.push(element("div", { className: "title" }, element("h2", { textContent: card.name }), element("p", { className: "sub", textContent: `${card.set.name} · ${place(card)}` }),
      element("p", { className: "badges" }, rarity && !/^(keine|none)$/i.test(rarity) ? element("span", { textContent: rarity }) : null, element("span", { className: have ? "have" : "", textContent: have ? `${have}× in deiner Sammlung` : "Hast du noch nicht" }))));
    if (options.length > 1) parts.push(element("h3", { textContent: "Ausführung" }), element("div", { className: "box finishes", role: "radiogroup" }, ...options.map(v => { const b = element("button", { type: "button", role: "radio", onclick: () => { this.chosen = v.id; this.renderCard(); } }, element("span", { textContent: v.name }), element("b", { className: cost.get(v.id)?.trend == null ? "none" : "", textContent: cost.get(v.id)?.trend == null ? "kein Preis" : euro(cost.get(v.id).trend) })); b.setAttribute("aria-checked", v === variant); return b; })));
    const box = [];
    if (price?.trend != null) {
      const rows = [["Günstigstes Angebot", price.low], ["Aktuell", price.trend, "now"], ["Schnitt 7 Tage", price.avg7], ["Schnitt 30 Tage", price.avg30]].filter(([, v]) => v != null), top = Math.max(...rows.map(x => x[1])), verdict = compare(price);
      box.push(element("p", { className: "sub", textContent: options.length > 1 ? `Aktueller Preis, ${variant.name}` : "Aktueller Preis" }), element("p", { className: "worth", textContent: euro(price.trend) }),
        ...rows.map(([name, v, now = ""]) => { const u = element("u"); u.style.width = `${v / top * 100}%`; return element("div", { className: `level ${now}` }, element("span", { textContent: name }), element("i", {}, u), element("b", { textContent: euro(v) })); }), verdict ? element("p", { className: "versus", textContent: verdict }) : null);
    } else box.push(element("p", { className: "sub", textContent: info ? price?.low != null ? `Kein aktueller Preis. Günstigstes Angebot: ${euro(price.low)}` : "Zu dieser Karte gibt es keinen Preis von Cardmarket." : this.trouble ? "Der Preis ließ sich nicht laden. Dafür brauchst du Internet." : this.cards.isStale(card.id) ? "Preis wird geladen …" : "Zu dieser Karte gibt es keinen Preis." }));
    parts.push(element("h3", { textContent: "Preis" }), element("div", { className: "box cost" }, ...box.filter(Boolean)));
    if (price?.trend != null) parts.push(element("p", { className: "hint", textContent: `Preise von Cardmarket${price.updated ? `, Stand ${price.updated.slice(0, 10).split("-").reverse().join(".")}` : ""}. Das günstigste Angebot kann eine beschädigte Karte oder eine andere Sprache sein.` }));
    if (have) parts.push(element("button", { id: "offerOwn", type: "button", textContent: "In deiner Sammlung ansehen", onclick: () => { const e = this.collection.collection.entries.find(e => e.card === card.id); if (e) { $("offer").close(); this.collection.show1(e.id); } } }));
    const list = facts(info, this.cards.sets.get(info?.set?.id)).filter(([k]) => k !== "Ausführungen");
    if (list.length) parts.push(element("h3", { textContent: "Karteninfos" }), element("dl", { className: "box" }, ...list.map(([k, v]) => element("div", { className: "fact" }, element("dt", { textContent: k }), element("dd", {}, v)))));
    const body = $("offerBody"), before = body.querySelector(".large"), image = `${card.id}|${info?.image}|${variant?.id}`; if (before && body.dataset.image === image) parts[0] = before;
    body.dataset.image = image; body.replaceChildren(...parts);
  }
}
