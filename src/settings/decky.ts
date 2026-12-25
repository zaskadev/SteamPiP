// Steam PiP's place among Decky's plugins, saved the way Decky's own
// "reorder plugins" screen saves it.
import manifest from "../../plugin.json" with { type: "json" };

export const PLUGIN_NAME: string = manifest.name;

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function moveFirstInDecky(): Promise<boolean> {
  const backend = (window as any).DeckyBackend;
  const state = (window as any).DeckyPluginLoader?.deckyState;
  if (typeof backend?.call !== "function" || typeof state?.setPluginOrder !== "function") return false;
  try {
    const saved: unknown = await backend.call("utilities/settings/get", "pluginOrder", []);
    const installed: string[] = (state.publicState?.().plugins ?? []).map((plugin: { name?: unknown }) => plugin?.name);
    const known = [...(Array.isArray(saved) ? saved : []), ...installed]
      .filter((name): name is string => typeof name === "string" && name !== "" && name !== PLUGIN_NAME);
    const order = [PLUGIN_NAME, ...new Set(known)];
    await backend.call("utilities/settings/set", "pluginOrder", order);
    state.setPluginOrder(order);
    return true;
  } catch {
    return false;
  }
}
/* eslint-enable @typescript-eslint/no-explicit-any */
