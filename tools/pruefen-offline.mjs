// Prüft in einem echten Browser: Alle Ansichten öffnen sich ohne Programmfehler, und die App startet danach auch ohne Netz mit derselben Sammlung.
// Aufruf: node tools/pruefen-offline.mjs   (braucht Playwright mit Chromium)
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const { chromium } = createRequire("/")("playwright"), app = resolve(fileURLToPath(new URL("..", import.meta.url))), mime = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".wasm": "application/wasm", ".css": "text/css", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png" };
const server = createServer((q, r) => { const p = resolve(app, "." + decodeURIComponent(new URL(q.url, "http://x").pathname).replace(/\/$/, "/index.html")); if (!p.startsWith(app) || !existsSync(p)) return r.writeHead(404), r.end(); r.writeHead(200, { "content-type": mime[extname(p)] ?? "application/octet-stream" }); r.end(readFileSync(p)); });
await new Promise(done => server.listen(0, done)); const url = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] }), context = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ["camera"] }), page = await context.newPage(), wrong = [];
page.on("pageerror", e => wrong.push(e.message)); page.on("response", r => { if (r.status() === 404 && r.url().startsWith(url)) wrong.push("fehlt: " + r.url()); });
const entries = [["a", "sv01-013"], ["b", "base5-20"]].map(([id, card], i) => ({ id, card, language: "de", variant: null, finish: "", condition: "", count: i + 1, added: i + 1 }));
await page.goto(url); await page.evaluate(e => localStorage.sammlung = JSON.stringify({ app: "karten-scanner", format: 1, entries: e }), entries);
await page.waitForTimeout(3000); await page.reload(); await page.waitForTimeout(6000);
const look = async () => { const seen = {}; for (const [name, button] of [["Start", "[data-tab=home]"], ["Sammlung", "#tabs button:has-text('Sammlung')"], ["Scannen", "#tabs button:has-text('Scan')"], ["Einstellungen", "#settings"]]) if (await page.locator(button).count()) { await page.locator(button).first().click({ timeout: 5000 }).catch(e => wrong.push(name + ": " + e.message.slice(0, 80))); await page.waitForTimeout(800); seen[name] = (await page.innerText("body")).length; if (!await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)) wrong.push(name + " ist breiter als der Bildschirm"); } else wrong.push(name + ": Knopf fehlt"); return seen; };
const cards = () => page.evaluate(() => JSON.parse(localStorage.sammlung).entries.reduce((s, e) => s + e.count, 0));
const online = await look(), before = await cards(); server.close(); server.closeAllConnections(); await context.setOffline(true);
await page.reload().catch(e => wrong.push("startet nicht ohne Netz: " + e.message.slice(0, 80))); await page.waitForTimeout(3000); const offline = await look(), after = await cards().catch(() => "keine");
if (before !== 3 || after !== 3) wrong.push(`Karten vorher ${before}, ohne Netz ${after}`);
console.log("mit Netz", online, "ohne Netz", offline, "Karten", after); console.log(wrong.length ? "FEHLER " + [...new Set(wrong)].join(" | ") : "in Ordnung"); await browser.close(); process.exit(wrong.length ? 1 : 0);
