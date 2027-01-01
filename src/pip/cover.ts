// A picture of the page that grows or shrinks in place of the PiP. Sized step by
// step, the page lays itself out again each time and goes in jerks; a picture does not.
import type { Bounds } from "./geometry.ts";

const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
export const GROW_MS = 300;
const FADE_MS = 140;

export interface Cover {
  /** To its new place and size. */
  move(to: Bounds): Promise<void>;
  /** The page as it is now in its new size, faded in over the old picture. */
  turnInto(picture: string): Promise<void>;
  remove(): void;
}

async function load(document: Document, picture: string): Promise<HTMLImageElement> {
  const image = document.createElement("img");
  image.src = picture;
  await image.decode();
  Object.assign(image.style, { position: "absolute", inset: "0", width: "100%", height: "100%", objectFit: "cover", objectPosition: "top left" });
  return image;
}

export const frames = (host: Window, count: number): Promise<void> => new Promise((done) => {
  const next = (left: number) => (left ? host.requestAnimationFrame(() => next(left - 1)) : done());
  next(count);
});

/** Drawn under the PiP's own window, which can then leave without being missed. */
export async function coverWith(host: Window, picture: string, from: Bounds): Promise<Cover> {
  const box = host.document.createElement("div"), image = await load(host.document, picture);
  Object.assign(box.style, {
    position: "fixed", left: `${from.x}px`, top: `${from.y}px`, width: `${from.width}px`, height: `${from.height}px`, zIndex: "100000",
    overflow: "hidden", pointerEvents: "none", background: "#000", transformOrigin: "0 0", willChange: "transform",
  });
  box.appendChild(image);
  host.document.body.appendChild(box);
  await frames(host, 2);
  return {
    async move(to) {
      const end = `translate(${to.x - from.x}px, ${to.y - from.y}px) scale(${to.width / from.width}, ${to.height / from.height})`;
      await box.animate([{ transform: "none" }, { transform: end }], { duration: GROW_MS, easing: EASE, fill: "forwards" }).finished;
    },
    async turnInto(next) {
      const fresh = await load(host.document, next);
      box.appendChild(fresh);
      await fresh.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS, easing: "linear", fill: "forwards" }).finished;
    },
    remove: () => box.remove(),
  };
}
