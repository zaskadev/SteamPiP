// The one function used of react-dom, which Steam provides (no types installed).
declare module "react-dom" {
  export function createPortal(children: import("react").ReactNode, container: Element): import("react").ReactPortal;
}
