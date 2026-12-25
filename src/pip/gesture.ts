// Touch gesture maths for the PiP handles: move inside the screen, or resize
// from the top-right corner keeping 16:9 with the bottom-left corner fixed.
// Pure: the caller applies the result. Ported from the previous plugin, which
// already did this well.
import type { Bounds, Viewport } from "./geometry.ts";

export type GestureMode = "move" | "resize";
export interface GestureLimits { margin: number; minWidth: number; maxWidth: number }

export function gestureBounds(
  mode: GestureMode, start: Bounds, dx: number, dy: number, viewport: Viewport, limits: GestureLimits,
): Bounds {
  const { margin } = limits;
  if (mode === "move") {
    return {
      ...start,
      x: Math.round(Math.max(margin, Math.min(Math.max(margin, viewport.width - start.width - margin), start.x + dx))),
      y: Math.round(Math.max(margin, Math.min(Math.max(margin, viewport.height - start.height - margin), start.y + dy))),
    };
  }
  const ratio = start.width / start.height;
  // Project the finger's movement on the corner's diagonal (right/up grows).
  const delta = (dx - dy / ratio) / (1 + 1 / (ratio * ratio));
  const bottom = start.y + start.height;
  const maxWidth = Math.max(1, Math.min(viewport.width - start.x - margin, (bottom - margin) * ratio, limits.maxWidth));
  const width = Math.floor(Math.max(Math.min(limits.minWidth, maxWidth), Math.min(maxWidth, start.width + delta)));
  const height = Math.max(1, Math.round(width / ratio));
  return { x: start.x, y: bottom - height, width: Math.max(1, width), height };
}
