// What the panel shows (PiP or Music, Web or Mobile tab) survives closing and
// reopening the menu, like in the previous version. Kept in memory only.
import { useState } from "react";

export interface PanelMemory { mode: "pip" | "music"; tab: "web" | "mobile" }
let remembered: PanelMemory | null = null;

export function usePanelMemory(initialTab: PanelMemory["tab"]): [PanelMemory, (patch: Partial<PanelMemory>) => void] {
  const [memory, setMemory] = useState<PanelMemory>(() => remembered ?? { mode: "pip", tab: initialTab });
  const remember = (patch: Partial<PanelMemory>) => setMemory((previous) => (remembered = { ...previous, ...patch }));
  return [memory, remember];
}
