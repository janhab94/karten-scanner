// Hintergrundprozess der Zustandsprüfung. Eigener Prozess, damit der Scanner nicht auf die Messung warten muss.
import { inspect } from "./lib/condition.js";

onmessage = ({ data: { photo, reference, options } }) => {
  try {
    const r = inspect(photo, reference, options);
    postMessage(r, r.image ? [r.image.data.buffer, r.mask.buffer] : []);
  } catch (error) { postMessage({ problem: "fehler", message: String(error?.message ?? error) }); }
};
