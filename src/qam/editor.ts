// The rail as it is now, read once when the position editor opens. Editing
// moves a copy of it (livePreview.ts), never Steam's own rail.
import { quickAccessMenuClasses } from "@decky/ui";
import { QAM_TAB_ID } from "./access.ts";

export interface RailItem { id: number }
export interface PositionDraft {
  rail: HTMLElement;
  tabs: HTMLElement[];
  own: number;
  position: number;
  items: RailItem[];
}

let openEditor: (() => void) | null = null;
export const closePositionEditor = () => openEditor?.();
export function registerPositionEditor(close: () => void): () => void {
  openEditor = close;
  return () => { if (openEditor === close) openEditor = null; };
}

const fiberOf = (node: Element): { key?: unknown; return?: unknown } | undefined => {
  const key = Object.keys(node).find((name) => name.startsWith("__reactFiber"));
  return key ? (node as unknown as Record<string, { key?: unknown; return?: unknown }>)[key] : undefined;
};

function isOwnTab(node: Element): boolean {
  let fiber = fiberOf(node) as { key?: unknown; return?: unknown } | undefined;
  for (let depth = 0; fiber && depth < 16; depth++, fiber = fiber.return as typeof fiber) {
    if (String(fiber.key) === String(QAM_TAB_ID)) return true;
  }
  return false;
}

/** Throws when the menu is closed or our tab is not on the rail. */
export function readQamPosition(doc: Document): PositionDraft {
  const { TabList, Tab } = quickAccessMenuClasses;
  const rail = TabList ? doc.querySelector<HTMLElement>("." + TabList) : null;
  const tabs = rail && Tab ? [...rail.querySelectorAll<HTMLElement>("." + Tab)] : [];
  const own = tabs.findIndex(isOwnTab);
  if (!rail || own < 0 || rail.getBoundingClientRect().width < 1) throw new Error("QAM closed");
  return { rail, tabs, own, position: own, items: tabs.map((_, id) => ({ id })) };
}

export function movePosition(draft: PositionDraft, position: number): PositionDraft {
  const next = Math.max(0, Math.min(draft.items.length - 1, position));
  if (next === draft.position) return draft;
  const items = draft.items.filter((item) => item.id !== draft.own);
  items.splice(next, 0, draft.items.find((item) => item.id === draft.own)!);
  return { ...draft, items, position: next };
}
