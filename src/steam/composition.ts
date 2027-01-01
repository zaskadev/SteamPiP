// During a game Steam only draws its own layer, and the PiP with it, while
// something asks for it. Steam counts the requests of each level; "notification"
// is the lowest one that is drawn, and it leaves the controls to the game.
//
// The request goes to Steam's store itself. Steam has a React hook for this, but
// since the client of December 2026 plugins can no longer find it.
const NOTIFICATION = 1;
/** Drawn too, and it takes the gamepad from the game, as Steam's own menus do. */
export const OVERLAY = 2;
const NAME = "SteamPiP";

interface CompositionStore {
  AddMinimumCompositionStateRequest(level: number, name: string): void;
  RemoveMinimumCompositionStateRequest(level: number, name: string): void;
}

/** Keeps Steam's layer over the game until the returned function is called. */
export function keepLayerOverGame(mainWindow: unknown, level = NOTIFICATION): () => void {
  const store = (mainWindow as { m_CompositionStateStore?: CompositionStore } | null | undefined)?.m_CompositionStateStore;
  if (typeof store?.AddMinimumCompositionStateRequest !== "function" ||
    typeof store.RemoveMinimumCompositionStateRequest !== "function") {
    console.error("[Steam PiP] Steam's composition store was not found: the PiP will not show over games");
    return () => undefined;
  }
  store.AddMinimumCompositionStateRequest(level, NAME);
  let released = false;
  return () => {
    if (released) return; // Steam counts: releasing twice would cancel somebody else's request
    released = true;
    store.RemoveMinimumCompositionStateRequest(level, NAME);
  };
}
