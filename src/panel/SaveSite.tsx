// The star that saves the page the user has open among their own sites. Filled when
// it already is one: then it opens that site to change it.
import { DialogButton } from "@decky/ui";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { BrowserTrip } from "../browser/trip.tsx";
import type { useText } from "../i18n/useText.ts";
import { isPanelVisible, subscribePanelVisibility } from "../pip/panelVisibility.ts";
import type { SettingsStore } from "../settings/store.ts";
import { useSettings } from "../settings/useSettings.ts";
import { MAX_SITES, savedSite } from "../sites.ts";
import { fit } from "./fit.ts";
import { StarIcon } from "./icons.tsx";
import { addCurrentSite, editSite } from "./SiteModal.tsx";

/** The page moves on as the user browses: asked again this often while the panel is in sight. */
const EVERY_MS = 1500;

function useOpenAddress(trip: BrowserTrip): string {
  const visible = useSyncExternalStore(subscribePanelVisibility, isPanelVisible);
  const [address, setAddress] = useState("");
  useEffect(() => {
    if (!visible) return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined, left = false;
    const look = async () => {
      const page = await trip.currentPage();
      if (left) return;
      setAddress(page?.url ?? "");
      timer = setTimeout(look, EVERY_MS);
    };
    void look();
    return () => { left = true; clearTimeout(timer); };
  }, [visible, trip]);
  return address;
}

export function SaveSite({ t, settings, trip, marginBottom }: {
  t: ReturnType<typeof useText>; settings: SettingsStore; trip: BrowserTrip; marginBottom: string;
}) {
  const { sites } = useSettings(settings);
  const site = savedSite(sites, useOpenAddress(trip));
  if (!site && sites.length >= MAX_SITES) return null;
  const press = () => (site ? editSite(settings, site) : void addCurrentSite(settings, trip));
  return (
    <DialogButton className="pip-header-btn pip-save-site-btn" onClick={press} onOKButton={press} style={{
      width: "100%", height: fit(34, 30), minHeight: 0, margin: `0 0 ${marginBottom}`, display: "flex", alignItems: "center", justifyContent: "center", gap: 7,
      padding: "0 10px", borderRadius: 10, background: "rgba(255, 255, 255, 0.06)", color: "#ffffff",
      border: "1px solid rgba(255, 255, 255, 0.13)", boxShadow: "inset 0 1px 0 rgba(255, 255, 255, 0.08)", boxSizing: "border-box", cursor: "pointer",
    }}>
      <StarIcon size={15} filled={!!site} style={{ color: site ? "#facc15" : "#cbd5e1", flexShrink: 0 }} />
      <span style={{ fontSize: 12, fontWeight: 600, whiteSpace: "nowrap" }}>{t(site ? "sites.saved" : "sites.saveCurrent")}</span>
    </DialogButton>
  );
}
