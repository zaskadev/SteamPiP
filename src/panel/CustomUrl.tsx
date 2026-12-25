// The "Custom URL…" button and its dialog, as in the previous version.
import { ConfirmModal, DialogButton, PanelSectionRow, TextField, showModal } from "@decky/ui";
import { useState, type CSSProperties } from "react";
import type { useText } from "../i18n/useText.ts";
import type { PipError } from "../pip/controller.ts";
import { fit } from "./fit.ts";
import { customAddress } from "./customAddress.ts";
import { FaGlobe } from "./icons.tsx";
import { LoadingIndicator } from "./Loading.tsx";

type Text = ReturnType<typeof useText>;

function CustomUrlModal({ t, onOpen, closeModal }: { t: Text; onOpen: (url: string) => void; closeModal?: () => void }) {
  const [field, setField] = useState("");
  return (
    <ConfirmModal strTitle={t("panel.customUrlTitle")} closeModal={closeModal} onCancel={closeModal}
      onOK={() => { const url = customAddress(field); if (url) onOpen(url); closeModal?.(); }}>
      <TextField value={field} onChange={(event) => setField(event.target.value)} />
    </ConfirmModal>
  );
}

export function CustomUrlButton({ t, isOpen, loading, failed, error, buttonStyle, onToggle, onOpen }: {
  t: Text; isOpen: boolean; loading: boolean; failed: boolean; error: PipError | null;
  buttonStyle: CSSProperties; onToggle: () => void; onOpen: (url: string) => void;
}) {
  const press = () => (isOpen ? onToggle() : showModal(<CustomUrlModal t={t} onOpen={onOpen} />));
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
