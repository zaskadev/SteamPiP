// A row lifted out of its list: it follows the finger or steps with the gamepad while the
// others make room. Only drawn (transforms): the list itself changes when it is put down.

/** How far the row moves to take place ``to``. */
export function offsetOf(heights: readonly number[], from: number, to: number): number {
  const sum = (a: number, b: number) => heights.slice(a, b).reduce((total, height) => total + height, 0);
  return to > from ? sum(from + 1, to + 1) : 0 - sum(to, from);
}

/** The place it would take where the finger has it: a neighbour gives way once half of it is covered. */
export function placeAt(heights: readonly number[], from: number, offset: number): number {
  let to = from;
  for (let i = from + 1, edge = 0; i < heights.length && offset > edge + heights[i] / 2; edge += heights[i++]) to = i;
  for (let i = from - 1, edge = 0; i >= 0 && -offset > edge + heights[i] / 2; edge += heights[i--]) to = i;
  return to;
}

export interface Lift {
  readonly from: number;
  readonly to: number;
  /** Gamepad: to another place, gliding. */
  step(to: number): void;
  /** Finger: where it is now, on the screen. */
  follow(y: number): void;
  /** Every row back to where the list says. Gives how far the lifted one was from ``to``. */
  clear(): number;
}

const GLIDE = "transform .18s cubic-bezier(.2,.8,.3,1)";
const EDGE = 44; // near the top or the bottom of the screen the list scrolls by itself

export function liftRow(rows: HTMLElement[], from: number, header: () => Element | null, onPlace: (to: number) => void, startY?: number): Lift {
  const view = rows[from].ownerDocument.defaultView!;
  const heights = rows.map((row) => row.getBoundingClientRect().height);
  let box: HTMLElement | null = rows[from].parentElement;
  // The one that really scrolls: one inside it may only be allowed to.
  while (box && !(box.scrollHeight > box.clientHeight + 1 && /auto|scroll/.test(view.getComputedStyle(box).overflowY))) box = box.parentElement;
  const startScroll = box?.scrollTop ?? 0;
  const top = rows[from].getBoundingClientRect().top;
  const lowest = offsetOf(heights, from, 0), highest = offsetOf(heights, from, rows.length - 1);
  let to = from, offset = 0, y = startY ?? 0, frame: number | null = null;

  const area = () => {
    const rect = box?.getBoundingClientRect() ?? { top: 0, bottom: view.innerHeight };
    return { top: Math.max(rect.top, header()?.getBoundingClientRect().bottom ?? 0), bottom: Math.min(rect.bottom, view.innerHeight) };
  };
  const draw = (next: number) => {
    rows[from].style.transform = `translateY(${offset}px) scale(1.02)`;
    if (next === to) return;
    to = next;
    rows.forEach((row, i) => {
      if (i !== from) row.style.transform = i > from && i <= to ? `translateY(${-heights[from]}px)` : i < from && i >= to ? `translateY(${heights[from]}px)` : "";
    });
    onPlace(to);
  };
  const drag = () => {
    offset = Math.min(highest, Math.max(lowest, y - startY! + (box?.scrollTop ?? 0) - startScroll));
    draw(placeAt(heights, from, offset));
  };
  const scroll = () => {
    frame = null;
    const { top: first, bottom: last } = area();
    const push = y < first + EDGE ? y - first - EDGE : y > last - EDGE ? y - last + EDGE : 0;
    if (!push || !box) return;
    const before = box.scrollTop;
    box.scrollTop += Math.max(-10, Math.min(10, push / 4));
    if (box.scrollTop === before) return;
    drag();
    frame = view.requestAnimationFrame(scroll);
  };

  rows.forEach((row, i) => { row.style.transition = i === from && startY !== undefined ? "none" : GLIDE; });
  draw(from);
  return {
    from,
    get to() { return to; },
    step(next) {
      offset = offsetOf(heights, from, next);
      draw(next);
      if (!box) return;
      // The place it goes to, in sight.
      const { top: first, bottom: last } = area();
      const place = top + offset - (box.scrollTop - startScroll);
      if (place < first + 12) box.scrollTop -= first + 12 - place;
      else if (place + heights[from] > last - 12) box.scrollTop += place + heights[from] - last + 12;
    },
    follow(next) {
      y = next;
      drag();
      if (frame === null) frame = view.requestAnimationFrame(scroll);
    },
    clear() {
      if (frame !== null) view.cancelAnimationFrame(frame);
      frame = null;
      rows.forEach((row) => { row.style.transition = "none"; row.style.transform = ""; });
      return offset - offsetOf(heights, from, to);
    },
  };
}
