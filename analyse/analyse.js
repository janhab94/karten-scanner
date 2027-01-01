// Zeigt am Notebook, was die App am iPhone gerade liest, vergleicht und entscheidet. Die App selbst lädt diese Seite nie.
import { plain, why } from "./plain.js";
import { answer } from "../lib/peer.js";
const $ = id => document.getElementById(id), element = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children.filter(c => c != null)); return e; };
const STORE = "foliant-live", EVERY = 2000, QUIET = 60000;
const phases = { searching: "Sucht eine Karte", settling: "Wartet, bis die Karte ruhig liegt", reading: "Liest die Karte", waiting: "Fertig, wartet auf die nächste Karte", empty: "Das Fach ist leer" };
const clock = at => new Date(at).toLocaleTimeString("de-DE"), share = v => `${Math.round(v * 100)} %`;
let access = null, etag = null, data = null, chosen = null, timer = null, run = 0, wait = EVERY, seen = 0, peer = null, direct = false, answered = null;
try { access = JSON.parse(localStorage.getItem(STORE)); } catch { /* privater Modus */ }

const ask = (path, headers = {}, options = {}) => fetch(`https://api.github.com/repos/${access.repo}${path}`, { ...options, cache: "no-store", signal: AbortSignal.timeout(15000), headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${access.key}`, ...headers } });
const say = text => { $("message").textContent = text ?? ""; $("message").hidden = !text; };

/** Neuer Stand vom iPhone. Bilder kommen nur einmal und werden hier behalten. */
const photos = new Map();
function receive(next) {
  for (const c of next.cards ?? []) { if (c.photo) photos.set(c.id, c.photo); else c.photo = photos.get(c.id); }
  for (const id of [...photos.keys()].slice(0, -40)) photos.delete(id);
  data = next; seen = Date.now();
}
/** Direkte Verbindung im WLAN annehmen. Klappt das nicht, geht es langsamer über den Speicher weiter. */
async function join(offer, mine) {
  if (!offer?.sdp || answered === offer.id) return; answered = offer.id; peer?.close(); const own = {};
  try {
    const p = peer = await answer(offer.sdp, { text: t => { if (mine === run && peer === p) { receive(JSON.parse(t)); show(); } }, opened: () => { if (peer === p) { direct = own.done = true; say(null); show(); } }, closed: () => { if (peer === p) { direct = false; peer = null; show(); } } });
    for (let i = 0; i < 4 && mine === run && peer === p && !own.done; i++) { // ging die Antwort beim gleichzeitigen Schreiben verloren, noch einmal ablegen
      const old = await ask("/contents/antwort.json?ref=live"), sha = old.ok ? (await old.json()).sha : undefined;
      const r = await ask("/contents/antwort.json", { "Content-Type": "application/json" }, { method: "PUT", body: JSON.stringify({ message: "Live-Ansicht", branch: "live", content: btoa(JSON.stringify({ to: offer.id, sdp: p.sdp })), ...(sha ? { sha } : {}) }) });
      if (r.status === 401 || r.status === 403) return; // der Schlüssel darf nur lesen
      await new Promise(f => setTimeout(f, r.ok ? 12000 : 2000));
    }
  } catch { /* weiter über den Speicher */ }
}

async function look(mine) {
  if (direct) { show(); timer = setTimeout(look, 5000, mine); return; }
  wait = EVERY;
  try {
    const r = await ask("/git/ref/heads/live", etag ? { "If-None-Match": etag } : {}); if (mine !== run) return; // 304 kostet kein Kontingent
    if (r.status === 200) {
      const sha = (await r.json()).object.sha, file = await ask(`/contents/live.json?ref=${sha}`, { Accept: "application/vnd.github.raw+json" }); if (mine !== run) return;
      if (file.status === 403 || file.status === 429) { wait = 60000; throw new Error("GitHub macht gerade eine Pause. In einer Minute geht es weiter."); } if (!file.ok) throw new Error(`GitHub antwortet gerade nicht richtig (${file.status}). Ich versuche es weiter.`);
      const next = await file.json(); if (mine !== run) return; etag = r.headers.get("etag"); say(null); if (!direct && next.at !== data?.at) receive(next); join(next.offer, mine);
    } else if (r.status === 401) { leave("Der Schlüssel stimmt nicht oder ist abgelaufen."); return; }
    else if (r.status === 404) say("Noch nichts da. Schalte am iPhone die Live-Ansicht ein und scanne eine Karte. Bleibt es dabei, prüfe den Speicherort und den Schlüssel.");
    else if (r.status === 403 || r.status === 429) { wait = 60000; say("GitHub macht gerade eine Pause. In einer Minute geht es weiter."); }
    else if (r.status !== 304) throw new Error(`GitHub antwortet gerade nicht richtig (${r.status}). Ich versuche es weiter.`);
    else say(null);
  } catch (e) { if (mine !== run) return; wait = Math.max(wait, 6000); say(/^GitHub/.test(e.message) ? e.message : "Keine Verbindung. Ich versuche es weiter."); }
  try { show(); } finally { timer = setTimeout(look, document.hidden ? 15000 : wait, mine); }
}

/** @param state true: passt, false: unsicher, null: nicht geprüft, "info": nur zur Anzeige */
function check(state, name, text) { const [look, sign, said] = state === "info" ? ["", "·", ""] : state ? ["good", "✓", "passt"] : state === false ? ["warn", "?", "unsicher"] : ["", "–", "nicht geprüft"]; return element("li", {}, element("i", { className: look, textContent: sign, role: "img", ariaLabel: said || "Angabe" }), element("span", { textContent: name }), element("b", { textContent: text })); }
const picture = (src, text) => { const f = element("figure", {}); if (src) { const img = element("img", { alt: text }); img.onerror = () => { f.hidden = true; }; if (/^https:/.test(src)) img.crossOrigin = "anonymous"; img.src = src; f.append(img, element("figcaption", { textContent: text })); } else f.hidden = true; return f; };
const safe = url => /^https:\/\/(assets\.tcgdex\.net|images\.scrydex\.com)\//.test(url ?? "") ? url : null, photo = url => /^data:image\/jpeg;base64,/.test(url ?? "") ? url : null;

function details(c) {
  const { read = {}, matches = [], looks = [] } = c, best = matches.find(m => m.id === c.card) ?? matches[0], open = !c.card;
  const own = safe(c.original), seconds = `${(c.total / 1000).toLocaleString("de-DE", { maximumFractionDigits: 1 })} s`;
  const head = element("div", { className: "head" }, element("strong", { textContent: c.name ?? (best ? `${best.name}?` : "Nicht erkannt") }), element("span", { textContent: c.sub ?? (best ? `${best.set} · ${best.local}` : "") }));
  const similar = best && (best.looks ?? looks.find(l => l.id === best.id)?.score), gap = open ? false : null, names = [...new Set(read.names ?? [])].slice(0, 2).join(", ");
  const fits = [best?.sameName >= 0.9 && "Name", best?.sameNumber && "Nummer", best?.sameSet && "Set", similar >= 0.6 && "Bild"].filter(Boolean), [what, todo] = why(c.reason);
  const verdict = element("div", { className: `verdict ${open ? "warn" : "good"}` }, element("strong", { textContent: open ? "Zur Prüfung" : "Gezählt" }), element("span", { textContent: open ? `${what} ${todo}` : c.type === "review" ? "Du hast die Karte am iPhone ausgewählt." : fits.length > 1 ? `${fits.slice(0, -1).join(", ")} und ${fits.at(-1)} passen.` : fits.length ? `${fits[0]} passt.` : "" }));
  const checks = element("ol", { className: "checks" },
    check(names ? best?.sameName >= 0.9 : gap, "Name", names ? `${names}${best?.sameName >= 0.9 ? "" : " – passt nicht genau"}` : "nicht lesbar"),
    check(read.numbers?.length ? !!best?.sameNumber : gap, "Nummer", read.numbers?.length ? read.numbers.slice(0, 2).join(", ") : "nicht lesbar"),
    check(best?.sameSet ? true : gap, "Set", best?.sameSet ? best.set : "nicht sicher"),
    check(similar != null ? similar >= 0.6 : null, "Bild", similar != null ? `${similar >= 0.6 ? "passt" : "passt nicht gut"} (${share(similar)})` : "nicht verglichen"),
    read.hp || read.year ? check("info", "KP, Jahr", [read.hp && `${read.hp} KP`, read.year].filter(Boolean).join(" · ")) : null,
    open ? null : check(c.finish ? true : c.judging ? null : false, "Ausführung", c.finish ?? (c.judging ? "wird geprüft …" : "noch offen")),
    c.damage ? check(false, "Schäden", `vielleicht: ${c.damage}`) : null,
    open ? null : check("info", "Wert", [c.price, c.shield].filter(Boolean).join(" · ") || "kein Preis bekannt"));
  const rank = (title, list, empty) => element("section", { className: "box" }, element("h3", { textContent: title }), list.length ? element("ol", { className: "rank" }, ...list.map(([name, sub, v]) => { const fill = element("i"); fill.style.width = `${100 * Math.max(0, Math.min(1, v))}%`; return element("li", {}, element("p", {}, element("span", {}, name, " ", element("small", { textContent: sub })), element("b", { textContent: share(v) })), element("div", { className: "bar" }, fill)); })) : element("p", { className: "hint", textContent: empty }));
  return [element("div", { className: "box" }, head, verdict, element("div", { className: "main" }, element("div", { className: "pictures" }, picture(photo(c.photo), "Deine Karte"), picture(own, open ? "Könnte diese sein" : "Aus der Datenbank")), checks),
    element("p", { className: "hint", textContent: `${clock(c.at)} Uhr · ${c.attempts} ${c.attempts === 1 ? "Aufnahme" : "Aufnahmen"} · ${seconds}${c.lit ? " · mit Licht" : ""}${c.language ? ` · ${c.language}` : ""}` }),
    c.shine || c.lamp ? element("details", {}, element("summary", { textContent: "Messwerte für Experten" }), c.shine && element("p", { textContent: c.shine }), c.lamp && element("p", { textContent: `Lampe: ${c.lamp}` })) : null),
  element("div", { className: "pair" }, rank("Diese Karten passen zu Name und Nummer", matches.map(m => [m.name, `${m.set} · ${m.local}`, m.score ?? 0]), "Es war kein Name und keine Nummer zu lesen."), rank("Diese Bilder sehen ähnlich aus", looks.map(l => { const m = matches.find(m => m.id === l.id) ?? l; return [l.name, m.set ? `${m.set} · ${m.local}` : "", l.score]; }), "Das Bild wurde nicht verglichen."))];
}

let shown = "";
function show() {
  $("access").hidden = !!access; $("leave").hidden = !access; $("view").hidden = !data; if (!data) { $("phase").textContent = access ? "Wartet auf das iPhone …" : ""; $("counts").replaceChildren(); return; }
  const s = data.status ?? {}, still = Date.now() - seen > QUIET && !direct;
  $("phase").className = still ? "still" : s.phase ?? "off"; $("phase").textContent = still ? `Seit ${clock(seen)} Uhr kommt nichts vom iPhone` : `${phases[s.phase] ?? "Am iPhone ist der Scanner nicht offen"}${s.lit ? " · Licht an" : ""}${s.test ? " · Testmodus" : ""}${direct ? "" : " · verzögert"}`;
  const state = JSON.stringify([data.at, chosen]); if (state === shown) return; shown = state; // nur neu aufbauen, wenn sich etwas geändert hat
  $("counts").replaceChildren(...[["Gezählt", s.counted], ["Zur Prüfung", s.review]].map(([k, v]) => element("div", {}, element("dt", { textContent: k }), element("dd", { textContent: (v ?? 0).toLocaleString("de-DE") }))));
  const cards = data.cards ?? []; if (!cards.some(c => c.id === chosen)) chosen = null; const c = cards.find(c => c.id === chosen) ?? cards[0], opened = !!$("now").querySelector("details[open]");
  $("newest").hidden = !chosen; $("now").replaceChildren(...(c ? details(c) : [element("p", { className: "box", textContent: "Verbunden. Scanne am iPhone eine Karte, dann erscheint sie hier." })])); if (opened) $("now").querySelector("details")?.setAttribute("open", "");
  $("recent").replaceChildren(...cards.map((x, i) => element("li", {}, element("button", { type: "button", ariaPressed: x === c, onclick: () => { chosen = i ? x.id : null; show(); } }, photo(x.photo) ? element("img", { src: x.photo, alt: "" }) : element("span"), element("span", {}, x.name ?? (x.matches?.[0] ? `${x.matches[0].name}?` : "Nicht erkannt"), element("small", { className: x.card ? "" : "warn", textContent: x.card ? x.sub ?? "" : "Bitte prüfen" })))))); // ganz oben: folgt der neuesten
  const known = new Map(cards.flatMap(x => [...(x.matches ?? []).map(m => [m.id, m.name]), ...(x.card && x.name ? [[x.card, x.name]] : [])])), lines = []; for (const [, , text] of (data.lines ?? []).filter(l => l[1] === "Ergebnis")) { const m = text.match(/: (\S+) (.+?)(?: \[|, \d+ Aufnahmen)/); if (m && !known.has(m[1])) known.set(m[1], m[2]); }
  for (const [at, kind, raw] of data.lines ?? []) { const text = plain(kind, raw, id => known.get(id)); if (text && (kind === "Ergebnis" || lines.at(-1)?.text !== text)) lines.push({ at, text }); } // dieselbe Meldung nicht mehrfach, zwei gleiche Karten aber schon
  $("lines").replaceChildren(...lines.reverse().slice(0, 12).map(({ at, text }) => element("li", {}, element("time", { textContent: clock(at) }), text)));
}

function start() { clearTimeout(timer); peer?.close(); peer = answered = null; direct = false; photos.clear(); etag = null; data = null; chosen = null; shown = ""; show(); if (access) look(++run); }
function leave(text = null) { run++; clearTimeout(timer); access = null; try { localStorage.removeItem(STORE); } catch { /* privater Modus */ } start(); say(text); }
$("access").onsubmit = e => { e.preventDefault(); access = { repo: $("repo").value.trim(), key: $("key").value.trim() }; try { localStorage.setItem(STORE, JSON.stringify(access)); } catch { /* gilt dann nur, bis die Seite zu ist */ } $("key").value = ""; say(null); start(); };
$("newest").onclick = () => { chosen = null; show(); };
$("leave").onclick = () => leave();
document.addEventListener("visibilitychange", () => { if (!document.hidden && access) { clearTimeout(timer); look(++run); } });
start();
