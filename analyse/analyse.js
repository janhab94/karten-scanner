// Zeigt am Notebook, was die App am iPhone gerade liest, vergleicht und entscheidet. Nur Lesen; die App selbst lädt diese Seite nie.
const $ = id => document.getElementById(id), element = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children.filter(c => c != null)); return e; };
const STORE = "foliant-live", EVERY = 2000, QUIET = 60000;
const phases = { searching: "Sucht eine Karte", settling: "Wartet, bis die Karte ruhig liegt", reading: "Liest die Karte", waiting: "Fertig, wartet auf die nächste Karte", empty: "Das Fach ist leer" };
const words = { Lesen: "Gelesen", Ergebnis: "Ergebnis", Ausführung: "Ausführung", Lage: "Lage", Lampe: "Lampe", Schäden: "Schäden", Licht: "Licht", Fehler: "Fehler", Suche: "Suche", Ausschnitt: "Ausschnitt", Meldung: "Meldung", Nachtrag: "Nachtrag", Belichtung: "Belichtung", Kamera: "Kamera", Ausrichten: "Ausrichten", Leer: "Leer" };
const clock = at => new Date(at).toLocaleTimeString("de-DE"), share = v => `${Math.round(v * 100)} %`;
let access = null, etag = null, data = null, chosen = null, timer = null, run = 0, wait = EVERY;
try { access = JSON.parse(localStorage.getItem(STORE)); } catch { /* privater Modus */ }

const ask = (path, headers = {}) => fetch(`https://api.github.com/repos/${access.repo}${path}`, { cache: "no-store", signal: AbortSignal.timeout(15000), headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${access.key}`, ...headers } });
const say = text => { $("message").textContent = text ?? ""; $("message").hidden = !text; };

async function look(mine) {
  wait = EVERY;
  try {
    const r = await ask("/git/ref/heads/live", etag ? { "If-None-Match": etag } : {}); if (mine !== run) return; // 304 kostet kein Kontingent
    if (r.status === 200) {
      const sha = (await r.json()).object.sha, file = await ask(`/contents/live.json?ref=${sha}`, { Accept: "application/vnd.github.raw+json" }); if (mine !== run) return;
      if (!file.ok) throw new Error(`GitHub meldet Fehler ${file.status}.`);
      data = await file.json(); if (mine !== run) return; etag = r.headers.get("etag"); say(null);
    } else if (r.status === 401) { leave("Der Schlüssel ist ungültig oder abgelaufen."); return; }
    else if (r.status === 404) say("Noch nichts da. Schalte am iPhone die Live-Ansicht ein und scanne eine Karte. Bleibt es dabei, prüfe den Namen des Speichers und ob der Schlüssel dafür gilt.");
    else if (r.status === 403 || r.status === 429) { wait = 60000; say("GitHub macht gerade eine Pause. In einer Minute geht es weiter."); }
    else if (r.status !== 304) throw new Error(`GitHub meldet Fehler ${r.status}.`);
    else say(null);
  } catch (e) { if (mine !== run) return; wait = 6000; say(/^GitHub/.test(e.message) ? e.message : "Keine Verbindung. Ich versuche es weiter."); }
  show(); timer = setTimeout(look, document.hidden ? 15000 : wait, mine);
}

function check(state, name, text) { return element("li", {}, element("i", { className: state ? "good" : state === false ? "warn" : "", textContent: state ? "✓" : state === false ? "?" : "–", ariaLabel: state ? "passt" : state === false ? "unsicher" : "nicht gelesen" }), element("span", { textContent: name }), element("b", { textContent: text })); }
const picture = (src, text) => { const f = element("figure", {}); if (src) { const img = element("img", { alt: text }); img.onerror = () => { f.hidden = true; }; if (/^https:/.test(src)) img.crossOrigin = "anonymous"; img.src = src; f.append(img, element("figcaption", { textContent: text })); } else f.hidden = true; return f; };
const safe = url => /^https:\/\/(assets\.tcgdex\.net|images\.scrydex\.com)\//.test(url ?? "") ? url : null, photo = url => /^data:image\/jpeg;base64,/.test(url ?? "") ? url : null;

function details(c) {
  const { read = {}, matches = [], looks = [] } = c, best = matches[0], open = !c.card;
  const own = safe(c.original), seconds = `${(c.total / 1000).toLocaleString("de-DE", { maximumFractionDigits: 1 })} s`;
  const head = element("div", { className: "head" }, element("strong", { textContent: c.name ?? (best ? `${best.name}?` : "Nicht erkannt") }), element("span", { textContent: c.sub ?? (best ? `${best.set} · ${best.local}` : "") }), element("b", { className: open ? "warn" : "good", textContent: open ? `Zur Prüfung: ${c.reason ?? "unklar"}` : "Gezählt" }));
  const similar = best && (best.looks ?? looks.find(l => l.id === best.id)?.score);
  const checks = element("ol", { className: "checks" },
    check(read.names?.length ? best?.sameName >= 0.9 : null, "Name", read.names?.length ? `${[...new Set(read.names)].slice(0, 3).join(", ")}${best?.sameName != null ? ` (passt zu ${share(best.sameName)})` : ""}` : "nicht gelesen"),
    check(read.numbers?.length ? !!best?.sameNumber : null, "Nummer", read.numbers?.length ? read.numbers.join(", ") : "nicht gelesen"),
    check(best?.sameSet ? true : null, "Set", best?.sameSet ? `${best.set} bestätigt` : "nicht eindeutig gelesen"),
    check(similar != null ? similar >= 0.6 : null, "Kartenbild", similar != null ? `${share(similar)} ähnlich` : "nicht verglichen"),
    check(read.hp || read.year ? true : null, "KP und Jahr", [read.hp && `${read.hp} KP`, read.year].filter(Boolean).join(", ") || "nicht gelesen"),
    check(c.finish ? true : c.judging ? null : open ? null : false, "Ausführung", c.finish ?? (c.judging ? "wird geprüft …" : open ? "erst nach dem Zählen" : "offen")),
    check(c.damage ? false : null, "Schäden", c.damage ? `Auffällig: ${c.damage}` : "nichts vermerkt"),
    check(c.price ? true : null, "Wert", [c.price, c.shield].filter(Boolean).join(" · ") || "kein Preis"));
  const rank = (title, list, empty) => element("section", { className: "box" }, element("h3", { textContent: title }), list.length ? element("ol", { className: "rank" }, ...list.map(([name, sub, v]) => { const fill = element("i"); fill.style.width = `${100 * Math.max(0, Math.min(1, v))}%`; return element("li", {}, element("p", {}, element("span", {}, name, " ", element("small", { textContent: sub })), element("b", { textContent: share(v) })), element("div", { className: "bar" }, fill)); })) : element("p", { className: "hint", textContent: empty }));
  return [element("div", { className: "box" }, head, element("div", { className: "main" }, element("div", { className: "pictures" }, picture(photo(c.photo), "Deine Karte"), picture(own, "Aus der Datenbank")), checks),
    element("p", { className: "hint", textContent: `${clock(c.at)} Uhr · ${c.attempts} ${c.attempts === 1 ? "Aufnahme" : "Aufnahmen"} · ${seconds}${c.lit ? " · mit Licht" : ""}${c.language ? ` · ${c.language}` : ""}` }),
    c.shine || c.lamp ? element("details", {}, element("summary", { textContent: "Messwerte zum Glanz" }), c.shine && element("p", { textContent: c.shine }), c.lamp && element("p", { textContent: `Lampe: ${c.lamp}` })) : null),
  element("div", { className: "pair" }, rank("Diese Karten kamen nach Name und Nummer infrage", matches.map(m => [m.name, `${m.set} · ${m.local}`, m.score ?? 0]), "Kein Name und keine Nummer gelesen."), rank("Diese Bilder sehen am ähnlichsten aus", looks.map(l => [l.name, l.id, l.score]), "Kein Bildvergleich."))];
}

let shown = "";
function show() {
  $("access").hidden = !!access; $("leave").hidden = !access; $("view").hidden = !data; if (!data) { $("phase").textContent = access ? "Wartet auf das iPhone …" : ""; $("counts").replaceChildren(); return; }
  const s = data.status ?? {}, still = Date.now() - data.at > QUIET;
  $("phase").className = still ? "still" : ""; $("phase").textContent = still ? `Gerade kein Scan. Letzter Stand: ${clock(data.at)} Uhr` : `${phases[s.phase] ?? "Kamera ist aus"}${s.lit ? " · Licht an" : ""}${s.test ? " · Testmodus" : ""}`;
  const state = JSON.stringify([data.at, chosen]); if (state === shown) return; shown = state; // nur neu aufbauen, wenn sich etwas geändert hat
  $("counts").replaceChildren(...[["Gezählt", s.counted], ["Zur Prüfung", s.review]].map(([k, v]) => element("div", {}, element("dt", { textContent: k }), element("dd", { textContent: (v ?? 0).toLocaleString("de-DE") }))));
  const cards = data.cards ?? [], c = cards.find(c => c.id === chosen) ?? cards[0], opened = !!$("now").querySelector("details[open]");
  $("now").replaceChildren(...(c ? details(c) : [element("p", { className: "box", textContent: "Verbunden. Scanne am iPhone eine Karte, dann erscheint sie hier." })])); if (opened) $("now").querySelector("details")?.setAttribute("open", "");
  $("recent").replaceChildren(...cards.map((x, i) => element("li", {}, element("button", { type: "button", ariaPressed: x === c, onclick: () => { chosen = i ? x.id : null; show(); } }, photo(x.photo) ? element("img", { src: x.photo, alt: "" }) : element("span"), element("span", {}, x.name ?? "Zur Prüfung", element("small", { textContent: [x.sub, x.finish].filter(Boolean).join(" · ") || x.reason || "" })))))); // ganz oben: folgt der neuesten
  $("lines").replaceChildren(...(data.lines ?? []).filter(l => words[l[1]]).reverse().slice(0, 40).map(([at, kind, text]) => element("li", {}, element("time", { textContent: clock(at) }), element("b", { textContent: `${words[kind]}: ` }), text)));
}

function start() { clearTimeout(timer); etag = null; data = null; chosen = null; shown = ""; show(); if (access) look(++run); }
function leave(text = null) { run++; clearTimeout(timer); access = null; try { localStorage.removeItem(STORE); } catch { /* privater Modus */ } start(); say(text); }
$("access").onsubmit = e => { e.preventDefault(); access = { repo: $("repo").value.trim(), key: $("key").value.trim() }; try { localStorage.setItem(STORE, JSON.stringify(access)); } catch { /* gilt dann nur, bis die Seite zu ist */ } $("key").value = ""; say(null); start(); };
$("leave").onclick = () => leave();
document.addEventListener("visibilitychange", () => { if (!document.hidden && access) { clearTimeout(timer); look(++run); } });
start();
