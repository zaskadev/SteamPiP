// Which keys of Steam's on-screen keyboard the PiP types itself.
const NAMED = new Set(["Backspace", "Tab", "Enter", "ArrowLeft", "ArrowRight"]);
/** Characters and the few named keys the backend knows; other Steam key names stay with Steam. */
export const typedByPip = (key: unknown): key is string =>
  typeof key === "string" && key.length > 0 && key.length <= 32 && (NAMED.has(key) || !/^[A-Z][A-Za-z0-9_]+$/.test(key));
