// After an update Decky keeps showing the panel of the copy it has just
// unloaded: it looks alive, but none of its buttons open anything.
interface DeckyPlugin { name?: string }
export interface DeckyState {
  publicState?: () => { activePlugin?: DeckyPlugin | null; plugins?: DeckyPlugin[] };
  setActivePlugin?: (name: string) => void;
}

/** Called while this copy loads: swaps the old copy's panel, if it is open, for this one's. Returns the stop. */
export function replaceOldPanel(state: DeckyState | undefined, name: string, every = 100, tries = 100): () => void {
  const old = state?.publicState?.().activePlugin;
  if (!state || old?.name !== name || typeof state.setActivePlugin !== "function") return () => {};
  // Decky lists this copy once it has finished loading.
  const timer = setInterval(() => {
    const { activePlugin, plugins } = state.publicState!();
    const listed = plugins?.find((plugin) => plugin.name === name);
    if (activePlugin === old && listed && listed !== old) state.setActivePlugin!(name);
    else if (activePlugin === old && --tries > 0) return;
    clearInterval(timer);
  }, every);
  return () => clearInterval(timer);
}
