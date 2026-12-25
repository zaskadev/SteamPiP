// Moves Steam PiP's tab along the menu's rail: the arrows (or a finger on the
// rail) move it in a live copy, Save keeps the new place.
import { Focusable } from "@decky/ui";
import { useEffect, useRef, useState } from "react";
import { takeFocus } from "../panel/focus.ts";
import { SettingsButton } from "../settings/SettingsButton.tsx";
import { movePosition, registerPositionEditor, type PositionDraft } from "./editor.ts";
import { showLivePreview, type LivePreview } from "./livePreview.ts";

const styles = `
.pip-qam-inline{flex:0 0 100%;min-width:0;padding-top:6px}
.pip-qam-screen-controls{display:flex;flex-direction:row;gap:6px;min-width:0}
.pip-qam-screen-controls .pip-settings-action{width:auto;min-height:34px;padding:7px 9px;flex:1;white-space:nowrap}
.pip-qam-screen-controls [data-pip-qam-action="up"],.pip-qam-screen-controls [data-pip-qam-action="down"]{flex:0 0 32px;padding:0}
`;

export function PositionEditor({ initial, onSave, onCancel, labels }: {
  initial: PositionDraft; onSave: (position: number) => void; onCancel: () => void;
  labels: { up: string; down: string; save: string; cancel: string };
}) {
  const [draft, setDraft] = useState(initial);
  const root = useRef<HTMLDivElement>(null);
  const finished = useRef(false);
  const actions = useRef({ onSave, onCancel, draft });
  actions.current = { onSave, onCancel, draft };
  const cancel = () => { if (!finished.current) { finished.current = true; actions.current.onCancel(); } };
  const save = () => { if (!finished.current) { finished.current = true; actions.current.onSave(actions.current.draft.position + 1); } };

  const preview = useRef<LivePreview | null>(null);
  useEffect(() => {
    const stop = registerPositionEditor(cancel);
    preview.current = showLivePreview(initial, (position) => setDraft((current) => movePosition(current, position)), cancel);
    const view = root.current?.ownerDocument.defaultView;
    const frame = view?.requestAnimationFrame(() => takeFocus(root.current?.querySelector<HTMLElement>("[data-pip-qam-action]")));
    return () => {
      stop();
      preview.current?.close();
      preview.current = null;
      if (frame !== undefined) view?.cancelAnimationFrame(frame);
    };
  }, [initial]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { preview.current?.update(draft.items); }, [draft]);

  const move = (step: number) => setDraft((current) => movePosition(current, current.position + step));
  const items = [
    { id: "up", text: "↑", label: "↑ " + labels.up, action: () => move(-1) },
    { id: "down", text: "↓", label: "↓ " + labels.down, action: () => move(1) },
    { id: "save", text: labels.save, label: labels.save, action: save },
    { id: "cancel", text: labels.cancel, label: labels.cancel, action: cancel },
  ];
  // The arrows stay inside the editor until Save or Cancel.
  const step = (index: number, by: number) => () => {
    const buttons = [...(root.current?.querySelectorAll<HTMLElement>("[data-pip-qam-action]") ?? [])];
    takeFocus(buttons[Math.max(0, Math.min(buttons.length - 1, index + by))]);
    return true;
  };
  return (
    <Focusable ref={root} className="pip-qam-inline" flow-children="column"
      onCancelButton={(event: { stopPropagation?: () => void }) => { event?.stopPropagation?.(); cancel(); }}>
      <style>{styles}</style>
      <Focusable className="pip-qam-screen-controls" flow-children="row">
        {items.map((item, index) => (
          <SettingsButton key={item.id} className="pip-settings-action" data-pip-qam-action={item.id} focusId={"qam-position-" + item.id}
            aria-label={item.label} onPress={item.action}
            onMoveUp={step(index, -1)} onMoveLeft={step(index, -1)} onMoveDown={step(index, 1)} onMoveRight={step(index, 1)}>
            {item.text}
          </SettingsButton>
        ))}
      </Focusable>
    </Focusable>
  );
}
