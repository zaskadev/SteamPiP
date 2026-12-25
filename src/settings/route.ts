// Which settings page is showing: none, the menu or one section. Only the
// interface's place; nothing is stored and closing the plugin resets it.
export const SECTIONS = ["general", "services", "accounts", "updates"] as const;
export type Section = (typeof SECTIONS)[number];
export type SettingsRoute = "closed" | "menu" | Section;

let route: SettingsRoute = "closed";
const listeners = new Set<() => void>();

export const settingsRoute = {
  get: (): SettingsRoute => route,
  set(next: SettingsRoute) {
    if (next === route) return;
    route = next;
    listeners.forEach((listener) => listener());
  },
  /** One step back: a section returns to the menu, the menu closes. */
  back() { settingsRoute.set(route === "menu" || route === "closed" ? "closed" : "menu"); },
  subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
};
