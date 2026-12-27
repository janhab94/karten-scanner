// Zustand: findet die Karte in einem Foto und misst Druckmitte, helle Stellen an Kanten und Ecken und abgelöste Farbe. Arbeitet auf rohen RGBA-Daten.
import { CROP, EDGE, align, alike, boxes, gray } from "./shine.js";
import { ASPECT, findCard, homography, warp } from "./vision.js";

const FULL = [0, 0, 1, 1], TW = 54, TH = 75;
/** Grobes Helligkeitsmuster der internationalen Rückseite, damit die App sie wiedererkennt. */
const BACK = Uint8Array.from(atob("RGNMNkEzNDM6NTU1NjhBPVZBOzcxOkc8MzdJOC4vLC8tLzAwLjAsJykpLCkoLSkpLS4wMThCVjUtLiwqKywsLC4tLi4wLS0tLy4tKysqKioqKSkoJyYnKCkoKSooJygpKCgpKCcoKCkoKClGUi0vLywpKywtLyssLy4tLC0uLy0sLCsoKikpKicnJiUmKCYmJicnJykpKCkmKSkrKSgnKCc7SC4vLjI7NzczMVRoP0NIS2NlVmFtdn18fYWBd3JwentuaWhpaWllZGJjY2RmaGtub25sOSc2Py8vMz08PTs2QW5XRUNHUHtZZW1zfYJ+h4WCfHyAfHd0d3p4dnR0eHh7gYOHiImFgYB5Pyc6Pi8uOT09PD5BUm9LQUhScmBdaG54g3eFiIWGg3xifH5+f359ho+XnJuXko+NjJCTlZSZTCc4Oy4uPz06O0FAX2ZHSU5Vc1ZnbnOEeH+FhoWIgUtSbIOEjpWcloiCgYKEhoqHhI2WlJWaTyk3Ny8tPDg4QUBAa1VJS1FyYGNscoN5eYGAf4SEUmiSTY2hnIqAdXJ3e36FiY2Rl5abmJaWUSo1Ni8wOjE1PzxDZkxLUFl7WmdwfH5gUUtXgYVaXHpbhpyDdGNVVlZteYiPjpGSkpWbm52eUis+ODAyNS00PkVNWmplU1ViY2xbUFZyTEpiXHU1VU5ZdGNNa2ZOimJrfGpCVWhxj5mcnaGiVikxOS8vLTBBWH2dpKWlnndNXnA+VY+kU4efb09gi5mOXEJUpptWpWlhg4E/XnJsTVBqeJOiVyoxOy8vLC9IkKWko6WdoqRmVW1IQHmlc6emcWCjZE+Ud0dspaJ2pH9pfGhCSqOgV02DaU+ZWCswOjAwLjY9YqCjpJhMU6JzUldQQHClpaV2UHqJVGh/TUB6pqWdo45LX3BtUZujaWuheG6dWC0xOi8vMTA9SE+DpKRSVZxiYn2aiVqepoZNYHudcIxwi1lppqGkpHN1bJ6Yem6jdHWhYH6SUysyOS8uMTI7Qj5ZpKZxdYVVnlugi3d9pKSYb1Sap6Wnll2DoW2ji1OfZVxtlV2hkJGbTI6HTCwxOS8xMzI1NEVHiqOkekl7oGRUjIJ7cWeRpnlRcHhfR0+llU92cVGnmIqgf3J9o6F4XYqVUiswPTAwMzQ4OWc7Z6SfTzx4pKKipGeKc0BGZI6bdU5qRk97ZkdJcl2IpqaRU5pqoqFgb4CFUCozQTEzNDQ4Q3JHRpWmaT9Kkaakc0yicmluQkBhbV+QY1NJRjs2XJNZWldFeptlpJ9Ng4KFUiw0OjEzMzE5RHNeOGulekk3P1NIUERVSm+ioHU7Pld9dX2IdGI9O0hKRFM4XGxho3xVc3N7VS0xPDExMzMwP3BsOUOcj0d1aWSFenJ0jaWlpJyPWl5wcHB0amlkV0Y5OUw7OjZZnV5HVGFuTS00ODAyMjMuOG5kRjpORkp8kpGVqqWeoauonYl5Y2JocHNsV0dCQjs4NjY6OTQ7RUZ4kl1iSiwyOTExMTcvNWVdSjtTU2KAkJitoqWts6+dlYZ5cXd6aFZJQz46NzkzNzo9OTQ1PDw+SUpQQy4wPTAwMToxNVpXSldvVl2Hlq6osravqaWmqKuqrKmdi3FZRjk4ODs6QD06NTc2Pj5CP0RFOCwzQTAwNTcwM1FPSFtsVlqHqre2q6yysK+yrq2mm5edn6Sfh2VNPkRKSUdGRD02ODs2OzU1NDE0PDAwNTcvNE1TRFhrUWugurGpra+2saiGaE1KTlVeaHaKnaGHXlBKSkVFRUZGR0A7OT49Ni83Ni8vNDUvNmROQFNlaoq7sqqwtLSvhFNHQkJFR0tUWmFlbYyfl2pOSUVDREVDRD5APDs/NS43Oi4wNTMxUVpDPk94ga+zsa2ztadmTEhDQUFBRUlQWWxvZ2J8nZ5wTUNFQkRAPkFCQT48NC8zPy0tMzQ+fEFAR0WclLKssq+zo2FTS0Q+PUA/QUVLXYSNcWRmd5+hb0pHRUdGRUVCPz8/My83PC0tMTVockFEb1SbtLC0tbSpcXFfOkCHmXpKPkNHT2iDc2FiYX2mpGRNSEhKSEhAPD5ANi43OiopMDeSe0pjZ2+ms7Syta+DdXxAGDtkncOWRUFESVFcYV5ZXF+Iq6ddSEhIREE7Pj48Ny84OisrLEGbimOBYHWss6+wtZ5lb1QTJFo8IGajUEJFSEtQVFZWVVdjnLCfYT9BPz8/PT8+NC8zPyorKj+YlYOPaIKusqmxrnxRQiQ6sLCgRBsxf3BjTUBMVFVUUlJTgKqpbXBDPD5CQ0I/My81QisqLTuWl5eQeYSqsamzp01ytVOUs6p5YRYltcTEwbOHYEtRU1BOY6GvflJjOjg8QUA/NC82PSsrLS+Ok5ySj4Oos6mylm/DwEKaqJdkVRgbb6a6xMXEw7eEU05NUpKwpHJJVzIxNzs9Ny81Oi4sKyp/iJOTm4istq2xkk6SmR5Lh29kFhdNb3NxZoKLj7zEvotRSoqvr5FyR1UxLzM2MzA0QisrLCdbg3yJkZ2ptLKyh5mrm1kOICIVEyxteIWOnKetsIyFhb22WoKtsp6GYk9TNTExMS81QCsrKSI2eGBugJ2rsbewq7OqmoRTHBAVPG54g5CWoKausbS1sX6BhHutsqqJaVVkPi4wMjE2PioqKCYrX01SZ5GrqbiyqLGlo5x/bmhucnaBjJWdpquvsLKysqyMQHursq6fdmVmXzEwMC81PCsoJyclNlk6VXWkprWzpq2gr7mVenN2eX+Gj5mkrrq6trKyrqiOWH6rsK2jiHtufDoyMi84NyooKCYlMURFOHKSpbKznaufqb2efHZ4f4WHkJumucDAubOxraeRYIasr6iikJSDhVc7NTJDPyooKCclMDFDO0SGlq+zoKGZlqKOfHh6gIWHkJunusC/urSyr6eTY5WusauPmJ+YjWk5NTM1NysrKSYmKzEvQERci6qtqZSSjIN7d3Z4foKHkJylr7u5trWzr6iIbZ6wsq2EmJaamXo4NTI0PCsoKCssKjAzID1jXaOrrZWOhnt1dnJ3en6Bi5iiqa+ytLSyr6Vugaeur6mGlIKInIM3NTIxPCsqKykrLS8xIh86a4qiraCHhHhxcW5yeXp+h5SfqK2wsrKuqZJqmayusaB5jnJomXw4NTEzNCoqLCgtLy4wJiUjLWufpamRgHhuamttdHl8h5Oepaqtra6pnHKGqK6ssqdch1lQjWk1MTI1OSsqKyouLi8vLS8nJCNakKqniHRrZGNmb3R6g46ZoKWpqKSZdHegqqeps51Fck5IiEs6My41MykrMiowLy4vLSwzICAkS22dooNmX1xgaHBzfoiTm52en5FvdJuqoZisrXI+S0tOeTM8NzE0NCstNCwqLS0wLyo1KB8cITtbj6CFY1FUXGRrdnyFjIyLfWl9maurpauoqTk2PkloRTM9NTIzNCotNzAoLi4tLCsmMSAeHSEsSH6XiXFVUFFYYWhucGhico6go6mpsa2hijY2PVZQODg3NDIzOS0uOjIvJS8qKisnKTAfHR0iLjJeh5KCeGtfXV1faXuPnqWfnKWxq5qEbDo4Qlc2ODg4NTIyNiorQi8wLCgqKywsKyotHx0hJCorPF54gYiOiImOmqGkn5mXo7OllplSaTg5QlQ8Nzg5NTE1OCsrTTMuKygrKiwqLCgpKB4gICIlJTA2OUVgcn6NkJmak5+sq56VmnRLbDs4Slw9Njg6NTFANykuVTgxLiQlJiQpKS0lJCMlKSQiJCQpKCM7XHFwgZmdpqadnZebgEdCbzk6WVs8Njg5ODI1NyksY0xfgS4zJyQkJSQpICQgLDkpJCgsNkRSZGl7kaGbnJeSl5mYUDw5OT4zV1U7ODk2NDEzNSkrcl9LPjZzaCwiIyIhIx0gKDhBNTxPWVpLXHqMl5qXlH9zkJFnSDhPiFswTlo5Ojo4NS8zMygqdnNdSDeRgzxGMCYoMSUkIj9dZ2BaV00mJFmVmZNFMjgyVTIzLjJHloU6QFg4OTk4MzAxNCYte3ltTFmThFeRNioyOmdhKiA8NEFIXVQ9SjAtZYo6jF02bIuATC09iZlVL046Nzg1MS8yMSYphHd3RHaShmBoTIuSgztrMC86VzQlY0hGiXhOMC46lE14l5qWjTI2bpl5OTY4ODUyMC4xLiMoiXxzOJCTh288kYeAkV9TO0ZVlGQmMT5AO16Qe085j0CVZVqFlzk7eZmXTTQ0NTMvMC4yLyIlhYlfWpJyjHNYdzw6fF5cZXNfkEVTiZKSjExahZSCj0WBalRjf0B+XJGYdjw4Ny8vMC8wLiIld3tKcpE9jIJHeZBTfD2GkI+DdzdpgWOEeYg6O1WRlE1tk3N8RmpnPXOXlUk8OzAvLi4tLSEijH85ioQ3gJBOTGtYP1SPjo2PijUzOHdKRZE3QniTlIE6SEE7PYpdPluVlntlPDUvLS0xLyElkmxCZloybo9hK0ZSX0ONgXaOfDE4fEpOano5dpOMg4kxMUpKOYWKZ3WUlZWTVDMvLy0xKR8ikIpsWD4xRF1pMFB7eDiHa1+PZTZGdYmEc0BGiI9QdI48NEpSPlSLkpGTlJN+VTUuLCwuLSAhjpKTj4qFaVlDLFR6eDd3WkNcSiplQDw5MFJURlw0ZGdIMEtTbDxKXnNsY0s8Ly0tLCwuKB0ii4qOk4yJh4N/fn52dUY6O0hYV22CYT5QM2BkSDEvOEtMXFdYZEc2Oz1BMScpLCwuLCstJhwhiH+DioeFgIGChIWHhIJ9e3yCfYBGTYM+U25sa2BbbGFhW01lSjk0MUdFJCYoKi4tLCwtKxwfhIB3en+AfHt5eHl6fHdxdnh6fId+PUFLbW1ubGFsYlxaTk9bNiwsNFEzKSgqKS8wLSwsJxsgf4B8dnN6d3Rwb3BvcHh4dnqCfnJqVURpam1uZ2hoXlZJN1U2LiwqO0kqKCkqKy0vLC4tKBoeeIB/fXNtc3Nxbm9ucnuAe3VkXl9eWltkampnZV9RST80REIuLCgrRTsoKCkpKy8wKSsqLhwaPUZKTE5ITFBSUVFOS0dBQkZQVlFKS0tTU1JOSj48NzItRykoIyApQikkJigoLS4rKiosPRsZGBgaGRcYGxkYGBoaGBoZGBcaGhobHhsbGxsbGhoZGxwcGx8gHyAiIiMlJSYmKSkoKCgrMR0aGBgZGRoZGhgXGxsXGRcYGBkYGBgaGhwbGhkZGhoaGhobHB8gICEiIiMjJCQlJiUmJyc2IjkmICclICEgGyAaGRwbHBseHRwdIiQfJx8fHhwjIyUmJyYiJSMjICQmJiQtJiUlKCwtOjs2Hx8iJCIgJiAgHhsdJCEkIScoJSYiIyQfJSMiICQsIx8sMTMxMCkmJScoKiwoLSouLiotLS0y"), c => c.charCodeAt(0));
const WIDTH = 900, HEIGHT = Math.round(WIDTH / ASPECT), MM2 = 63 * 88 / (WIDTH * HEIGHT);

/** Raster 90 × 126: Hier hat die Rückseite gedruckte Linien, dort lassen sich keine Flecken erkennen. */
const LINES = Uint8Array.from(atob("//////////////////////////////8fwB8AAA8A4HAA/xcAPwAAAACAAwD8//////wffAC4b/j//////3/8w+H/8f////////kHh/PP8/z/////85/v///Pc///f//Df/7//z8P/P///YN//P///zz//f/7h//+////8/z3//8f/v//+//P8/P////7/3/D/z/P/////////////7z///////////838/7//////////8/N+///////////fzfP/////////////zz8w///////////8/yD/////5/////P8w//////f/7//z/P//z/////uf///7z/8/9///8//v//8/6f///9///////Pg//+/////////z8P/vv//////////zzw////////////8+D///////////vPg///////////5z8P//////////+f/zz8/////////3/+8/D////////////P4////z/+/////z/v//////j///////z/////////////8/3////////////v//////////v//7///////////////36+////////////83n///////9////P///////////B/z///////////wf8//z/////x+H/B8D/8////+8Dhv+/Hf/P8///nwMM/v/39T/v///fHzD4/9/XBvz///9/PuD/fwCA8///////n3/+ARDO/////f9//PEPwD3////D///Bh/+B9/z//7D//wcO/j//8/7/w/7/PwDw//3P+//n////BwD//w/v////////Afj/H7z///////8/4P9v9/7////////H/z/c+////////////3Dv////////////wfz///////////938//////////////N+//////v/////3Pv/f/+/j8A////j73z///xfwCA//8/9ob/////AAD4///MG////3sAAID//jMv////zwEAALz5zzz8//9/BwAA8Pf/9/z///8dAADg3//f+////wcAAICP/3/v////DwAAAD7+/739//87AAAAfPj/8////w8MAADw+f/P////PzAAAMDn/z/v3///AgAAgJ///3x///9vAAAAfv7/8//8/78BAAD8+f/N/+D//wEAAPj//zfv//7/DwAA8P//f73/+///AADg////9f/v//8/AOD////P/4f/+/8D8P///z//P/7P/3/4//z///3//Q/+/////5//////P/D/////f/7v////x///////+D////+////////j//z//////////7//8//////////////A////////////fzD/////////////zfz///////////838P///////////9/A+////////////wHv////////////x/z///////////9n8////////////5/N/7//////////fwD/f/7/////////A/z/+f////////8P8P//////////vx/A/////////////wH////////////3//z//////////9//8////+////////7P////3/n/v///+z//////5//////Pf/z///+//////z/88v////////////DL////////////9S/v////////////v7z//+////////8/8P7//////////x/A////////////Dw7/H/z/n/////8/+Pz/8P///+f//3/g8/wH/P//j3///wHPc3////9//v75A37P///////9+4cP+D3////////nHx/w9+z///////9/fODfM///////D//hgT//4H14//+f+YYD/PwBAGDsAwwGGwAA+AcAx/EHcPgNAADw///////////zh////////////88f/g8="), c => c.charCodeAt(0));
const printedBack = (u, v) => { const i = Math.min(125, v * 125.7 | 0) * 90 + Math.min(89, u * 90 | 0); return LINES[i >> 3] >> (i & 7) & 1; };

function shrink({ data, width, height }, target) {
  const n = Math.max(1, Math.max(width, height) / target), w = Math.floor(width / n), h = Math.floor(height / n), out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0, o = 0; y < h; y++) {
    const y0 = Math.floor(y * n), y1 = Math.max(y0 + 1, Math.floor((y + 1) * n));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * n), x1 = Math.max(x0 + 1, Math.floor((x + 1) * n)), s = [0, 0, 0];
      for (let b = y0; b < y1; b++) for (let a = x0, p = (b * width + x0) * 4; a < x1; a++, p += 4) { s[0] += data[p]; s[1] += data[p + 1]; s[2] += data[p + 2]; }
      const c = (y1 - y0) * (x1 - x0);
      out[o++] = s[0] / c; out[o++] = s[1] / c; out[o++] = s[2] / c; out[o++] = 255;
    }
  }
  return { data: out, width: w, height: h, scale: width / w };
}
const median = a => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };

/** Kartenrand ist rundum einfarbig und hebt sich vom Untergrund ab. 0 bis 1. */
function framed(image, quad) {
  const H = homography(quad), ring = (d, n = 24) => {
    const c = []; for (let i = 0; i < n; i++) { const t = 0.08 + 0.84 * i / (n - 1); for (const [u, v] of [[t, d * ASPECT], [t, 1 - d * ASPECT], [d, t], [1 - d, t]]) {
      const z = H[6] * u + H[7] * v + 1, x = Math.round((H[0] * u + H[1] * v + H[2]) / z), y = Math.round((H[3] * u + H[4] * v + H[5]) / z);
      if (x >= 0 && y >= 0 && x < image.width && y < image.height) { const p = (y * image.width + x) * 4, r = image.data[p], g = image.data[p + 1], b = image.data[p + 2], s = r + g + b + 30; c.push([r / s, g / s, b / s, s / 795]); }
    } } return c; };
  const inside = ring(0.025), outside = ring(-0.03);
  if (outside.length < 40) return 0;
  const m = [0, 1, 2, 3].map(k => median(inside.map(c => c[k]))), far = (c, x) => Math.hypot((c[0] - x[0]) * 3, (c[1] - x[1]) * 3, (c[2] - x[2]) * 3, (c[3] - x[3]) * 0.7);
  return inside.filter(c => far(c, m) < 0.2).length / inside.length * 0.6 + outside.filter(c => far(c, m) > 0.2).length / outside.length * 0.4;
}

/** Sucht die Karte irgendwo im Foto, hochkant oder quer. @returns {{quad, support}|null} Ecken in Fotopixeln, oben links zuerst. Ohne Originalbild wird die Rückseite gesucht. */
export function locate(photo, reference = null) {
  const small = shrink(photo, 420), { width: W, height: H } = small, all = [];
  const turned = { width: H, height: W, data: new Uint8ClampedArray(W * H * 4) };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let k = 0, p = (y * W + x) * 4, q = ((W - 1 - x) * H + y) * 4; k < 4; k++) turned.data[q + k] = small.data[p + k];
  for (const image of [small, turned]) for (let w = image.width * 0.96; w > 95; w *= 0.88) {
    const h = w / ASPECT, step = w * 0.17;
    if (h > image.height * 1.02) continue;
    for (let y = 0; y <= image.height - h + step; y += step) for (let x = 0; x <= image.width - w + step; x += step) {
      const c = findCard(image, { x: Math.min(x, image.width - w), y: Math.min(y, Math.max(0, image.height - h)), w, h });
      if (c) all.push({ ...c, turned: image === turned, frame: framed(image, c.quad) });
    }
  }
  // Viele Rechtecke kommen infrage, auch gedruckte Rahmen. Es zählt das, dessen Inhalt zum Originalbild passt.
  const wanted = reference ? gray(warp(reference, homography([[0, 0], [reference.width, 0], [reference.width, reference.height], [0, reference.height]]), FULL, TW, TH)) : BACK, tried = [];
  let best = null;
  for (const c of all) c.rate = c.support + 1.5 * c.frame;
  for (const c of all.sort((a, b) => b.rate - a.rate)) {
    if (tried.length >= 90) break;
    if (tried.some(t => t.turned === c.turned && t.quad.every((p, i) => Math.hypot(p[0] - c.quad[i][0], p[1] - c.quad[i][1]) < 2.5))) continue;
    tried.push(c);
    const image = c.turned ? turned : small, look = quad => alike(gray(warp(image, homography(quad), FULL, TW, TH)), TW, 1, 1, wanted, TW, 1, 1, TW - 2, TH - 2), [a, b, d, e] = c.quad;
    for (const quad of [c.quad, [d, e, a, b]]) { const match = look(quad), score = match + 0.1 * c.rate; if (!best || score > best.score) best = { ...c, quad, match, score }; }
  }
  if (!best || best.match < 0.55) return null;
  // Feinlage: jede Ecke einzeln verschieben, bis Foto und Vorlage am besten übereinanderliegen
  const image = best.turned ? turned : small, side = Math.hypot(best.quad[1][0] - best.quad[0][0], best.quad[1][1] - best.quad[0][1]), look = q => alike(gray(warp(image, homography(q), FULL, TW, TH)), TW, 1, 1, wanted, TW, 1, 1, TW - 2, TH - 2);
  const groups = [[0, 1, 2, 3], [0, 1], [1, 2], [2, 3], [3, 0], [0], [1], [2], [3]];
  for (const step of [0.03, 0.015, 0.007]) for (let again = 0; again < 3; again++) { const before = best.match; for (const g of groups) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = best.quad.map(([x, y], i) => g.includes(i) ? [x + dx * step * side, y + dy * step * side] : [x, y]), m = look(q); if (m > best.match) { best.match = m; best.quad = q; } } if (best.match - before < 0.002) break; }
  const quad = best.quad.map(([x, y]) => (best.turned ? [W - 1 - y, x] : [x, y]).map(v => (v + 0.5) * small.scale - 0.5));
  return { quad, support: best.support, match: best.match };
}

/** Legt die vier Kanten in voller Auflösung genau an die äußere Kartenkante. */
function refine(photo, quad, M = 0.035, into = 0.0315) {
  const W = 720, H = Math.round(W / ASPECT * (1 + 2 * M * ASPECT) / (1 + 2 * M)), mv = M * ASPECT, box = [-M, -mv, 1 + M, 1 + mv], { data } = warp(photo, homography(quad), box, W, H);
  const N = 120, deep = Math.round(W * (M + into) / (1 + 2 * M)), at = [(i, t) => [t, i * H], (i, t) => [i * W, t], (i, t) => [W - 1 - t, i * H], (i, t) => [i * W, H - 1 - t]]; // links, oben, rechts, unten
  const sides = at.map(place => {
    const rows = [], seen = [];
    for (let k = 0; k < N; k++) {
      const i = 0.1 + 0.8 * k / (N - 1), v = [];
      for (let t = 0; t < deep + 2; t++) { const [x, y] = place(i, t), p = (Math.min(H - 1, Math.round(y)) * W + Math.min(W - 1, Math.round(x))) * 4; v.push([data[p], data[p + 1], data[p + 2]]); }
      seen.push(v); rows.push(v.map((_, t) => t < 2 || t > deep - 1 ? 0 : [0, 1, 2].reduce((s, c) => s + Math.abs(v[t + 1][c] + v[t][c] - v[t - 1][c] - v[t - 2][c]), 0) / 2));
    }
    // Direkt innerhalb der Kante muss Kartenrand liegen: seine Farbe oder abgeriebenes Weiß, nicht der Untergrund.
    const inner = seen.map(v => v[deep]), ink = [0, 1, 2].map(c => median(inner.map(v => v[c]))), bright = Math.max(...ink), pure = paleness(...ink), tone = v => { const n = v[0] + v[1] + v[2] + 30, m = ink[0] + ink[1] + ink[2] + 30; return Math.hypot(v[0] / n - ink[0] / m, v[1] / n - ink[1] / m, v[2] / n - ink[2] / m); };
    const belongs = v => (tone(v) < 0.07 && Math.max(...v) > bright * 0.62) || (paleness(...v) > Math.min(0.85, pure + 0.12) && Math.max(...v) > bright * 0.75);
    const lines = [];
    for (let a = 2; a < deep - 1; a += 0.5) for (let b = Math.max(2, a - 8); b <= Math.min(deep - 2, a + 8); b += 0.5) {
      let hits = 0, card = 0; for (let k = 0; k < N; k++) { const t = Math.round(a + (b - a) * k / (N - 1)); if ([t + 2, (t + deep) >> 1, (t + 3 * deep) >> 2].every(d => belongs(seen[k][Math.min(deep, d)]))) card++; if (Math.max(rows[k][t - 1], rows[k][t], rows[k][t + 1]) > 34) hits++; }
      if (card > N * 0.8) lines.push({ a, b, hits: hits / N });
    }
    const top = lines.reduce((m, l) => Math.max(m, l.hits), 0);
    // Die äußerste deutliche Kante zählt: Weiter innen kann noch der Übergang von abgeriebenem Weiß zur Randfarbe liegen.
    const good = lines.filter(l => l.hits >= top - 0.06).sort((p, q) => p.a + p.b - q.a - q.b), near = good.filter(l => l.a + l.b < good[0].a + good[0].b + 2.5).sort((p, q) => q.hits - p.hits)[0];
    return top < 0.5 ? null : near;
  });
  if (sides.some(s => !s)) return null;
  const sure = Math.min(...sides.map(s => s.hits)); // wie durchgehend die schwächste Kante zu sehen ist
  const line = ({ a, b }, k) => { const p = i => { const [x, y] = at[k](i, a + (b - a) * (i - 0.1) / 0.8); return [x, y]; }; return [p(0.1), p(0.9)]; };
  const cross = ([p, q], [r, s]) => { const d = (p[0] - q[0]) * (r[1] - s[1]) - (p[1] - q[1]) * (r[0] - s[0]), e = p[0] * q[1] - p[1] * q[0], f = r[0] * s[1] - r[1] * s[0]; return [(e * (r[0] - s[0]) - (p[0] - q[0]) * f) / d, (e * (r[1] - s[1]) - (p[1] - q[1]) * f) / d]; };
  const [l, t, r, b] = sides.map(line), Hm = homography(quad);
  const fine = [cross(l, t), cross(r, t), cross(r, b), cross(l, b)].map(([x, y]) => { const u = box[0] + (box[2] - box[0]) * (x + 0.5) / W, v = box[1] + (box[3] - box[1]) * (y + 0.5) / H, z = Hm[6] * u + Hm[7] * v + 1; return [(Hm[0] * u + Hm[1] * v + Hm[2]) / z, (Hm[3] * u + Hm[4] * v + Hm[5]) / z]; });
  return Object.assign(fine, { sure });
}

const paleness = (r, g, b) => (Math.min(r, g, b) + 8) / (Math.max(r, g, b) + 8);

/** Kleinster (low) oder größter Wert in der Umgebung, damit kleine Ungenauigkeiten beim Übereinanderlegen nicht als Schaden zählen. */
export function around(a, w, h, r, low) {
  const pick = low ? Math.min : Math.max, n = 2 * r + 1, c = new Float32Array(a.length), size = Math.max(w, h) + 2 * r, line = new Float32Array(size), L = new Float32Array(size), R = new Float32Array(size), none = low ? Infinity : -Infinity;
  const run = (from, to, start, step, length) => { // Verfahren von van Herk: Aufwand unabhängig von r
    const m = length + 2 * r; line.fill(none, 0, m); for (let i = 0; i < length; i++) line[i + r] = from[start + i * step];
    for (let i = 0; i < m; i++) L[i] = i % n ? pick(L[i - 1], line[i]) : line[i];
    for (let i = m - 1; i >= 0; i--) R[i] = i === m - 1 || (i + 1) % n === 0 ? line[i] : pick(R[i + 1], line[i]);
    for (let i = 0; i < length; i++) to[start + i * step] = pick(R[i], L[i + 2 * r]);
  };
  const b = new Float32Array(a.length);
  for (let y = 0; y < h; y++) run(a, b, y * w, 1, w);
  for (let x = 0; x < w; x++) run(b, c, x, w, h);
  return c;
}
const times = (A, B) => { const a = [...A, 1], b = [...B, 1], c = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) c.push(a[i * 3] * b[j] + a[i * 3 + 1] * b[j + 3] + a[i * 3 + 2] * b[j + 6]); return c.slice(0, 8).map(v => v / c[8]); };
const inverse = ([a, b, c, d, e, f, g, h]) => { const m = [e - f * h, c * h - b, b * f - c * e, f * g - d, a - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d]; return m.slice(0, 8).map(v => v / m[8]); };

/** Verbessert die Lage mit vielen einzelnen Bildstellen: Die Ecken des Originalbildes, übertragen ins Foto. */
export function settle(photo, quad, reference) {
  const s = 1 + 2 * EDGE, H = homography(quad), put = (m, x, y) => { const z = m[6] * x + m[7] * y + 1; return [(m[0] * x + m[1] * y + m[2]) / z, (m[3] * x + m[4] * y + m[5]) / z]; };
  const found = align(warp(photo, H, [-EDGE, -EDGE, 1 + EDGE, 1 + EDGE], ...CROP), reference);
  return found && [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => { const [x, y] = put(found.M, u, v); return put(H, x / CROP[0] * s - EDGE, y / CROP[1] * s - EDGE); });
}

/** Legt das Originalbild genau über das entzerrte Foto. */
function overlay(photo, quad, reference) {
  const s = 1 + 2 * EDGE, crop = warp(photo, homography(quad), [-EDGE, -EDGE, 1 + EDGE, 1 + EDGE], ...CROP), found = align(crop, reference);
  if (!found) return null;
  const toCrop = [CROP[0] / s, 0, EDGE / s * CROP[0], 0, CROP[1] / s, EDGE / s * CROP[1], 0, 0], toReference = times(inverse(found.M), toCrop);
  const lie = alike(gray(found.card), 360, 12, 12, found.target, 360, 12, 12, 336, 480, 2);
  return { lie, ...warp(reference, times([reference.width, 0, 0, 0, reference.height, 0, 0, 0], toReference), FULL, WIDTH, HEIGHT) };
}

/** Kleine Stellen, die dunkler (dark) oder heller als ihre Umgebung sind. */
function specks(g, dark, r = 13) {
  const wide = around(around(g, WIDTH, HEIGHT, r, !dark), WIDTH, HEIGHT, r, dark); // füllt alles, was schmaler als 2r ist
  return g.map((v, i) => dark ? wide[i] - v : v - wide[i]);
}

/** Flecken, Punkte und Abrieb auf der Fläche. Was auf dem Originalbild an dieser Stelle gedruckt ist, zählt nicht.
 *  @param text false: Schrift in anderer Sprache, dort wird nicht gesucht @returns 1 = helle Stelle, 3 = dunkler Fleck */
function spots(image, original, text, shiny, metal) {
  const n = WIDTH * HEIGHT, g = boxes(gray(image), WIDTH, HEIGHT, 1), light = boxes(boxes(g, WIDTH, HEIGHT, 40), WIDTH, HEIGHT, 40), out = new Uint8Array(n);
  const o = original && boxes(gray(original), WIDTH, HEIGHT, 1);
  for (const dark of shiny ? [true] : [true, false]) {
    const own = specks(g, dark), art = o ? around(specks(o, dark), WIDTH, HEIGHT, 9, false) : null, limit = i => Math.max(dark ? 15 : 20, light[i] * (dark ? 0.15 : 0.26)), seen = new Uint8Array(n);
    for (let i = 0; i < n; i++) if (!seen[i] && own[i] > limit(i)) {
      const todo = [i], blob = []; seen[i] = 1; let print = 0, peak = 0, x0 = WIDTH, x1 = 0, y0 = HEIGHT, y1 = 0;
      for (let j; (j = todo.pop()) != null;) {
        blob.push(j); const x = j % WIDTH, y = j / WIDTH | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        if (art ? art[j] > 12 : printedBack(x / WIDTH, y / HEIGHT)) print++;
        peak = Math.max(peak, own[j] / limit(j));
        for (const k of [j - 1, j + 1, j - WIDTH, j + WIDTH]) if (k >= 0 && k < n && !seen[k] && own[k] > limit(k) * 0.6) { seen[k] = 1; todo.push(k); }
      }
      const u = (x0 + x1) / 2 / WIDTH, v = (y0 + y1) / 2 / HEIGHT, rim = Math.min(x0, y0, WIDTH - 1 - x1, HEIGHT - 1 - y1) < 11;
      if (Math.min(x1 - x0, y1 - y0) < 3 && Math.max(x1 - x0, y1 - y0) > 9 || (Math.max(x1 - x0, y1 - y0) > 9 && blob.length < 0.4 * (x1 - x0 + 1) * (y1 - y0 + 1))) continue; // waagerechte und senkrechte Striche entstehen beim Rechnen
      if (peak < 1.5 && o && (metal || blob.length > 150) || rim || blob.length < 10 || blob.length > 1500 || print > blob.length * 0.1) continue;
      if (!text && !(u < 0.045 || u > 0.955 || v < 0.03 || v > 0.97 || (v > 0.14 && v < 0.5 && u > 0.13 && u < 0.87))) continue;
      for (const j of blob) out[j] = dark ? 3 : 1;
    }
  }
  return out;
}

/** Nimmt den Farbstich der Lampe heraus: Unter warmem Licht sähe weißes Papier sonst gelb aus. Maßstab ist das Originalbild. */
export function balance(data, original) {
  const ratios = [[], [], []];
  for (let p = 0; p < data.length; p += 4 * 37) if (Math.min(original[p], original[p + 1], original[p + 2]) > 90 && Math.max(data[p], data[p + 1], data[p + 2]) < 245) for (let k = 0; k < 3; k++) ratios[k].push(data[p + k] / original[p + k]);
  if (ratios[0].length < 300) return;
  const m = ratios.map(median), low = Math.min(...m); // nur abdunkeln, damit nichts überstrahlt
  const gain = m.map(v => Math.max(0.5, low / v));
  for (let p = 0; p < data.length; p += 4) for (let k = 0; k < 3; k++) data[p + k] *= gain[k];
}

/** Misst eine Kartenseite. Vorderseite mit Originalbild, Rückseite ohne.
 *  @param text Original in derselben Sprache? @param shiny Holo oder Reverse: helle Punkte können Glanz sein @param framed Rand rundum gleich breit gedruckt?
 *  @returns {{problem}|{image, mask, measurable, lost, chip, edges, corners, dirt, centering}} Flächen in mm²; mask: 1 und 2 = Farbe fehlt, 3 = Fleck, 4 = helle Stelle */
export function inspect(photo, reference = null, { text = true, shiny = false, framed: even = true } = {}) {
  const found = locate(photo, reference); if (!found) return { problem: "suche" };
  const rough = reference ? settle(photo, found.quad, reference) : found.quad;
  if (!rough) return { problem: "suche" };
  const quad = reference ? refine(photo, rough, 0.07, 0.016) : refine(photo, rough);
  if (!quad) return { problem: "kante" };
  const H9 = homography(quad), W = WIDTH, H = HEIGHT, image = warp(photo, H9, FULL, W, H), data = new Uint8ClampedArray(image.data);
  if (Math.hypot(quad[1][0] - quad[0][0], quad[1][1] - quad[0][1]) < 550) return { problem: "klein" };
  const color = (x, y) => { const p = (y * W + x) * 4; return [data[p], data[p + 1], data[p + 2]]; };
  const per = (side, t, d) => side === 0 ? [d, t] : side === 1 ? [t, d] : side === 2 ? [W - 1 - d, t] : [t, H - 1 - d], long = side => side % 2 ? W : H;
  // Auf hellem Untergrund sind weiße Kanten nicht zu sehen.
  const around4 = warp(photo, H9, [-0.05, -0.05 * ASPECT, 1.05, 1 + 0.05 * ASPECT], 220, 304).data, ground = []; for (let k = 0; k < 220; k += 3) for (const y of [2, 301]) ground.push((y * 220 + k) * 4); for (let k = 0; k < 304; k += 3) for (const x of [2, 217]) ground.push((k * 220 + x) * 4);
  if (ground.filter(p => { const c = [around4[p], around4[p + 1], around4[p + 2]]; return paleness(...c) > 0.72 && Math.max(...c) > 150; }).length > ground.length * 0.4) return { problem: "untergrund" };
  const original = reference && overlay(photo, quad, reference);
  if (reference && !original) return { problem: "suche" };
  if (original) balance(data, original.data);
  // Randfarbe in einem schmalen Streifen etwas innerhalb der Kante, je Seite in Abschnitten: Das Licht ist nie überall gleich.
  const STEP = 60, base = [0, 1, 2, 3].map(side => { const n = Math.ceil(long(side) / STEP), all = []; for (let s = 0; s < n; s++) { const c = []; for (let t = Math.max(8, (s - 1) * STEP); t < Math.min(long(side) - 8, (s + 2) * STEP); t += 5) for (let d = 14; d < 28; d += 3) c.push(color(...per(side, t, d))); all.push([0, 1, 2].map(k => median(c.map(v => v[k])))); } return all; });
  const all = base.flat(), border = [0, 1, 2].map(k => median(all.map(c => c[k]))), [r, g, b] = border;
  const kind = b > r * 1.25 && b > g * 1.1 ? "blau" : r > b * 1.6 && g > b * 1.3 ? "gelb" : "andere";
  if (!reference && kind !== "blau") return { problem: "suche" };
  // Weißes Papier fällt nur auf einem kräftig gefärbten Rand auf, nicht auf silbernen Rändern oder Karten mit Bild bis zum Rand.
  const measurable = kind === "blau" ? !reference : kind === "gelb";
  const R = Math.round(W * 0.05), inside = (x, y) => { const cx = x < R ? R : x > W - 1 - R ? W - 1 - R : x, cy = y < R ? R : y > H - 1 - R ? H - 1 - R : y; return R - Math.hypot(x - cx, y - cy); }; // Abstand zur (abgerundeten) Kante
  const rim = reference ? 5 : 2; // Vorn leuchtet bei seitlichem Licht die helle Schnittkante der Karte, das ist kein Abrieb.
  const n = W * H, mask = new Uint8Array(n), band = Math.round(W * 0.032), edges = [], corners = [];
  let white = null, printed = null;
  if (original) { white = new Float32Array(n); for (let i = 0, p = 0; i < n; i++, p += 4) white[i] = paleness(original.data[p], original.data[p + 1], original.data[p + 2]); printed = around(white, W, H, 12, false); }
  // Spiegelung: überstrahlt, obwohl das Original dort nicht weiß ist
  let burnt = 0, seen = 0; for (let y = 6; y < H - 6; y += 3) for (let x = 6; x < W - 6; x += 3) { seen++; const p = (y * W + x) * 4; if (Math.min(image.data[p], image.data[p + 1], image.data[p + 2]) > 238 && (!printed || printed[y * W + x] < 0.75)) burnt++; }
  if (burnt > seen * 0.003) return { problem: "spiegelung" };

  if (measurable) {
    // Heller als der Rand und zugleich farblos: Hier fehlt die Farbe, das weiße Papier schaut heraus.
    const pale = (c, ink) => { const max = Math.max(...c), own = paleness(...ink); return (paleness(...c) - own) / (0.82 - own) > 0.5 && (kind === "blau" ? max > 105 && c[0] > ink[0] * 2 : max > Math.max(...ink) * 0.8); };
    for (let side = 0; side < 4; side++) for (let t = 0; t < long(side); t++) {
      const ink = base[side][Math.min(base[side].length - 1, t / STEP | 0)];
      for (let d = 0; d < band; d++) { const [x, y] = per(side, t, d), i = y * W + x; if (inside(x, y) < rim || (printed && printed[i] > 0.75 && d > 14)) continue; if (pale(color(x, y), ink)) mask[i] = 1; }
    }
    // Von dort weiterwachsen: Große Abrisse reichen bis ins Bild. Gedrucktes Weiß hält das Wachsen auf.
    const queue = []; for (let i = 0; i < n; i++) if (mask[i]) queue.push(i);
    const bright = Math.max(...border) * 0.9;
    if (reference) for (let i; (i = queue.pop()) != null;) { const x = i % W, y = i / W | 0, own = Math.min(...color(x, y)); for (const [a, b] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) { const k = b * W + a; if (a < 0 || b < 0 || a >= W || b >= H || mask[k] || paleness(...color(a, b)) - printed[k] < 0.12 || inside(a, b) < 2) continue; const c = color(a, b); if (Math.min(...c) > 0.86 * own && paleness(...c) > 0.8 && Math.max(...c) > bright) { mask[k] = 2; queue.push(k); } } }
    const zone = Math.round(W * 0.09);
    for (let side = 0; side < 4; side++) {
      let worn = 0, count = 0;
      for (let t = zone; t < long(side) - zone; t++) { let m = 0; for (let d = 0; d < band; d++) { const [x, y] = per(side, t, d); if (mask[y * W + x] === 1) m++; } count++; if (m >= 2) worn++; }
      edges.push(worn / count);
    }
    for (const [cx, cy] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { let m = 0, whole = 0; for (let y = 0; y < zone; y++) for (let x = 0; x < zone; x++) { const a = cx ? W - 1 - x : x, b = cy ? H - 1 - y : y; if (inside(a, b) < 2 || Math.min(x, y) >= band) continue; whole++; if (mask[b * W + a] === 1) m++; } corners.push(m / whole); }
  }
  const found2 = spots(image, original, text, shiny, kind === "andere"); let dirt = 0, light = 0;
  for (let i = 0; i < n; i++) if (found2[i] && !mask[i] && inside(i % W, i / W | 0) > 10) { mask[i] = found2[i] === 3 ? 3 : 4; if (found2[i] === 3) dirt++; else light++; }
  // Größter Abriss, der tiefer als eine normale Kantenspur reicht: Er wiegt schwerer als viele kleine Stellen.
  let lost = 0, chip = 0; const done = new Uint8Array(n), deep = W * 0.012;
  for (let i = 0; i < n; i++) if (mask[i] === 1 || mask[i] === 2) { lost++; if (done[i]) continue; const todo = [i]; done[i] = 1; let m = 0; for (let j; (j = todo.pop()) != null;) { const x = j % W, y = j / W | 0; if (Math.min(x, W - 1 - x, y, H - 1 - y) > deep) m++; for (const k of [j - 1, j + 1, j - W, j + W]) if (k >= 0 && k < n && !done[k] && (mask[k] === 1 || mask[k] === 2) && Math.abs(k % W - x) < 2) { done[k] = 1; todo.push(k); } } chip = Math.max(chip, m); }
  return { image, mask, measurable, edges, corners, lost: lost * MM2, chip: chip * MM2, dirt: dirt * MM2, light: light * MM2, centering: even && kind !== "andere" ? centering({ data }, base, per, long, STEP) : null };
}

export const GRADES = ["NM", "EX", "GD", "LP", "PL", "PO"];
const step = (value, limits) => limits.filter(l => value > l).length;
/** Worte statt Noten: Ein Handyfoto gibt keine Nachkommastellen her. @returns [Bereich, Befund][] */
export function findings(front, back, lines = null) {
  const sides = [front, back], area = v => v < 1 ? "unter 1 mm²" : `rund ${Math.round(v)} mm²`, most = pick => Math.max(0, ...sides.flatMap(pick)), missing = front.measurable ? "" : " (nur Rückseite messbar)";
  const edge = most(s => s.edges), corner = most(s => s.corners), chip = most(s => [s.chip]), dirt = front.dirt + back.dirt, light = front.light + back.light, percent = v => `${Math.round(v * 100)}/${100 - Math.round(v * 100)}`;
  const middle = front.centering, parts = [middle?.horizontal && `${percent(middle.horizontal)} links/rechts`, middle?.vertical && `${percent(middle.vertical)} oben/unten`].filter(Boolean);
  return [
    ["Kanten", (edge < 0.05 ? "Kaum weiße Stellen" : edge < 0.3 ? "Einige weiße Stellen" : "Viele weiße Stellen") + missing],
    ["Ecken", (corner < 0.05 ? "Kaum weiße Stellen" : corner < 0.2 ? "Leicht abgerieben" : "Stark abgerieben") + missing],
    ["Oberfläche", chip > 4 ? `Farbe abgerissen, ${area(chip)}` : "Kein größerer Abriss gefunden"],
    ["Knicke", !lines ? "Nicht geprüft" : lines.length ? `${lines.length === 1 ? "Eine Linie" : `${lines.length} Linien`}, ${lines.length > 1 ? "längste " : ""}rund ${Math.round(lines[0])} mm` : "Keine längere Linie gefunden"],
    ["Sauberkeit", dirt + light < 0.5 ? "Keine Flecken gefunden" : [dirt >= 0.25 && `Dunkle Flecken, ${area(dirt)}`, light >= 0.25 && `Helle Stellen, ${area(light)}`].filter(Boolean).join("\n") || "Wenige kleine Punkte"],
    ["Zentrierung", parts.length ? parts.join("\n") : "Bei dieser Karte nicht messbar"]
  ];
}

/** Schätzt aus beiden Seiten eine Spanne nach der Cardmarket-Skala. Die Grenzen sind an echten Karten eingestellt, aber nicht amtlich.
 *  Die bessere Stufe gilt, wenn man großzügig ist, die schlechtere, wenn man streng ist. Besser als „NM bis EX“ geht nicht, weil Fotos feine Kratzer nicht zeigen. */
export function grade(sides, lines = null) {
  const bend = lines?.length ? lines[0] > 30 ? 4 : 3 : 0;
  const level = Math.max(bend, ...sides.map(s => Math.max(step(s.lost, [1.5, 8, 30, 60, 110]), s.chip > 40 ? 5 : s.chip > 10 ? 4 : s.chip > 4 ? 3 : 0, step(s.dirt + s.light, [0.5, 2, 10]))));
  return level ? { best: GRADES[level - 1], worst: GRADES[level] } : { best: "NM", worst: "EX" };
}

/** Breite des Randes auf allen Seiten: Wo wechselt die Farbe vom Rand zum Druckbild? @returns {{horizontal, vertical}|null} Anteile der breiteren Seite, 0.5 = genau mittig */
function centering({ data }, base, per, long, STEP) {
  const width = side => {
    const steps = [];
    for (let t = long(side) * 0.15; t < long(side) * 0.85; t += 6) {
      const at = Math.round(t), ink = base[side][Math.min(base[side].length - 1, at / STEP | 0)], far = d => { const [x, y] = per(side, at, d), p = (y * WIDTH + x) * 4; return Math.abs(data[p] - ink[0]) + Math.abs(data[p + 1] - ink[1]) + Math.abs(data[p + 2] - ink[2]); };
      for (let d = 16; d < WIDTH * 0.13; d++) if (far(d) > 48 && far(d + 2) > 48 && far(d + 4) > 48) { steps.push(d); break; }
    }
    if (steps.length < 25) return null;
    const m = median(steps); return steps.filter(d => Math.abs(d - m) < 5).length > steps.length * 0.55 ? m : null;
  };
  const [l, t, r, b] = [0, 1, 2, 3].map(width), share = (a, b) => a == null || b == null ? null : Math.max(a, b) / (a + b);
  return { horizontal: share(l, r), vertical: share(t, b), widths: [l, t, r, b] };
}
