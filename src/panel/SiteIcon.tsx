// The picture of a site of the user's: its logo, or the first letter of its name on its colour.
import type { CSSProperties } from "react";
import { useLogo, usePale } from "../logos.ts";
import type { Site } from "../sites.ts";

/** The first letter or number; an emoji counts as one. */
export const initialOf = (name: string): string => {
  const signs = [...name.trim()];
  return (signs.find((sign) => /[\p{L}\p{N}]/u.test(sign)) ?? signs[0] ?? "?").toUpperCase();
};

/** On a focused button, which is white. */
export const focusedLogoStyles = (button: string) => `
${button}:is(.gpfocus,:focus,:focus-visible,:hover,[data-focused="true"]) .pip-site-logo {filter:drop-shadow(0 0 1px #0007)}
${button}:is(.gpfocus,:focus,:focus-visible,:hover,[data-focused="true"]) .pip-site-logo-pale {filter:invert(1)}
`;

/** `logo`: the one being chosen, before it is kept; null: none. */
export function SiteIcon({ site, size, style, logo }: {
  site: Pick<Site, "id" | "name" | "color" | "icon">; size: number; style?: CSSProperties; logo?: string | null;
}) {
  const kept = useLogo(site.id);
  const image = site.icon === "letter" ? null : logo === undefined ? kept : logo;
  const pale = usePale(image);
  const box: CSSProperties = { width: size, height: size, flex: `0 0 ${size}px`, borderRadius: Math.round(size * 0.26), ...style };
  if (image) return <img className={"pip-site-logo" + (pale ? " pip-site-logo-pale" : "")} src={image} alt="" aria-hidden style={{ ...box, borderRadius: Math.round(size * 0.14), objectFit: "contain" }} />;
  return (
    // <b>: the panel darkens every <span> of a focused button.
    <b aria-hidden style={{
      ...box, display: "inline-flex", alignItems: "center", justifyContent: "center", background: site.color, color: "#10161c",
      fontSize: Math.round(size * 0.64), fontWeight: 800, lineHeight: 1,
    }}>{initialOf(site.name)}</b>
  );
}
