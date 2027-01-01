// Where the PiP window goes on screen. Pure functions, in Steam's CSS pixels.
import type { WindowSettings } from "../settings/schema.ts";

export interface Viewport { width: number; height: number }
export interface Bounds { x: number; y: number; width: number; height: number }
export interface Keyboard { showing: boolean; top: boolean; height: number }

const RATIO = 16 / 9;
const MIN_SHARE = 0.22; // size 20 % → window 22 % of the usable width
const MAX_SHARE = 0.70; // size 100 % → 70 %

export const marginOf = (keepMargin: boolean) => (keepMargin ? 10 : 0);
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function usable(viewport: Viewport, margin: number) {
  return { width: Math.max(100, viewport.width - 2 * margin), height: Math.max(100, viewport.height - 2 * margin) };
}

/** Width limits for size 20 and size 100. */
export function widthRange(viewport: Viewport, keepMargin: boolean) {
  const area = usable(viewport, marginOf(keepMargin));
  return { min: Math.round(area.width * MIN_SHARE), max: Math.round(area.width * MAX_SHARE) };
}

/** Settings (percentages) → window rectangle that always fits on screen. */
export function boundsFor(viewport: Viewport, window: Pick<WindowSettings, "positionX" | "positionY" | "size">, keepMargin: boolean): Bounds {
  const margin = marginOf(keepMargin);
  const area = usable(viewport, margin);
  const range = widthRange(viewport, keepMargin);
  const size = clamp(window.size, 20, 100);
  let width = Math.round(range.min + (range.max - range.min) * ((size - 20) / 80));
  let height = Math.round(width / RATIO);
  if (height > area.height) {
    height = area.height;
    width = Math.round(height * RATIO);
  }
  return {
    x: margin + Math.round((clamp(window.positionX, 0, 100) / 100) * Math.max(0, area.width - width)),
    y: margin + Math.round((clamp(window.positionY, 0, 100) / 100) * Math.max(0, area.height - height)),
    width,
    height,
  };
}

/** The row of the gamepad's buttons, over the bottom of the page (pip/gamepad/guideBar.ts). */
export const GUIDE_HEIGHT = 56;
/** The piece of the row left in sight when it is put away. */
export const GUIDE_BOX = { width: 96, height: 44 };

/** While the gamepad controls the page: all the screen. The row of buttons goes over it, in a window of its own. */
export function controlBounds(viewport: Viewport): Bounds {
  return { x: 0, y: 0, width: viewport.width, height: viewport.height };
}

/** The same, if the row cannot go over it: all but the row, under the page. */
export function controlRoom(viewport: Viewport): Bounds {
  return { x: 0, y: 0, width: viewport.width, height: viewport.height - GUIDE_HEIGHT };
}

/** The row of buttons along the bottom of the screen. */
export function guideRowBounds(viewport: Viewport): Bounds {
  return { x: 0, y: viewport.height - GUIDE_HEIGHT, width: viewport.width, height: GUIDE_HEIGHT };
}

/** The box, always on the bottom edge, at ``place`` (0-1 across); never moved, in the right corner. */
export function guideBoxBounds(viewport: Viewport, place: { x: number } | null): Bounds {
  const room = Math.max(0, viewport.width - GUIDE_BOX.width);
  return { x: Math.round((place ? clamp(place.x, 0, 1) : 1) * room), y: viewport.height - GUIDE_BOX.height, ...GUIDE_BOX };
}

/** Where a box at ``bounds`` is, as ``guideBoxBounds`` takes it. */
export function guideBoxPlace(viewport: Viewport, bounds: Bounds): { x: number; y: number } {
  const room = viewport.width - GUIDE_BOX.width;
  return { x: room > 0 ? clamp(bounds.x / room, 0, 1) : 1, y: 1 };
}

/** Big, with the keyboard on screen: as wide as it was, so that the page does not change; the keyboard covers the rest. */
export function besideKeyboard(viewport: Viewport, bounds: Bounds, keyboard: Keyboard): Bounds {
  if (!keyboard.showing || keyboard.height <= 0) return bounds;
  const top = keyboard.top ? Math.max(bounds.y, keyboard.height + 6) : bounds.y;
  const bottom = keyboard.top ? bounds.y + bounds.height : Math.min(bounds.y + bounds.height, viewport.height - keyboard.height - 6);
  return { ...bounds, y: Math.round(top), height: Math.round(Math.max(120, bottom - top)) };
}

/** Window rectangle (after a touch gesture) → settings, the inverse of boundsFor. */
export function settingsFor(viewport: Viewport, bounds: Bounds, keepMargin: boolean) {
  const margin = marginOf(keepMargin);
  const area = usable(viewport, margin);
  const range = widthRange(viewport, keepMargin);
  return {
    size: clamp(20 + 80 * (bounds.width - range.min) / Math.max(1, range.max - range.min), 20, 100),
    positionX: clamp(100 * (bounds.x - margin) / Math.max(1, area.width - bounds.width), 0, 100),
    positionY: clamp(100 * (bounds.y - margin) / Math.max(1, area.height - bounds.height), 0, 100),
  };
}

/** Moves (and if needed shrinks) the window out of the on-screen keyboard's way. */
export function avoidKeyboard(viewport: Viewport, bounds: Bounds, keyboard: Keyboard): Bounds {
  if (!keyboard.showing || keyboard.height <= 0) return bounds;
  if (keyboard.top) {
    const minTop = keyboard.height + 10;
    const height = Math.min(bounds.height, Math.max(60, viewport.height - minTop - 10));
    const width = height < bounds.height ? Math.round(height * RATIO) : bounds.width;
    return {
      width, height,
      y: Math.min(viewport.height - height - 10, Math.max(minTop, bounds.y)),
      x: Math.min(bounds.x, Math.max(10, viewport.width - width - 10)),
    };
  }
  const maxBottom = viewport.height - keyboard.height - 10;
  if (bounds.y + bounds.height <= maxBottom) return bounds;
  const y = maxBottom - bounds.height;
  if (y >= 10) return { ...bounds, y: Math.round(y) };
  const height = Math.min(bounds.height, Math.max(60, maxBottom - 10));
  return { x: bounds.x, y: 10, width: Math.round(height * RATIO), height };
}

export const sameBounds = (a: Bounds | null, b: Bounds | null) =>
  !!a && !!b && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
