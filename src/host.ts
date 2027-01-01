// The one door between what Steam PiP does and what puts it in Steam. The shared
// code asks here; Decky's answers are in decky/. The version without Decky
// brings its own instead of decky/host.ts when it is built.
import type { ReactNode } from "react";
import type { SettingsStore } from "./settings/store.ts";
import type { Release } from "./settings/updates.ts";

export interface OwnTab { title: null; icon: ReactNode; content: ReactNode }
/** The place on the rail, 1-based. */
export type Position = () => number | "last";

export interface Host {
  /** Puts the panel on the quick menu's rail. Returns the removal, or null when it cannot. */
  addTab(tab: OwnTab, position: Position): (() => void) | null;
  /** Turning the icon on the rail on and off; null when it is the only way in and always there. */
  shortcut: {
    available(): boolean;
    /** False when the change shows the next time the menu opens. */
    change(doc: Document, settings: SettingsStore, enabled: boolean): Promise<boolean>;
  } | null;
  /** Puts Steam PiP before the other plugins; null when there are none. */
  moveFirst: (() => Promise<boolean>) | null;
  /** Opens the quick menu on the panel. */
  openPanel(): void;
  /** Rejects when it cannot install it. */
  installUpdate(release: Release): Promise<void>;
  /** Called when the interface starts. Returns the stop. */
  started(): () => void;
}

export { host } from "./decky/host.ts";
