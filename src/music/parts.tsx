// Pieces of the music screens, drawn exactly as in the previous version.
import { Focusable, TextField } from "@decky/ui";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { IconProps } from "../panel/icons.tsx";
import type { Collection, MusicServiceId, Track } from "./playback.ts";

// Services ---------------------------------------------------------------------

export interface MusicService {
  id: MusicServiceId; title: string; color: string; rgb: string;
  /** Class names of the previous version, which the styles still use. */
  key: "spotify" | "ytmusic" | "applemusic"; container: string;
  sub: string; text: string; hero: string; badgeText: string;
  icon: (props: IconProps) => ReactNode;
}

export const FaSpotify = ({ size, style }: IconProps = {}) => (
  <svg width={size ?? "1em"} height={size ?? "1em"} style={style} stroke="currentColor" fill="currentColor" strokeWidth="0" viewBox="0 0 496 512">
    <path d="M248 8C111.1 8 0 119.1 0 256s111.1 248 248 248 248-111.1 248-248S384.9 8 248 8zm114.3 358.5c-4.5 7.4-14.2 9.8-21.6 5.3-59.2-36.2-133.7-44.4-221.5-24.4-8.4 1.9-16.7-3.4-18.6-11.8s3.4-16.7 11.8-18.6c96.2-22 178.6-12.7 244.6 27.7 7.4 4.5 9.8 14.2 5.3 21.8zm29.8-66.2c-5.7 9.3-17.9 12.3-27.2 6.6-67.8-41.7-171.2-53.8-251.4-29.4-10.4 3.1-21.6-2.7-24.7-13.1-3.1-10.4 2.7-21.6 13.1-24.7 91.6-27.8 205.6-14.3 283.6 33.4 9.3 5.7 12.3 17.9 6.6 27.2zm2.6-68.9C311.2 181.7 172.9 177 93.3 201.2c-12 3.6-24.8-3.1-28.4-15.1-3.6-12 3.1-24.8 15.1-28.4 91.7-27.8 245.5-22.6 339.7 33.3 10.8 6.4 14.4 20.3 8 31.1-6.4 10.8-20.3 14.4-31.1 8z" />
  </svg>
);
export const YtMusicIcon = ({ size, style }: IconProps = {}) => (
  <svg viewBox="0 0 24 24" width={size ?? 22} height={size ?? 22} fill="currentColor"
    style={{ display: "inline-block", verticalAlign: "middle", flexShrink: 0, ...style }}>
    <path d="M12 0C5.376 0 0 5.376 0 12s5.376 12 12 12 12-5.376 12-12S18.624 0 12 0zm0 19.104c-3.924 0-7.104-3.18-7.104-7.104S8.076 4.896 12 4.896s7.104 3.18 7.104 7.104-3.18 7.104-7.104 7.104zm0-13.332c-3.432 0-6.228 2.796-6.228 6.228S8.568 18.228 12 18.228s6.228-2.796 6.228-6.228S15.432 5.772 12 5.772zM9.684 15.54V8.46L15.816 12l-6.132 3.54z" />
  </svg>
);
export const AppleMusicIcon = ({ size, style }: IconProps = {}) => (
  <svg viewBox="0 0 32 32" width={size ?? 22} height={size ?? 22} fill="currentColor" style={style}>
    <path d="m10.6542969 21.3271484v-13.97460934c0-.71777343.5126953-1.02539062 1.0986328-1.14257812l11.0742187-2.24121094c1.0107422-.20507812 1.6259766-.08789062 1.6259766 1.08398438v17.13867192c0 3.2226562-2.5634766 3.9111328-4.1748047 3.9111328-1.5966797 0-2.9150391-1.2304688-2.9150391-2.7978516 0-1.8896484 1.4208985-2.6806641 3.2226563-3.046875l1.6259766-.3662109c.6591797-.131836.8642578-.6152344.8642578-1.1279297l.0146484-8.203125c0-.57128909-.2636719-.77636721-.9082031-.62988284l-9.3896484 1.90429684c-.5419922.0878907-.703125.2490235-.703125.8935547v11.9238282c0 3.2373046-2.60742192 3.984375-4.21875005 3.984375-1.62597656 0-2.87109375-1.2451172-2.87109375-2.7978516 0-1.9189453 1.43554688-2.7099609 3.14941406-3.1201172l1.74316406-.3515625c.54199218-.1318359.76171878-.5566406.76171878-1.0400391z" />
  </svg>
);
export const SyncIcon = ({ spinning = false, size = 13 }: { spinning?: boolean; size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" style={{ display: "block", flexShrink: 0 }}>
    <g>
      {spinning ? <animateTransform attributeName="transform" type="rotate" from="0 12 12" to="360 12 12" dur="0.85s" repeatCount="indefinite" /> : null}
      <polyline points="23 4 23 10 17 10" />
      <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
    </g>
  </svg>
);

export const MUSIC_SERVICES: MusicService[] = [
  { id: "spotify", title: "Spotify", color: "#1db954", rgb: "29, 185, 84", key: "spotify", container: "pip-music-container",
    sub: "#8fa398", text: "#1ed760", hero: "linear-gradient(145deg, rgba(29, 185, 84, 0.30) 0%, rgba(14, 28, 20, 0.95) 100%)",
    badgeText: "#000000", icon: FaSpotify },
  { id: "youtube", title: "YouTube Music", color: "#ff0000", rgb: "255, 0, 0", key: "ytmusic", container: "pip-ytmusic-container",
    sub: "#e2a8a8", text: "#ff4e4e", hero: "linear-gradient(145deg, rgba(255, 0, 0, 0.35) 0%, rgba(35, 12, 12, 0.95) 100%)",
    badgeText: "#ffffff", icon: YtMusicIcon },
  { id: "apple", title: "Apple Music", color: "#fc3c63", rgb: "252, 60, 99", key: "applemusic", container: "pip-music-container",
    sub: "#e8a8b8", text: "#ff6b88", hero: "linear-gradient(145deg, rgba(252, 60, 99, 0.35) 0%, rgba(35, 12, 16, 0.95) 100%)",
    badgeText: "#ffffff", icon: AppleMusicIcon },
];
export const musicService = (id: MusicServiceId) => MUSIC_SERVICES.find((service) => service.id === id)!;

// Small pieces -----------------------------------------------------------------

export function SmartSpinner({ size = 26, color = "#1db954" }: { size?: number; color?: string }) {
  const stroke = size > 32 ? 3 : 2.5;
  const center = size / 2;
  const radius = Math.max(1, (size - stroke * 2) / 2);
  const around = 2 * Math.PI * radius;
  return (
    <div style={{ width: size, height: size, minWidth: size, minHeight: size, position: "relative", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ display: "block" }}>
        <circle cx={center} cy={center} r={radius} fill="none" stroke="rgba(255, 255, 255, 0.15)" strokeWidth={stroke} />
        <circle cx={center} cy={center} r={radius} fill="none" stroke={color} strokeWidth={stroke} strokeDasharray={around} strokeDashoffset={around * 0.72} strokeLinecap="round">
          <animateTransform attributeName="transform" type="rotate" from={`0 ${center} ${center}`} to={`360 ${center} ${center}`} dur="0.9s" repeatCount="indefinite" />
        </circle>
      </svg>
    </div>
  );
}

export const formatDuration = (seconds: number) => {
  if (!seconds || seconds < 0 || !Number.isFinite(seconds)) return "0:00";
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};

/** A row of large pills (Canciones / Biblioteca, Canciones / Listas). */
export function Pills<T extends string>({ value, options, color, onSelect, height = 38, fontSize = 12.5, gap = 8, marginBottom = 12, marginTop = 0 }: {
  value: T; options: { id: T; label: string }[]; color: string; onSelect: (id: T) => void;
  height?: number; fontSize?: number; gap?: number; marginBottom?: number; marginTop?: number;
}) {
  const [r, g, b] = [1, 3, 5].map((start) => parseInt(color.slice(start, start + 2), 16));
  return (
    <Focusable flow-children="row" style={{ display: "flex", gap, marginTop, marginBottom, width: "100%", boxSizing: "border-box" }}>
      {options.map((option) => {
        const selected = option.id === value;
        return (
          <Focusable key={option.id} className="pip-search-tab-pill" onActivate={() => onSelect(option.id)} onOKButton={() => onSelect(option.id)}
            {...({ onClick: () => onSelect(option.id) } as object)}
            style={{
              flex: 1, minWidth: 0, height, borderRadius: 22, background: selected ? color : "rgba(255, 255, 255, 0.07)",
              color: "#ffffff", fontWeight: 700, fontSize, letterSpacing: 0.2, cursor: "pointer",
              border: selected ? "none" : "1px solid rgba(255, 255, 255, 0.08)",
              boxShadow: selected ? `0 2px 8px rgba(${r}, ${g}, ${b}, 0.35)` : "none",
              display: "flex", alignItems: "center", justifyContent: "center", boxSizing: "border-box", transition: "all 0.15s ease",
            }}>
            {option.label}
          </Focusable>
        );
      })}
    </Focusable>
  );
}

/** The wide pill that goes back (← Volver a Biblioteca). */
export function BackPill({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Focusable style={{ display: "flex", justifyContent: "center", marginBottom: 12, width: "100%", boxSizing: "border-box" }}>
      <Focusable className="pip-search-tab-pill" onActivate={onPress} onOKButton={onPress} {...({ onClick: onPress } as object)}
        style={{
          width: "100%", height: 36, background: "rgba(255, 255, 255, 0.08)", color: "#ffffff", fontSize: 11.5, borderRadius: 18,
          cursor: "pointer", fontWeight: 600, display: "flex", alignItems: "center", justifyContent: "center", boxSizing: "border-box",
          border: "1px solid rgba(255, 255, 255, 0.12)",
        }}>
        {label}
      </Focusable>
    </Focusable>
  );
}

export function Message({ children, padding = 20 }: { children: ReactNode; padding?: number }) {
  return <div style={{ textAlign: "center", color: "#a0aab6", padding, fontSize: 12 }}>{children}</div>;
}

export function Waiting({ color, label, padding = "30px 10px" }: { color: string; label: string; padding?: string }) {
  return (
    <div role="status" style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12, padding, textAlign: "center" }}>
      <SmartSpinner size={36} color={color} />
      <div style={{ color: "#a0aab6", fontSize: 12 }}>{label}</div>
    </div>
  );
}

/** Rounded glass frame of the search and library views. */
export function CardFrame({ rgb, children }: { rgb: string; children: ReactNode }) {
  return (
    <div className="pip-search-card-frame" style={{
      width: "100%", boxSizing: "border-box",
      background: `radial-gradient(130% 85% at 20% 0%, rgba(${rgb}, 0.20) 0%, rgba(20, 28, 38, 0.94) 50%, rgba(13, 17, 23, 0.98) 100%)`,
      border: "1px solid rgba(255, 255, 255, 0.09)", borderRadius: 22, padding: "16px 14px",
      boxShadow: "0 12px 40px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.12)", position: "relative", overflow: "hidden",
    }}>
      {children}
    </div>
  );
}

export function SectionTitle({ service, label, dot = false, marginTop = 0 }: { service: MusicService; label: string; dot?: boolean; marginTop?: number }) {
  if (dot) {
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 800, color: "#ffffff", marginTop: marginTop || 2, marginBottom: 8, letterSpacing: 0.3 }}>
        <span style={{ color: service.text, fontSize: 10 }}>●</span>{label}
      </div>
    );
  }
  const Icon = service.icon;
  return (
    <div style={{ color: "#ffffff", fontSize: 13, fontWeight: 700, marginBottom: 12, marginTop, display: "flex", alignItems: "center", gap: 8 }}>
      <Icon size={18} style={{ color: service.color }} />
      <span>{label}</span>
    </div>
  );
}

// Search -------------------------------------------------------------------------

export function SearchBar({ value, placeholder, onChange, onSearch }: {
  value: string; placeholder: string; onChange: (value: string) => void; onSearch: (value: string) => void;
}) {
  const [text, setText] = useState(value);
  const sending = useRef(false);
  useEffect(() => setText(value), [value]);
  const submit = () => {
    if (sending.current) return;
    sending.current = true;
    setTimeout(() => { sending.current = false; }, 350);
    onSearch(text);
  };
  const change = (next: string) => { setText(next); onChange(next); };
  return (
    <div className="pip-search-capsule"
      onClick={(event) => { const input = event.currentTarget.querySelector("input"); if (input && input.ownerDocument.activeElement !== input) input.focus(); }}
      style={{
        display: "flex", alignItems: "center", width: "100%", height: 42, minHeight: 42, maxHeight: 42, background: "rgba(255, 255, 255, 0.07)",
        border: "1px solid rgba(255, 255, 255, 0.12)", borderRadius: 24, padding: "0 14px", marginBottom: 10, boxSizing: "border-box",
        position: "relative", transition: "all 0.2s ease",
      }}>
      <div className="pip-search-icon-btn" onClick={(event) => { event.stopPropagation(); if (text.trim()) submit(); }}
        style={{ display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", marginRight: 10, color: "#8a96a3", flexShrink: 0, userSelect: "none" }}>
        <svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" style={{ display: "block", flexShrink: 0 }}>
          <circle cx="11" cy="11" r="7" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
      </div>
      <div className="pip-music-search-wrapper" style={{ flex: "1 1 0%", minWidth: 0, boxSizing: "border-box", height: "100%" }}>
        <TextField value={text} {...({ placeholder, spellCheck: false, noFocusRing: true, onEnterKeyPress: submit } as object)}
          onChange={(event) => change(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); submit(); } }} />
      </div>
      {text ? (
        <div onClick={(event) => { event.stopPropagation(); change(""); onSearch(""); }}
          style={{ color: "#8a96a3", fontSize: 15, cursor: "pointer", padding: "4px 6px", lineHeight: 1, flexShrink: 0, marginLeft: 4 }}>✕</div>
      ) : null}
    </div>
  );
}

// Songs and collections ------------------------------------------------------------

export function TrackRow({ service, track, active, playing, loading, loadingText, onPress }: {
  service: MusicService; track: Track; active: boolean; playing: boolean; loading: boolean; loadingText: string; onPress: () => void;
}) {
  const Icon = service.icon;
  const press = () => { if (!loading && !track.gone) onPress(); };
  const cover = track.cover || (service.id === "youtube" && track.id && !track.gone ? `https://i.ytimg.com/vi/${track.id}/hqdefault.jpg` : "");
  return (
    <Focusable className={`pip-track-item pip-${service.key}-track-item`} onActivate={press} onOKButton={press} {...({ onClick: press, "aria-disabled": track.gone } as object)}
      style={{
        display: "flex", alignItems: "center", gap: 10, padding: "8px 10px", borderRadius: 10, opacity: track.gone ? 0.6 : 1,
        background: active ? `rgba(${service.rgb}, 0.20)` : loading ? `rgba(${service.rgb}, 0.08)` : "transparent",
        border: active ? `1px solid ${service.color}` : loading ? `1px dashed ${service.color}` : "1px solid transparent",
        cursor: track.gone ? "default" : loading ? "wait" : "pointer", marginBottom: 4, transition: "all 0.15s ease", boxSizing: "border-box", width: "100%",
      }}>
      <div style={{
        position: "relative", width: 44, height: 44, minWidth: 44, minHeight: 44, borderRadius: 8, overflow: "hidden", background: "#1c2128",
        display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 2px 8px rgba(0, 0, 0, 0.35)", flexShrink: 0,
      }}>
        {cover ? <img src={cover} alt={track.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          : <Icon size={22} style={{ color: service.text }} />}
        {loading ? (
          <div className="pip-track-play-overlay" style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.65)", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <SmartSpinner size={26} color={service.color} />
          </div>
        ) : playing ? (
          <div className="pip-track-play-overlay" style={{
            position: "absolute", inset: 0, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center",
            color: service.color, fontSize: 15, fontWeight: "bold",
          }}>▶</div>
        ) : null}
      </div>
      <div style={{ flex: 1, minWidth: 0, overflow: "hidden" }}>
        <div className="pip-track-title" style={{
          color: active || loading ? service.text : "#ffffff", fontSize: 12, fontWeight: 600, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
        }}>{track.name}</div>
        <div className="pip-track-artist" style={{ color: "#a0aab6", fontSize: 10, marginTop: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {loading ? loadingText : track.artist || service.title}
        </div>
      </div>
      <div className="pip-track-duration" style={{ color: "#717b88", fontSize: 10, marginLeft: 6, flexShrink: 0 }}>
        {track.duration ? formatDuration(track.duration) : ""}
      </div>
    </Focusable>
  );
}

export function CollectionGrid({ service, items, nameOf, onOpen }: {
  service: MusicService; items: Collection[]; nameOf: (item: Collection) => string; onOpen: (item: Collection) => void;
}) {
  const Icon = service.icon;
  if (!items.length) return null;
  return (
    <Focusable flow-children="grid" navEntryPreferPosition={2} noFocusRing
      style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10, width: "100%", boxSizing: "border-box" }}>
      {items.map((item) => (
        <Focusable key={item.id} className="pip-search-playlist-card" onActivate={() => onOpen(item)} onOKButton={() => onOpen(item)}
          {...({ onClick: () => onOpen(item) } as object)}
          style={{
            display: "flex", flexDirection: "column", background: "rgba(255, 255, 255, 0.03)", border: "1px solid rgba(255, 255, 255, 0.06)",
            borderRadius: 12, padding: 9, cursor: "pointer", boxSizing: "border-box", transition: "all 0.15s ease", overflow: "hidden", width: "100%",
          }}>
          {item.cover ? (
            <img src={item.cover} alt={nameOf(item)} style={{ width: "100%", aspectRatio: "1/1", borderRadius: 8, objectFit: "cover", marginBottom: 7, boxShadow: "0 4px 14px rgba(0, 0, 0, 0.45)" }} />
          ) : (
            art(item)
          )}
          <div className="pip-search-playlist-title" style={{
            color: "#ffffff", fontSize: 11.5, fontWeight: 700, lineHeight: "15px", height: 30, display: "-webkit-box",
            WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", textOverflow: "ellipsis", marginBottom: 4,
          } as CSSProperties}>{nameOf(item)}</div>
          <div className="pip-search-playlist-desc" style={{ color: "#94a3b8", fontSize: 10, lineHeight: "13px", height: 13, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {item.description || service.title}
          </div>
        </Focusable>
      ))}
    </Focusable>
  );

  function art(item: Collection) {
    // "Liked music" has no picture of its own: the thumbs-up of the previous version.
    if (item.kind === "liked") {
      return (
        <div style={{ width: "100%", aspectRatio: "1/1", borderRadius: 8, marginBottom: 7, display: "flex", alignItems: "center", justifyContent: "center",
          background: "linear-gradient(135deg, #8c5cff 0%, #e94cc4 100%)", boxShadow: "0 4px 14px rgba(0, 0, 0, 0.45)" }}>
          <svg width="46%" height="46%" viewBox="0 0 24 24" fill="#ffffff"><path d="M1 21h4V9H1v12zm22-11c0-1.1-.9-2-2-2h-6.31l.95-4.57.03-.32c0-.41-.17-.79-.44-1.06L14.17 1 7.59 7.59C7.22 7.95 7 8.45 7 9v10c0 1.1.9 2 2 2h9c.83 0 1.54-.5 1.84-1.22l3.02-7.05c.09-.23.14-.47.14-.73v-2z" /></svg>
        </div>
      );
    }
    return (
      <div style={{ width: "100%", aspectRatio: "1/1", borderRadius: 8, background: "rgba(255, 255, 255, 0.06)", display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 7 }}>
        <Icon size={30} style={{ color: service.color }} />
      </div>
    );
  }
}
