// Steam draws the rail only when the menu opens. After adding, removing or
// moving the tab, its own observer is asked to draw again, so the change shows
// at once. If that fails (another Steam version), the change shows the next
// time the menu opens.
import { quickAccessMenuClasses } from "@decky/ui";

/* eslint-disable @typescript-eslint/no-explicit-any */
export async function refreshQam(control: HTMLElement, verify: () => boolean): Promise<boolean> {
  const doc = control.ownerDocument;
  const view = doc.defaultView;
  const visible = () => control.isConnected && control.getBoundingClientRect().width > 0;
  if (!view || !visible()) return false;
  try {
    const key = Object.keys(control).find((name) => name.startsWith("__reactFiber"));
    let fiber: any = key ? (control as any)[key] : null;
    let renderer: any = null;
    for (let depth = 0; fiber && depth < 120; depth++, fiber = fiber.return) {
      if (typeof fiber.memoizedProps?.onFocusNavDeactivated === "function") { renderer = fiber; break; }
    }
    let observer: any = null;
    let hook = renderer?.memoizedState;
    for (let depth = 0; hook && depth < 160; depth++, hook = hook.next) {
      const current = hook.memoizedState?.current;
      if (typeof current?.reaction?.onInvalidate_ === "function" && typeof current.onStoreChange === "function") { observer = current; break; }
    }
    if (!observer) return false;
    observer.reaction.onInvalidate_();
    const frame = () => new Promise((resolve) => view.requestAnimationFrame(resolve));
    await frame();
    await frame();
    if (!visible() || !verify()) return false;
    const restore = () => {
      if (!visible()) return;
      // Steam may keep the page focus after dropping its gamepad focus.
      if (doc.activeElement === control && !control.classList.contains("gpfocus")) control.blur();
      control.focus({ preventScroll: true });
    };
    restore();
    // The menu's own transition can end after the first paint and take the
    // focus: give it back, unless the user has moved on.
    const delay = Math.min(600, Math.max(0, Number.parseFloat((quickAccessMenuClasses as Record<string, string>)?.TransitionMenuDelay) || 400)) + 50;
    await new Promise((resolve) => view.setTimeout(resolve, delay));
    if (doc.activeElement === control || doc.activeElement === doc.body) restore();
    return true;
  } catch {
    return false;
  }
}
/* eslint-enable @typescript-eslint/no-explicit-any */
