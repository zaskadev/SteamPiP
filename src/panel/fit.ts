// Short screens (Steam Deck: the menu is about 455 px tall, against 706 on a
// Legion Go). The panel needs 640 px at its normal size; below that, its
// heights and gaps shrink little by little so that the footer still fits.
// Only the screen's height counts: opening a service never changes any size, and
// the panel scrolls if its sliders do not fit.
const FULL_HEIGHT = 640;
const SHRINK_RANGE = 190;

/** A CSS length: ``normal`` px on tall screens, down to ``short`` px on the shortest. */
export function fit(normal: number, short: number): string {
  return `calc(${normal}px - clamp(0px, ${FULL_HEIGHT}px - 100vh, ${SHRINK_RANGE}px) * ${Number(((normal - short) / SHRINK_RANGE).toFixed(5))})`;
}

/** Song lists: their usual 360 px, or a part of a short screen. */
export const LIST_HEIGHT = "min(360px, 60vh)";
