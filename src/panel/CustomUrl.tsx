// The "Custom URL…" button and its dialog, which can also save the address in the panel.
import { DialogButton, PanelSectionRow, TextField, showModal } from "@decky/ui";
import { useState, type CSSProperties } from "react";
import { ChoiceButton, ModalActions, PluginModal, siteBadge } from "../browser/ChoiceModal.tsx";
import type { useText } from "../i18n/useText.ts";
import type { PipError } from "../pip/controller.ts";
import { fit } from "./fit.ts";
import { customAddress } from "./customAddress.ts";
import { FaGlobe } from "./icons.tsx";
import { LoadingIndicator } from "./Loading.tsx";

type Text = ReturnType<typeof useText>;

export function CustomUrlModal({ t, onOpen, onSave, closeModal }: {
  t: Text; onOpen: (url: string) => void; onSave?: (typed: string) => void; closeModal?: () => void;
}) {
  const [field, setField] = useState("");
  const url = customAddress(field);
  const cancel = () => closeModal?.();
  const open = () => { if (!url) return; closeModal?.(); onOpen(url); };
  return (
    <PluginModal wide overPip title={t("panel.customUrlTitle")} badge={siteBadge("#cbd5e1")} onCancel={cancel} footer={(
      <ModalActions>
        <ChoiceButton main disabled={!url} onClick={open}>{t("panel.customUrlOpen")}</ChoiceButton>
        {onSave ? <ChoiceButton onClick={() => { closeModal?.(); onSave(field); }}>{t("sites.saveToPanel")}</ChoiceButton> : null}
        <ChoiceButton onClick={cancel}>{t("settings.cancel")}</ChoiceButton>
      </ModalActions>
    )}>
      <TextField {...{ spellCheck: false }} aria-label={t("sites.address")} value={field} placeholder="example.com" onChange={(event) => setField(event.target.value)}
        onKeyDown={(event) => { if (event.key === "Enter") open(); }} />
    </PluginModal>
  );
}

export function CustomUrlButton({ t, isOpen, loading, failed, error, buttonStyle, onToggle, onOpen, onSave }: {
  t: Text; isOpen: boolean; loading: boolean; failed: boolean; error: PipError | null;
  buttonStyle: CSSProperties; onToggle: () => void; onOpen: (url: string) => void;
  /** Saves what was typed as a site; missing when there is no room for more. */
  onSave?: (typed: string) => void;
}) {
  const press = () => (isOpen ? onToggle() : showModal(<CustomUrlModal t={t} onOpen={onOpen} onSave={onSave} />));
  return (
    <div style={{ marginBottom: fit(10, 4), marginTop: 0 }}>
      <PanelSectionRow>
        <DialogButton className="pip-service-btn pip-btn-custom" aria-busy={loading} onClick={press} onOKButton={press} style={buttonStyle}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
            <FaGlobe style={{ color: "#cbd5e1", fontSize: 16 }} />
            <span style={{ fontSize: 13.5, fontWeight: 600 }}>{t("panel.customUrlButton")}</span>
          </div>
          {loading ? <LoadingIndicator label={t("panel.loadingPage")} /> : null}
        </DialogButton>
        {failed ? <div role="alert" style={{ fontSize: 11, color: "#ffb4aa" }}>{t(error ?? "panel.loadFailed")}</div> : null}
      </PanelSectionRow>
    </div>
  );
}
