// Direkte Verbindung zwischen iPhone und Notebook im selben WLAN. Kein fremder Server: Die Adressen tauschen beide über den privaten Speicher aus.
const PART = 15000, FULL = 1e6;
/** Große Texte gehen in Teilen: „+“ es folgt noch etwas, „=“ letzter Teil */
export function* parts(text) { for (let i = 0; i < text.length || !i; i += PART) yield (i + PART < text.length ? "+" : "=") + text.slice(i, i + PART); }
export function joiner(done) { let all = ""; return part => { all += part.slice(1); if (part[0] === "=") { const text = all; all = ""; done(text); } }; }

const gathered = pc => pc.iceGatheringState === "complete" ? null : new Promise(r => { const t = setTimeout(r, 3000); pc.addEventListener("icegatheringstatechange", () => { if (pc.iceGatheringState === "complete") { clearTimeout(t); r(); } }); });
const watch = (pc, closed) => pc.addEventListener("connectionstatechange", () => { if (["failed", "closed"].includes(pc.connectionState)) closed(); });

/** iPhone: bietet eine Verbindung an. @returns { sdp, accept(sdp), send(text), close(), open } */
export async function offer({ opened = () => {}, closed = () => {} } = {}) {
  const pc = new RTCPeerConnection(), channel = pc.createDataChannel("live"); let over = false;
  const end = () => { if (over) return; over = true; pc.close(); closed(); };
  channel.onopen = opened; channel.onclose = end; watch(pc, end);
  await pc.setLocalDescription(await pc.createOffer()); await gathered(pc);
  return {
    sdp: pc.localDescription.sdp, accept: sdp => pc.setRemoteDescription({ type: "answer", sdp }), close() { over = true; pc.close(); },
    get open() { return !over && channel.readyState === "open"; }, get full() { return channel.bufferedAmount > FULL; },
    send(text) { for (const p of parts(text)) channel.send(p); },
  };
}
/** Notebook: nimmt das Angebot an. @returns { sdp, close() } */
export async function answer(sdp, { text, opened = () => {}, closed = () => {} }) {
  const pc = new RTCPeerConnection(), take = joiner(text); let over = false;
  const end = () => { if (over) return; over = true; pc.close(); closed(); };
  pc.ondatachannel = ({ channel }) => { channel.onmessage = e => take(e.data); channel.onclose = end; if (channel.readyState === "open") opened(); else channel.onopen = opened; }; watch(pc, end);
  await pc.setRemoteDescription({ type: "offer", sdp }); await pc.setLocalDescription(await pc.createAnswer()); await gathered(pc);
  return { sdp: pc.localDescription.sdp, close() { over = true; pc.close(); } };
}
