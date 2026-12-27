// Hintergrundprozess der Zustandsprüfung. Eigener Prozess, damit der Scanner nicht auf die Messung warten muss.
import { inspect } from "./lib/condition.js";
import { creases } from "./lib/creases.js";

onmessage = ({ data: { photo, second, reference, options } }) => {
  try {
    const r = second ? creases(photo, second, reference) : inspect(photo, reference, options);
    postMessage(r, r.image ? [r.image.data.buffer, r.mask.buffer] : []);
  } catch (error) { postMessage({ problem: "fehler", message: String(error?.message ?? error) }); }
};
