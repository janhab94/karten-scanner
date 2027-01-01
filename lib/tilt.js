// Große Karte in der Einzelansicht: Sie neigt sich mit dem Finger, und der Glanz wandert mit. Die Lage steht als --x und --y am Dialog, damit sie ein Neuzeichnen übersteht.
const REST = [0.34, 0.28], clamp = v => Math.min(1, Math.max(0, v));
/** Wo der Finger auf der Karte liegt, als Anteil von Breite und Höhe (0 bis 1) */
export const place = (x, y, box) => [clamp((x - box.left) / box.width), clamp((y - box.top) / box.height)];

export class Tilt {
  #at = REST; #run = 0; #from = null;
  constructor(dialog, card = ".large .case", calm = matchMedia("(prefers-reduced-motion: reduce)")) {
    this.dialog = dialog; this.calm = calm;
    dialog.addEventListener("pointerdown", e => {
      const hit = e.isPrimary && e.target.closest?.(card); if (!hit) return;
      // Die Maße vor dem Neigen: Die geneigte Karte ist schief und würde unter dem Finger zittern.
      const box = hit.parentElement.getBoundingClientRect(); this.#from = { id: e.pointerId, left: box.left + hit.offsetLeft - hit.parentElement.offsetLeft, top: box.top + hit.offsetTop - hit.parentElement.offsetTop, width: hit.offsetWidth, height: hit.offsetHeight };
      this.#move(...place(e.clientX, e.clientY, this.#from), 120);
    });
    dialog.addEventListener("pointermove", e => { if (this.#from?.id === e.pointerId) { cancelAnimationFrame(this.#run); this.#set(...place(e.clientX, e.clientY, this.#from)); } });
    for (const end of ["pointerup", "pointercancel"]) dialog.addEventListener(end, e => { if (this.#from?.id === e.pointerId) { this.#from = null; this.#move(...REST, 500); } });
    dialog.addEventListener("close", () => { cancelAnimationFrame(this.#run); this.#from = null; this.#set(...REST); });
  }
  /** Beim Öffnen wandert das Licht einmal über die Karte. */
  sweep() { if (this.calm.matches) return; this.#set(0.1, 0.2); this.#move(0.85, 0.6, 900, () => this.#move(...REST, 700)); }
  #set(x, y) { this.#at = [x, y]; this.dialog.style.setProperty("--x", x.toFixed(3)); this.dialog.style.setProperty("--y", y.toFixed(3)); }
  #move(x, y, time, done = null) {
    cancelAnimationFrame(this.#run); if (this.calm.matches) return this.#set(x, y);
    const [a, b] = this.#at, start = performance.now(), step = now => {
      const p = clamp((now - start) / time), e = p < 0.5 ? 2 * p * p : 1 - (2 - 2 * p) ** 2 / 2; this.#set(a + (x - a) * e, b + (y - b) * e);
      if (p < 1) this.#run = requestAnimationFrame(step); else done?.();
    };
    this.#run = requestAnimationFrame(step);
  }
}
