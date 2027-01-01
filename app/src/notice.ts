// Our own short notices. Steam's are not used: how it draws them changes from
// one version to the next. With the quick menu open they show at the foot of
// the panel; otherwise in a corner of the screen the PiP is not using.
import { keepLayerOverGame } from "../../src/steam/composition.ts";
import { findMenu, isMenuOpen } from "../../src/steam/menuOrder.ts";

/* eslint-disable @typescript-eslint/no-explicit-any */
const TIME = 5000;
const WIDTH = 320;
const GAP = 16;
const TOP = 56; // under Steam's bar
let close: (() => void) | null = null;
export const closeNotice = () => close?.();

type Box = { x: number; y: number; width: number; height: number };
const meet = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

function corner(host: Window, height: number): { x: number; y: number } {
  const right = host.innerWidth - WIDTH - GAP;
  const bottom = host.innerHeight - height - TOP;
  const corners = [{ x: right, y: bottom }, { x: right, y: TOP }, { x: GAP, y: TOP }, { x: GAP, y: bottom }];
  const pip: Box | null | undefined = (window as any).__steamPip?.pip?.window?.()?.bounds;
  return corners.find((at) => !pip || !meet({ ...at, width: WIDTH, height }, pip)) ?? corners[0];
}

export function showNotice(host: Window, title: string, body: string): void {
  close?.();
  const menu = findMenu(host);
  const inMenu = isMenuOpen(menu);
  const doc = inMenu ? menu!.window.document : host.document;
  const box = doc.createElement("div");
  box.className = "steam-pip-notice";
  box.setAttribute("role", "status");
  Object.assign(box.style, {
    position: "fixed", zIndex: "10000", boxSizing: "border-box", width: `${WIDTH}px`, padding: "12px 14px",
    borderRadius: "12px", background: "linear-gradient(180deg, #2a323c, #1a2028)", border: "1px solid rgba(255,255,255,.22)",
    boxShadow: "0 8px 24px rgba(0,0,0,.55)", color: "#fff", fontSize: "13px", lineHeight: "1.35", pointerEvents: "none",
  });
  const head = doc.createElement("div");
  head.textContent = title;
  Object.assign(head.style, { fontWeight: "700", marginBottom: "3px" });
  const text = doc.createElement("div");
  text.textContent = body;
  text.style.color = "rgba(255,255,255,.8)";
  box.append(head, text);
  doc.body.append(box);
  if (inMenu) {
    const page = [...doc.querySelectorAll('[id^="quickaccess_content_"]')].map((one) => one.getBoundingClientRect())
      .find((rect) => rect.width > 0 && rect.right > 0 && rect.left < doc.defaultView!.innerWidth);
    const left = page ? page.left : 48;
    const width = page ? Math.min(page.width, 300) : 300;
    Object.assign(box.style, { left: `${left + 12}px`, width: `${width - 24}px`, bottom: `${GAP}px` });
  } else {
    const at = corner(host, box.offsetHeight);
    Object.assign(box.style, { left: `${at.x}px`, top: `${at.y}px` });
  }
  const release = keepLayerOverGame((window as any).SteamUIStore?.WindowStore?.GamepadUIMainWindowInstance);
  box.animate?.([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 200, easing: "ease-out" });
  let timer: ReturnType<typeof setTimeout>;
  const mine = close = () => {
    clearTimeout(timer);
    box.remove();
    release();
    if (close === mine) close = null;
  };
  timer = setTimeout(mine, TIME);
}
