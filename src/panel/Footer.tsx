// Panel footer, as in the previous version, with its two links.
import { Focusable } from "@decky/ui";
import { version } from "../../package.json" with { type: "json" };
import { SettingsButton } from "../settings/SettingsButton.tsx";
import { openSteamBrowser } from "../steam/steam.ts";

const LINKS = [
  { id: "github", label: "GitHub", url: "https://github.com/zaskadev/SteamPiP" },
  { id: "kofi", label: "Ko-fi", url: "https://ko-fi.com/zaskadev" },
];

function FooterIcon({ id }: { id: string }) {
  const common = { viewBox: "0 0 24 24", width: 19, height: 19, "aria-hidden": true, fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round", strokeLinejoin: "round" } as const;
  if (id === "github") return <svg {...common}><path d="M9 19c-4.3 1.3-4.3-2.2-6-2.7M15 22v-3.4c0-1 .1-1.4-.5-2 3-.3 6.2-1.5 6.2-6.8a5.2 5.2 0 0 0-1.4-3.6 4.8 4.8 0 0 0-.1-3.6S18.1 2.2 15.5 4a13 13 0 0 0-7 0C5.9 2.2 4.8 2.6 4.8 2.6a4.8 4.8 0 0 0-.1 3.6 5.2 5.2 0 0 0-1.4 3.6c0 5.3 3.2 6.5 6.2 6.8-.5.5-.6 1.1-.5 2V22" /></svg>;
  return <svg {...common}><path d="M5 8h12v8a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4V8ZM17 9h2a3 3 0 0 1 0 6h-2M3 22h18M8 2v3M12 2v3M16 2v3" /></svg>;
}

export function PanelFooter() {
  return (
    <footer className="pip-panel-footer">
      <span className="pip-panel-footer-name">Steam PiP · v{version}</span>
      {/* The same in every language. */}
      <span>Made with ♥{"\uFE0E"} by Zaska</span>
      <Focusable flow-children="row" className="pip-panel-footer-links">
        {LINKS.map((link) => (
          <SettingsButton key={link.id} className="pip-panel-footer-link" role="link" aria-label={link.label} data-pip-footer-link={link.id}
            onPress={() => openSteamBrowser(link.url)}>
            <FooterIcon id={link.id} />
          </SettingsButton>
        ))}
      </Focusable>
    </footer>
  );
}
