// What the panel shows (PiP or Music, Web, Mobile or TV tab) survives closing and
// reopening the menu, like in the previous version. Kept in memory only.
import { useState } from "react";
import type { Variant } from "../services.ts";

export interface PanelMemory { mode: "pip" | "music"; tab: Variant }
let remembered: PanelMemory | null = null;

/** The tab the user last had in front: where a new site goes. */
export const currentTab = (): PanelMemory["tab"] => remembered?.tab ?? "web";

export function usePanelMemory(initialTab: PanelMemory["tab"]): [PanelMemory, (patch: Partial<PanelMemory>) => void] {
  const [memory, setMemory] = useState<PanelMemory>(() => remembered ?? { mode: "pip", tab: initialTab });
  const remember = (patch: Partial<PanelMemory>) => setMemory((previous) => (remembered = { ...previous, ...patch }));
  return [memory, remember];
}
