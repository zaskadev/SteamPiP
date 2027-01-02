/** Runs ``shown`` each time the panel comes on screen (it stays mounted while hidden). */
export function onShown(root: HTMLElement, shown: () => void): () => void {
  const view = root.ownerDocument.defaultView;
  if (!view) return () => {};
  let visible = false;
  const look = () => {
    const now = !root.ownerDocument.hidden && root.getBoundingClientRect().width > 0;
    if (now && !visible) shown();
    visible = now;
  };
  const observer = new view.ResizeObserver(look);
  observer.observe(root);
  // Steam hides the whole menu without changing its size.
  root.ownerDocument.addEventListener("visibilitychange", look);
  return () => { observer.disconnect(); root.ownerDocument.removeEventListener("visibilitychange", look); };
}
