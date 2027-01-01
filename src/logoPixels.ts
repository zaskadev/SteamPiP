// Leaves a site's logo loose, like the drawings of the other buttons: without the
// plain white or black square many come on, and light when it is a dark drawing,
// since the panel is dark. Works on a picture's points (red, green, blue, opacity).
type Points = Uint8ClampedArray;
export interface Area { x: number; y: number; width: number; height: number }

const PLAIN = 26;
const light = (p: Points, i: number) => 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
const spread = (p: Points, i: number) => Math.max(p[i], p[i + 1], p[i + 2]) - Math.min(p[i], p[i + 1], p[i + 2]);
const apart = (p: Points, i: number, c: readonly number[]) => Math.max(Math.abs(p[i] - c[0]), Math.abs(p[i + 1] - c[1]), Math.abs(p[i + 2] - c[2]));

/** The white or black the picture is drawn on, seen all along its edge; null when it has none (a coloured one is the logo's own). */
function backing(p: Points, side: number): number[] | null {
  const edge: number[] = [];
  for (let n = 0; n < side; n++) edge.push(n, (side - 1) * side + n, n * side, n * side + side - 1);
  const solid = edge.map((n) => n * 4).filter((i) => p[i + 3] > 240);
  // Rounded corners leave part of the edge empty.
  if (solid.length < edge.length * 0.5) return null;
  const color = [0, 1, 2].map((c) => solid.map((i) => p[i + c]).sort((a, b) => a - b)[solid.length >> 1]);
  const bright = (color[0] + color[1] + color[2]) / 3;
  if (Math.max(...color) - Math.min(...color) > 16 || (bright > 60 && bright < 225)) return null;
  return solid.filter((i) => apart(p, i, color) < PLAIN).length > solid.length * 0.95 ? color : null;
}

/** Empties the backing from the edge inwards; what the drawing encloses stays. */
export function removeBacking(p: Points, side: number): boolean {
  const color = backing(p, side);
  if (!color) return false;
  const gone = new Uint8Array(side * side);
  const next: number[] = [];
  const visit = (n: number) => {
    if (!gone[n] && (p[n * 4 + 3] < 128 || apart(p, n * 4, color) < PLAIN)) { gone[n] = 1; next.push(n); }
  };
  for (let n = 0; n < side; n++) { visit(n); visit((side - 1) * side + n); visit(n * side); visit(n * side + side - 1); }
  const around = (n: number) => {
    const x = n % side, y = (n - x) / side;
    return [x > 0 ? n - 1 : -1, x < side - 1 ? n + 1 : -1, y > 0 ? n - side : -1, y < side - 1 ? n + side : -1].filter((m) => m >= 0);
  };
  for (let n = next.pop(); n !== undefined; n = next.pop()) around(n).forEach(visit);
  // The points at the drawing's edge are part backing: that part goes too.
  const soft: Array<[number, number]> = [];
  for (let n = 0; n < gone.length; n++) {
    if (gone[n] || !around(n).some((m) => gone[m])) continue;
    const full = Math.max(...around(n).flatMap((m) => (gone[m] ? [] : [m, ...around(m).filter((k) => !gone[k])])).map((m) => apart(p, m * 4, color)), 1);
    soft.push([n, Math.min(1, apart(p, n * 4, color) / full)]);
  }
  for (const [n, share] of soft) {
    if (share < 0.05) { gone[n] = 1; continue; }
    for (let c = 0; c < 3; c++) p[n * 4 + c] = color[c] + (p[n * 4 + c] - color[c]) / share;
    p[n * 4 + 3] *= share;
  }
  for (let n = 0; n < gone.length; n++) if (gone[n]) p[n * 4 + 3] = 0;
  return true;
}

/** Where the drawing is, without the empty margin; null when there is next to nothing. */
export function drawnArea(p: Points, side: number): Area | null {
  let left = side, top = side, right = -1, bottom = -1, solid = 0;
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const opacity = p[(y * side + x) * 4 + 3];
    solid += opacity / 255;
    if (opacity < 24) continue;
    left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  return right < left || solid < side * side * 0.01 ? null : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
}

const average = (p: Points, of: (i: number) => number) => {
  let sum = 0, solid = 0;
  for (let i = 0; i < p.length; i += 4) { sum += of(i) * p[i + 3]; solid += p[i + 3]; }
  return solid ? sum / solid : 0;
};
/** Part of the picture that is painted, from 0 to 1. */
export const covered = (p: Points) => { let solid = 0; for (let i = 3; i < p.length; i += 4) solid += p[i]; return solid / 255 / (p.length / 4); };

const strongest = (p: Points, i: number) => Math.max(p[i], p[i + 1], p[i + 2]);

/** A drawing too dark for the panel becomes light: black turns white, a dark colour a lighter one. */
export function lighten(p: Points): boolean {
  if (covered(p) > 0.9) return false;
  // Part of it can already be seen (yellow letters on a black circle): it is fine as it is.
  if (average(p, (i) => (strongest(p, i) > 130 ? 1 : 0)) > 0.12) return false;
  const mean = average(p, (i) => light(p, i)), top = average(p, (i) => strongest(p, i));
  const grey = average(p, (i) => spread(p, i)) < 24;
  const mix = Math.max(0, (170 - top) / (255 - top));
  for (let i = 0; i < p.length; i += 4) {
    if (!p[i + 3]) continue;
    const value = 246 - Math.max(0, light(p, i) - mean) * 0.9;
    for (let c = 0; c < 3; c++) p[i + c] = grey ? value : p[i + c] + (255 - p[i + c]) * mix;
  }
  return true;
}

/** Nearly all white, so it would be lost on a focused (white) button. */
export const isPale = (p: Points) => average(p, (i) => light(p, i)) > 205 && average(p, (i) => spread(p, i)) < 24;
