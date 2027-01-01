// The right stick, as Steam gives it to its own screens: the place of a mouse
// that keeps moving while the stick is held (some 500 times a second). What the
// page needs is how fast it goes: -1 to 1 each way, 0 at rest.
/* eslint-disable @typescript-eslint/no-explicit-any */
const POINTER = 47; // Steam's number for that mouse
const FULL = 4300; // how far it goes in a second with the stick all the way
const EVERY = 50;

export function watchRightStick(onMove: (x: number, y: number) => void): () => void {
  const input = (window as any).SteamClient?.Input;
  if (typeof input?.RegisterForControllerAnalogInputMessages !== "function") return () => {};
  const from = new Map<number, { x: number; y: number }>();
  let dx = 0, dy = 0, since = performance.now(), moving = false;
  const one = (pad: number, action: number, x: number, y: number) => {
    if (action !== POINTER) return;
    const was = from.get(pad);
    from.set(pad, { x, y });
    if (was && Math.abs(x - was.x) < 400 && Math.abs(y - was.y) < 400) { dx += x - was.x; dy += y - was.y; }
  };
  const registration = input.RegisterForControllerAnalogInputMessages((...message: any[]) => {
    if (typeof message[0] === "number") one(message[0], message[1], message[3], message[4]);
  });
  input.EnableControllerAnalogInputMessages?.(true);
  const timer = setInterval(() => {
    const now = performance.now(), k = 1000 / Math.max(10, now - since) / FULL;
    let x = dx * k, y = dy * k;
    dx = dy = 0; since = now;
    const size = Math.hypot(x, y);
    if (size > 1) { x /= size; y /= size; }
    if (size < 0.03) { if (moving) { moving = false; onMove(0, 0); } return; }
    moving = true;
    onMove(x, y);
  }, EVERY);
  return () => { clearInterval(timer); registration?.unregister?.(); input.EnableControllerAnalogInputMessages?.(false); };
}
