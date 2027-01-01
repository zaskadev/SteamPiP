import { hostWindow } from "../steam/steam.ts";
import { SCREEN_VARIABLE, screenHeight } from "./fit.ts";

// Keeps the footer at the bottom of Steam's menu when the panel is short; a
// long panel keeps its natural height. Only while the panel is on screen.
export function attachPanelLayout(root: HTMLElement): () => void {
  const view = root.ownerDocument.defaultView;
  if (!view) return () => {};
  const clips: HTMLElement[] = [];
  for (let node = root.parentElement; node; node = node.parentElement) {
    if (/auto|scroll|hidden|clip/.test(view.getComputedStyle(node).overflowY)) clips.push(node);
  }
  let frame: number | null = null;
  const measure = () => {
    frame = null;
    root.ownerDocument.documentElement.style.setProperty(SCREEN_VARIABLE, `${screenHeight(view.innerHeight, hostWindow()?.innerHeight ?? 0)}px`);
    const top = root.getBoundingClientRect().top;
    const viewport = view.visualViewport;
    const bottom = Math.min(viewport ? viewport.offsetTop + viewport.height : view.innerHeight,
      ...clips.map((node) => node.getBoundingClientRect()).filter((rect) => rect.height > 0).map((rect) => rect.bottom));
    const scrolled = clips.filter((node) => /auto|scroll/.test(view.getComputedStyle(node).overflowY))
      .reduce((sum, node) => sum + node.scrollTop, 0);
    root.style.minHeight = `${Math.max(0, bottom - top - scrolled)}px`;
  };
  const schedule = () => { if (frame === null) frame = view.requestAnimationFrame(measure); };
  const observer = new view.ResizeObserver(schedule);
  clips.forEach((node) => observer.observe(node));
  view.addEventListener("resize", schedule);
  view.visualViewport?.addEventListener("resize", schedule);
  measure();
  return () => {
    observer.disconnect();
    view.removeEventListener("resize", schedule);
    view.visualViewport?.removeEventListener("resize", schedule);
    if (frame !== null) view.cancelAnimationFrame(frame);
    root.style.removeProperty("min-height");
  };
}
