// Startseite: Kartenfächer, Wert der Sammlung, offene Prüfungen, Preisgewinner und neue Karten.
import { together } from "./lib/collection.js";

const $ = id => document.getElementById(id);
const element = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children.filter(c => c != null)); return e; };
const euro = v => v.toLocaleString("de-DE", { style: "currency", currency: "EUR" });
const FAN = [[0], [-9, 9], [0, -14, 14], [-7, 7, -21, 21], [0, -12, 12, -24, 24]]; // Drehung je Karte, die neueste zuerst und vorn

/** Woher die Zahl unter dem Gesamtwert stammt: Veränderung zum letzten gespeicherten Tag davor. */
export function changeOf(days, today = new Date()) {
  if (days.length < 2) return null;
  const [before, value] = days.at(-2), amount = days.at(-1)[1] - value, yesterday = new Date(today); yesterday.setDate(yesterday.getDate() - 1);
  if (!(Math.abs(amount) >= 0.005)) return null; // auch ohne jeden Preis
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return { amount, since: before === iso(yesterday) ? "seit gestern" : `seit ${before.split("-").reverse().join(".")}` };
}

export class HomeView {
  #shown = null;
  /** Solange der Katalog lädt: Anzahl aus dem Speicher und leere Karten, damit niemand mit Sammlung die Begrüßung sieht. */
  static early() {
    let count = 0; try { count = JSON.parse(localStorage.getItem("sammlung"))?.entries?.reduce((n, e) => n + (e.count ?? 1), 0) ?? 0; } catch { /* zeigt die Sammlung selbst an */ }
    $("homeEmpty").hidden = $("homeSize").hidden = !!count; $("homeFull").hidden = !count; if (!count) { $("scanNow").lastChild.textContent = "Erste Karte scannen"; return; }
    $("homeCount").textContent = `${count.toLocaleString("de-DE")} ${count === 1 ? "Karte" : "Karten"}`; $("homeTotal").textContent = "…";
    $("fan").replaceChildren(...(FAN[Math.min(5, count) - 1]).map((t, i) => { const b = element("i"); b.style.setProperty("--turn", `${t}deg`); b.style.zIndex = 9 - i; return b; }));
  }
  constructor({ collection, open, review, goTo }) {
    Object.assign(this, { collection, open, goTo });
    $("homeReview").onclick = review; $("homeWorth").onclick = () => goTo("collection");
    const all = (filter, sort) => () => { collection.filter = filter; $("find").value = $("bySet").value = ""; $("sort").value = sort; goTo("collection"); };
    $("homeUpAll").onclick = all("steigt", "wert"); $("homeNewAll").onclick = all("alle", "neu");
    new IntersectionObserver(([e]) => { $("mini").hidden = e.intersectionRatio >= .5 || $("homeView").hidden || !collection.collection.count; }, { threshold: [0, .5] }).observe($("scanNow"));
  }
  render() {
    const c = this.collection, all = c.collection.entries.map(e => c.row(e)), { count, text, days } = c.overview(all), change = changeOf(days), open = this.open();
    $("homeEmpty").hidden = !!count; $("homeFull").hidden = !count; $("scanNow").lastChild.textContent = count ? "Karten scannen" : "Erste Karte scannen"; $("homeSize").hidden = !!count;
    $("homeReview").hidden = !open; $("homeOpen").textContent = open > 99 ? "99+" : open; $("homeOpenText").textContent = open === 1 ? "1 Karte prüfen" : `${open.toLocaleString("de-DE")} Karten prüfen`;
    $("homeOpenHint").textContent = open === 1 ? "Kurz checken, welche es ist" : "Kurz checken, welche es sind";
    const cards = `${count.toLocaleString("de-DE")} ${count === 1 ? "Karte" : "Karten"}`;
    $("homeCount").textContent = $("miniCount").textContent = cards; $("homeTotal").textContent = $("miniTotal").textContent = text;
    $("homeChange").hidden = !change; if (change) $("homeChange").replaceChildren(element("b", { className: change.amount > 0 ? "up" : "down", textContent: `${change.amount > 0 ? "▲" : "▼"} ${euro(Math.abs(change.amount))}` }), ` ${change.since}`);
    if (!count) { $("mini").hidden = true; }
    const latest = together([...all].sort((a, b) => b.entry.added - a.entry.added)).map(g => g.rows[0]), gains = together(all.filter(r => r.move?.way === 1)).map(g => g.rows[0]).sort((a, b) => b.move.amount - a.move.amount);
    // Nur neu aufbauen, wenn sich etwas geändert hat, sonst flackern die Bilder.
    const state = JSON.stringify([latest.slice(0, 10).map(r => [r.entry.id, r.entry.variant, r.info?.image, r.price.value]), gains.slice(0, 3).map(r => [r.entry.id, r.price.value, r.move.amount]), gains.length]);
    if (state === this.#shown) return; this.#shown = state;
    const fan = latest.slice(0, 5), turns = FAN[fan.length - 1] ?? [], button = (r, ...content) => element("button", { type: "button", onclick: () => c.show1(r.entry.id), ariaLabel: `${r.card.name}, ${r.card.set.name}` }, ...content);
    $("fan").replaceChildren(...fan.map((r, i) => { const b = button(r, c.picture(r.entry, r.info)); b.style.setProperty("--turn", `${turns[i]}deg`); b.style.zIndex = 9 - i; b.querySelector("img")?.setAttribute("loading", "eager"); return b; }));
    $("homeUp").hidden = !gains.length; $("homeUpAll").hidden = gains.length < 4;
    $("gains").replaceChildren(...gains.slice(0, 3).map(r => element("li", {}, button(r, c.picture(r.entry, r.info), element("span", {}, element("b", { textContent: r.card.name }), element("small", { textContent: `${r.card.set.name} · ${r.card.local}` })),
      element("span", { className: "gain" }, element("b", { textContent: euro(r.price.value ?? r.move.to) }), element("small", { className: "up", textContent: `▲ ${euro(r.move.amount)}` }))))));
    $("homeNew").hidden = latest.length < 6;
    $("fresh").replaceChildren(...(latest.length < 6 ? [] : latest.slice(0, 10)).map(r => element("li", {}, button(r, c.picture(r.entry, r.info), element("b", { textContent: r.card.name }), element("small", { textContent: c.variantName(r) ?? "" }), element("small", { textContent: r.price.value == null ? "kein Preis" : `${r.price.exact ? "" : "ab "}${euro(r.price.value)}` })))));
  }
}
