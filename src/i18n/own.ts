// The few texts that each version says in its own way (see host.ts).
/** Said by both. */
export type OwnKey = "settings.access" | "settings.general.about" | "updates.about"
  | "updates.confirmOpen" | "updates.finish" | "updates.noInstaller";
/** Only where host.shortcut or host.moveFirst exist. */
export type ExtraKey = "settings.qamShortcut" | "settings.moveFirst" | "settings.moveFirstAbout"
  | "settings.moveFirstButton" | "settings.movedFirst" | "settings.moveFirstFailed";
export type OwnTexts = Record<"es" | "en" | "de" | "fr" | "pt", Record<OwnKey, string> & Partial<Record<ExtraKey, string>>>;

export { texts } from "../decky/texts.ts";
