// The logos of the user's own sites. The backend asks the site for its icons
// (backend/logos.py); here the best one is redrawn small, which also leaves a plain
// picture whatever came, and kept in the console. Without a logo the button shows
// the first letter of the name (src/panel/SiteIcon.tsx).
import { call } from "./api.ts";
import { useSyncExternalStore } from "react";
import { covered, drawnArea, isPale, lighten, removeBacking } from "./logoPixels.ts";
import type { SiteId } from "./sites.ts";

/** The open page that can be asked for the logo: some sites answer only browsers. */
export interface PageSource { where: "pip" | "browser"; token: string }
type Found = { image: string; side: number };

const SIDE = 64;
/** Smaller than this looks blurred in the button. */
const SMALLEST = 24;

let logos: Readonly<Record<string, string>> = {};
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());
const set = (next: Record<string, string>) => { logos = next; changed(); Object.values(next).forEach((image) => void noteTone(image)); };
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

export const logoOf = (id: string): string | undefined => logos[id];
export const useLogo = (id: string): string | undefined => useSyncExternalStore(subscribe, () => logos[id]);

/** The white logos: a focused button is white too, so there they turn dark. */
const toned = new Map<string, boolean>();
export const usePale = (image: string | null | undefined): boolean => useSyncExternalStore(subscribe, () => !!image && toned.get(image) === true);
async function noteTone(image: string): Promise<void> {
  if (toned.has(image)) return;
  toned.set(image, false);
  const picture = new Image(), brush = canvasOf(SIDE);
  picture.src = image;
  try { await picture.decode(); } catch { return; }
  if (!brush) return;
  brush.drawImage(picture, 0, 0, SIDE, SIDE);
  if (isPale(brush.getImageData(0, 0, SIDE, SIDE).data)) { toned.set(image, true); changed(); }
}

export async function loadLogos(): Promise<void> {
  set({ ...await call<[], Record<string, string>>("logos_load"), ...logos });
}

/** Keeps a site's logo; null forgets it. */
export function keepLogo(id: SiteId, image: string | null): void {
  const { [id]: _old, ...rest } = logos;
  set(image ? { ...rest, [id]: image } : rest);
  void call<[string, string | null], { ok: boolean }>("logo_save", id, image).catch(() => undefined);
}

/** The logo of the site at ``url``, ready to show, or null when it has none good enough. */
export async function findLogo(url: string, source?: PageSource): Promise<string | null> {
  const ask = async (action: () => Promise<Found[]>) => {
    try {
      // A loose drawing before one that fills a square, as long as it is sharp.
      let first: string | null = null;
      for (const { image, side } of (await action()) ?? []) {
        const small = await redraw(image);
        if (small?.loose && (side >= 48 || !first)) return small.image;
        first ??= small?.image ?? null;
      }
      return first;
    } catch { /* the site did not answer */ }
    return null;
  };
  return (source ? await ask(() => call<[string, string], Found[]>("logo_of_page", source.where, source.token)) : null)
    ?? await ask(() => call<[string], Found[]>("logo_find", url));
}

/** Drawn big, so that the cuts come out smooth when it is made small. */
const WORK = 192;

async function redraw(address: string): Promise<{ image: string; loose: boolean } | null> {
  const picture = new Image();
  picture.src = address;
  try { await picture.decode(); } catch { return null; }
  const vector = address.startsWith("data:image/svg");
  const width = picture.naturalWidth || (vector ? WORK : 0), height = picture.naturalHeight || (vector ? WORK : 0);
  if (!vector && Math.min(width, height) < SMALLEST) return null;
  const work = canvasOf(WORK), final = canvasOf(SIDE);
  if (!work || !final) return null;
  const scale = WORK / Math.max(width, height);
  work.drawImage(picture, (WORK - width * scale) / 2, (WORK - height * scale) / 2, width * scale, height * scale);
  const points = work.getImageData(0, 0, WORK, WORK);
  removeBacking(points.data, WORK);
  const area = drawnArea(points.data, WORK);
  if (!area) return null;
  lighten(points.data);
  work.putImageData(points, 0, 0);
  const fit = SIDE / Math.max(area.width, area.height);
  final.drawImage(work.canvas, area.x, area.y, area.width, area.height,
    (SIDE - area.width * fit) / 2, (SIDE - area.height * fit) / 2, area.width * fit, area.height * fit);
  return { image: final.canvas.toDataURL("image/png"), loose: covered(points.data) < 0.9 };
}

function canvasOf(side: number): CanvasRenderingContext2D | null {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = side;
  const brush = canvas.getContext("2d", { willReadFrequently: true });
  if (brush) brush.imageSmoothingQuality = "high";
  return brush;
}
