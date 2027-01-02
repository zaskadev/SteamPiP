// The panel's look, copied unchanged from the previous version of the plugin
// (panel, glass sliders and loading spinner), plus its fit to short screens.
import { fit } from "./fit.ts";

export const panelStyles = `
.pip-panel-layout {display:flex;flex-direction:column;min-width:0;box-sizing:border-box}
.pip-panel-footer {margin-top:auto;flex-shrink:0;padding:${fit(18, 2)} 12px ${fit(12, 4)};text-align:center;color:rgba(255,255,255,.35);font-size:10px;display:flex;flex-direction:column;align-items:center;gap:${fit(2, 0)}}
.pip-panel-footer-name {font-weight:600;color:rgba(255,255,255,.55);font-size:11px}
.pip-panel-footer-links {display:flex;justify-content:center;align-items:center;gap:12px;margin-top:${fit(9, 2)}}
.pip-panel-footer-link {display:flex;align-items:center;justify-content:center;box-sizing:border-box;width:30px;height:${fit(30, 26)};border-radius:8px;color:rgba(255,255,255,.5);cursor:pointer}
.pip-panel-footer-link:is(.gpfocus,:focus,:hover,[data-focused="true"]) {background:#fff;color:#1a1f26;box-shadow:0 0 10px rgba(255,255,255,.55)}
@media(max-height:639px) {.pip-panel-layout > div {margin-bottom:${fit(24, 8)}!important}}
.pip-section-actions {
    margin-bottom: ${fit(20, 8)} !important;
}
.pip-tv-note {display:flex;align-items:center;justify-content:center;gap:6px;margin:${fit(2, 0)} 0 ${fit(10, 4)};color:#9aa5b4;font-size:11px;font-weight:500;line-height:1.35;text-align:center}
.pip-tv-note svg {flex-shrink:0;width:14px;height:14px}
.pip-section-capsule-tabs {
    margin-bottom: ${fit(20, 8)} !important;
}
.pip-top-mode-section {
    margin-bottom: 14px !important;
    padding-bottom: 0 !important;
}
.pip-main-video-section {
    margin-top: 0 !important;
    padding-top: 0 !important;
}
.pip-top-pill-btn {
    min-width: 0 !important;
    box-sizing: border-box !important;
}
.pip-plugin-header-title-bar,
div:has(> .pip-header-settings-btn) {
    display: flex !important;
    align-items: center !important;
    justify-content: space-between !important;
    width: 100% !important;
    flex: 1 1 auto !important;
    box-sizing: border-box !important;
}
.pip-header-settings-btn {
    min-width: 0 !important;
    width: 32px !important;
    height: 32px !important;
    padding: 0 !important;
    border-radius: 8px !important;
}
.pip-header-settings-btn.gpfocus,
.pip-header-settings-btn:hover,
.pip-header-settings-btn:focus,
.pip-header-settings-btn:focus-visible,
.pip-header-settings-btn[data-focused="true"] {
    background: #ffffff !important;
    border-color: #ffffff !important;
    box-shadow: 0 0 12px rgba(255, 255, 255, 0.9) !important;
}
.pip-header-settings-btn.gpfocus svg,
.pip-header-settings-btn:hover svg,
.pip-header-settings-btn:focus svg,
.pip-header-settings-btn[data-focused="true"] svg {
    color: #1a1f26 !important;
    stroke: #1a1f26 !important;
}
.pip-header-btn.gpfocus,
.pip-header-btn:hover,
.pip-header-btn:focus,
.pip-header-btn:focus-visible,
.pip-header-btn[data-focused="true"],
.pip-service-btn.gpfocus,
.pip-service-btn:hover,
.pip-service-btn:focus,
.pip-service-btn:focus-visible,
.pip-service-btn[data-focused="true"],
.pip-nav-btn.gpfocus,
.pip-nav-btn:hover,
.pip-nav-btn:focus,
.pip-nav-btn:focus-visible,
.pip-nav-btn[data-focused="true"],
.pip-music-back-btn.gpfocus,
.pip-music-back-btn:hover,
.pip-music-back-btn:focus,
.pip-music-back-btn:focus-visible,
.pip-music-back-btn[data-focused="true"] {
    background: #ffffff !important;
    color: #1a1f26 !important;
    box-shadow: 0 0 14px rgba(255, 255, 255, 0.95) !important;
    outline: 2px solid #ffffff !important;
    border-color: #ffffff !important;
}
.pip-player-close-btn.pip-player-close-focused,
.pip-player-close-btn.gpfocus,
.pip-player-close-btn:focus,
.pip-player-close-btn:focus-visible,
.pip-player-close-btn[data-focused="true"],
.pip-player-close-btn:hover {
    background: #ffffff !important;
    color: #1a1f26 !important;
    border-color: #ffffff !important;
    outline: 2px solid #ffffff !important;
    outline-offset: 2px;
    box-shadow: 0 0 10px rgba(255, 255, 255, 0.55) !important;
}
.pip-header-btn.gpfocus span,
.pip-header-btn:hover span,
.pip-header-btn[data-focused="true"] span,
.pip-nav-btn.gpfocus span,
.pip-nav-btn:hover span,
.pip-nav-btn[data-focused="true"] span,
.pip-music-back-btn.gpfocus span,
.pip-music-back-btn:hover span,
.pip-music-back-btn[data-focused="true"] span {
    color: #1a1f26 !important;
}
.pip-header-btn.gpfocus svg,
.pip-header-btn.gpfocus path,
.pip-header-btn.gpfocus line,
.pip-header-btn.gpfocus polyline,
.pip-header-btn.gpfocus circle,
.pip-header-btn:hover svg,
.pip-header-btn:hover path,
.pip-header-btn:hover line,
.pip-header-btn:hover polyline,
.pip-header-btn:hover circle,
.pip-header-btn[data-focused="true"] svg,
.pip-header-btn[data-focused="true"] path,
.pip-header-btn[data-focused="true"] line,
.pip-header-btn[data-focused="true"] polyline,
.pip-header-btn[data-focused="true"] circle {
    color: #1a1f26 !important;
    stroke: #1a1f26 !important;
}
.pip-service-btn.gpfocus svg,
.pip-service-btn.gpfocus path,
.pip-service-btn.gpfocus span,
.pip-service-btn[data-focused="true"] svg,
.pip-service-btn[data-focused="true"] path,
.pip-service-btn[data-focused="true"] span,
.pip-service-btn:hover svg,
.pip-service-btn:hover path,
.pip-service-btn:hover span {
    color: #1a1f26 !important;
    fill: #1a1f26 !important;
}
.pip-mode-btn {
    border-radius: 10px !important;
    background: transparent !important;
    border: 1px solid transparent !important;
    box-shadow: none !important;
    outline: none !important;
}
.pip-tab-btn {
    border-radius: 22px !important;
    background: transparent !important;
    border: 1px solid transparent !important;
    box-shadow: none !important;
    outline: none !important;
}
.pip-mode-btn.gpfocus,
.pip-mode-btn:hover,
.pip-mode-btn:focus,
.pip-tab-btn.gpfocus,
.pip-tab-btn:hover,
.pip-tab-btn:focus {
    background: transparent !important;
    box-shadow: none !important;
    outline: none !important;
    border-color: transparent !important;
}
.pip-mode-btn.gpfocus span,
.pip-mode-btn.gpfocus svg,
.pip-mode-btn:hover span,
.pip-mode-btn:hover svg,
.pip-tab-btn.gpfocus span,
.pip-tab-btn.gpfocus svg,
.pip-tab-btn:hover span,
.pip-tab-btn:hover svg {
    color: #ffffff !important;
    fill: #ffffff !important;
    text-shadow: 0 0 8px rgba(255, 255, 255, 0.35) !important;
}
:has(.pip-tab-btn.gpfocus) .pip-tab-sliding-thumb,
:has(.pip-mode-btn.gpfocus) .pip-mode-sliding-thumb {
    border-color: #ffffff !important;
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.50), 0 0 0 1px #ffffff, 0 0 12px rgba(255, 255, 255, 0.45) !important;
}
.pip-music-btn.gpfocus,
.pip-music-btn:hover,
.pip-music-btn:focus,
.pip-music-btn:focus-visible,
.pip-music-btn[data-focused="true"],
.pip-music-tab-btn.gpfocus,
.pip-music-tab-btn:hover,
.pip-music-tab-btn:focus,
.pip-music-tab-btn:focus-visible,
.pip-music-tab-btn[data-focused="true"],
.pip-chip-btn.gpfocus,
.pip-chip-btn:hover,
.pip-chip-btn:focus,
.pip-chip-btn:focus-visible,
.pip-chip-btn[data-focused="true"],
.pip-track-item.gpfocus,
.pip-track-item:hover,
.pip-track-item:focus,
.pip-track-item:focus-visible,
.pip-track-item[data-focused="true"],
.pip-playlist-item.gpfocus,
.pip-playlist-item:hover,
.pip-playlist-item:focus,
.pip-playlist-item:focus-visible,
.pip-playlist-item[data-focused="true"],
.pip-search-tab-pill.gpfocus,
.pip-search-tab-pill:hover,
.pip-search-tab-pill:focus,
.pip-search-tab-pill:focus-visible,
.pip-search-tab-pill[data-focused="true"],
.pip-search-playlist-card.gpfocus,
.pip-search-playlist-card:hover,
.pip-search-playlist-card:focus,
.pip-search-playlist-card:focus-visible,
.pip-search-playlist-card[data-focused="true"] {
    background: #ffffff !important;
    color: #1a1f26 !important;
    box-shadow: 0 0 14px rgba(255, 255, 255, 0.9) !important;
    outline: 2px solid #ffffff !important;
    border-color: #ffffff !important;
}
.pip-music-btn.gpfocus,
.pip-music-btn:hover,
.pip-music-btn:focus,
.pip-music-btn:focus-visible,
.pip-music-btn[data-focused="true"] {
    box-shadow: 0 0 8px rgba(255, 255, 255, 0.7) !important;
}
.pip-music-btn.gpfocus svg,
.pip-music-btn:hover svg,
.pip-music-btn:focus svg,
.pip-music-btn[data-focused="true"] svg {
    stroke: #1a1f26 !important;
}
.pip-music-btn.gpfocus span,
.pip-music-btn:hover span,
.pip-music-btn:focus span,
.pip-music-btn[data-focused="true"] span,
.pip-music-btn.gpfocus svg,
.pip-music-btn:hover svg,
.pip-music-btn:focus svg,
.pip-music-btn[data-focused="true"] svg,
.pip-music-tab-btn.gpfocus span,
.pip-music-tab-btn:hover span,
.pip-music-tab-btn:focus span,
.pip-music-tab-btn[data-focused="true"] span,
.pip-chip-btn.gpfocus span,
.pip-chip-btn:hover span,
.pip-chip-btn:focus span,
.pip-chip-btn[data-focused="true"] span,
.pip-track-item.gpfocus .pip-track-title,
.pip-track-item:hover .pip-track-title,
.pip-track-item:focus .pip-track-title,
.pip-track-item[data-focused="true"] .pip-track-title,
.pip-track-item.gpfocus .pip-track-artist,
.pip-track-item:hover .pip-track-artist,
.pip-track-item:focus .pip-track-artist,
.pip-track-item[data-focused="true"] .pip-track-artist,
.pip-track-item.gpfocus .pip-track-duration,
.pip-track-item:hover .pip-track-duration,
.pip-track-item:focus .pip-track-duration,
.pip-track-item[data-focused="true"] .pip-track-duration,
.pip-playlist-item.gpfocus .pip-playlist-title,
.pip-playlist-item:hover .pip-playlist-title,
.pip-playlist-item:focus .pip-playlist-title,
.pip-playlist-item[data-focused="true"] .pip-playlist-title,
.pip-playlist-item.gpfocus .pip-playlist-sub,
.pip-playlist-item:hover .pip-playlist-sub,
.pip-playlist-item:focus .pip-playlist-sub,
.pip-playlist-item[data-focused="true"] .pip-playlist-sub,
.pip-playlist-item.gpfocus .pip-playlist-arrow,
.pip-playlist-item:hover .pip-playlist-arrow,
.pip-playlist-item:focus .pip-playlist-arrow,
.pip-playlist-item[data-focused="true"] .pip-playlist-arrow,
.pip-search-playlist-card.gpfocus .pip-search-playlist-title,
.pip-search-playlist-card:hover .pip-search-playlist-title,
.pip-search-playlist-card:focus .pip-search-playlist-title,
.pip-search-playlist-card[data-focused="true"] .pip-search-playlist-title,
.pip-search-playlist-card.gpfocus .pip-search-playlist-desc,
.pip-search-playlist-card:hover .pip-search-playlist-desc,
.pip-search-playlist-card:focus .pip-search-playlist-desc,
.pip-search-playlist-card[data-focused="true"] .pip-search-playlist-desc {
    color: #1a1f26 !important;
}
.pip-spotify-track-item.gpfocus .pip-track-play-overlay,
.pip-spotify-track-item:hover .pip-track-play-overlay,
.pip-spotify-track-item:focus .pip-track-play-overlay,
.pip-spotify-track-item[data-focused="true"] .pip-track-play-overlay,
.pip-music-container .pip-track-item.gpfocus .pip-track-play-overlay,
.pip-music-container .pip-track-item:hover .pip-track-play-overlay {
    color: #1db954 !important;
}
.pip-ytmusic-track-item.gpfocus .pip-track-play-overlay,
.pip-ytmusic-track-item:hover .pip-track-play-overlay,
.pip-ytmusic-track-item:focus .pip-track-play-overlay,
.pip-ytmusic-track-item[data-focused="true"] .pip-track-play-overlay,
.pip-ytmusic-container .pip-track-item.gpfocus .pip-track-play-overlay,
.pip-ytmusic-container .pip-track-item:hover .pip-track-play-overlay {
    color: #ff0000 !important;
}
.pip-applemusic-track-item.gpfocus .pip-track-play-overlay,
.pip-applemusic-track-item:hover .pip-track-play-overlay,
.pip-applemusic-track-item:focus .pip-track-play-overlay,
.pip-applemusic-track-item[data-focused="true"] .pip-track-play-overlay {
    color: #fc3c63 !important;
}

.pip-search-capsule {
    background: rgba(255, 255, 255, 0.07) !important;
    border: 1px solid rgba(255, 255, 255, 0.12) !important;
    border-radius: 24px !important;
    transition: all 0.2s ease !important;
}
.pip-search-capsule:focus-within,
.pip-search-capsule:hover {
    background: rgba(255, 255, 255, 0.10) !important;
    border-color: rgba(255, 255, 255, 0.35) !important;
    box-shadow: 0 0 12px rgba(255, 255, 255, 0.15) !important;
}
.pip-search-capsule:has(.gpfocus),
.pip-search-capsule:has(:focus),
.pip-search-capsule:has([data-focused="true"]) {
    background: rgba(255, 255, 255, 0.12) !important;
    border-color: #ffffff !important;
    outline: 2px solid #ffffff !important;
    box-shadow: 0 0 16px rgba(255, 255, 255, 0.45) !important;
}

.pip-music-search-wrapper {
    background: transparent !important;
    border: none !important;
    box-shadow: none !important;
    padding: 0 !important;
    margin: 0 !important;
    width: 100% !important;
    height: 100% !important;
}
.pip-music-search-wrapper .DialogInput_Wrapper {
    height: 40px !important;
    min-height: 40px !important;
    max-height: 40px !important;
    width: 100% !important;
    display: flex !important;
    align-items: center !important;
    background: transparent !important;
    border: none !important;
    box-shadow: none !important;
    padding: 0 !important;
    margin: 0 !important;
}
.pip-music-search-wrapper .DialogInput_Wrapper > input,
.pip-music-search-wrapper .DialogInput_Wrapper > input:focus,
.pip-music-search-wrapper .DialogInput_Wrapper > input:active,
.pip-music-search-wrapper .DialogInput_Wrapper > input.gpfocus,
.pip-music-search-wrapper .DialogInput_Wrapper > input.Active,
.pip-music-search-wrapper input,
.pip-music-search-wrapper input:focus,
.pip-music-search-wrapper input:active,
.pip-music-search-wrapper input.gpfocus,
.pip-music-search-wrapper input.Active {
    height: 40px !important;
    min-height: 40px !important;
    max-height: 40px !important;
    width: 100% !important;
    box-sizing: border-box !important;
    background: transparent !important;
    border: none !important;
    border-radius: 0 !important;
    color: #ffffff !important;
    padding: 0 !important;
    font-size: 13.5px !important;
    font-style: normal !important;
    line-height: 40px !important;
    outline: none !important;
    box-shadow: none !important;
    transform: none !important;
    transition: none !important;
    animation: none !important;
}
.pip-music-search-wrapper input::placeholder,
.pip-music-search-wrapper input::-webkit-input-placeholder,
.pip-music-search-wrapper .DialogInputPlaceholder::placeholder,
.pip-music-search-wrapper .DialogInputPlaceholder::-webkit-input-placeholder {
    color: #7b8694 !important;
    font-style: normal !important;
    opacity: 1 !important;
    line-height: 40px !important;
}

.pip-music-hero-play-btn {
    border-radius: 50% !important;
    padding: 0 !important;
    margin: 0 !important;
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
    text-align: center !important;
    box-sizing: border-box !important;
    transition: transform 0.12s ease, box-shadow 0.12s ease, border-color 0.12s ease !important;
}
.pip-music-hero-play-btn svg {
    display: block !important;
    margin: auto !important;
}
.pip-miniplayer-card .pip-music-hero-play-btn:is(.gpfocus,:focus,:focus-visible,[data-focused="true"],:hover) {
    transform: scale(1.10) !important;
    background: var(--pip-player-accent) !important;
    border-color: #ffffff !important;
    outline: 2px solid var(--pip-player-accent) !important;
    outline-offset: 2px !important;
    box-shadow: 0 0 14px var(--pip-player-glow) !important;
}
.pip-miniplayer-card .pip-music-hero-play-btn:is(.gpfocus,:focus,:focus-visible,[data-focused="true"],:hover) svg {
    fill: #ffffff !important;
    stroke: #ffffff !important;
}
.pip-music-account { container-type: inline-size; width:100%; box-sizing:border-box;
    border:1px solid rgba(255,255,255,.13); border-radius:16px; margin-bottom:10px;
    background:linear-gradient(135deg,var(--pip-account-tint),rgba(255,255,255,.02));
    box-shadow:inset 0 1px 0 rgba(255,255,255,.16); }
.pip-music-account-inner {display:flex;align-items:center;gap:10px;padding:10px 12px;min-width:0;}
.pip-music-account-identity {display:flex;align-items:center;gap:10px;flex:1;min-width:0;}
.pip-music-account-avatar {width:34px;height:34px;flex-shrink:0;border-radius:50%;display:flex;
    align-items:center;justify-content:center;border:1px solid var(--pip-account-accent);overflow:hidden;}
.pip-music-account-name {font-size:13.5px;font-weight:700;color:white;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.pip-music-account-state {font-size:11px;color:#bac5d1;margin-top:2px;line-height:1.4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
.pip-music-account-connected {font-size:10.5px;color:#cbd5e1;white-space:nowrap;flex-shrink:0;}
.pip-music-account-connected::before {content:"";display:inline-block;width:6px;height:6px;border-radius:50%;background:#34c759;margin-right:5px;}
.pip-music-account .pip-music-account-action {flex-shrink:0;display:flex;align-items:center;justify-content:center;
    gap:6px;border-radius:13px;padding:7px 10px;min-height:30px;box-sizing:border-box;cursor:pointer;
    background:linear-gradient(150deg,var(--pip-account-accent),var(--pip-account-tint));
    border:1px solid rgba(255,255,255,.3);color:white;font-size:11px;font-weight:700;white-space:nowrap;
    box-shadow:inset 0 1px 0 rgba(255,255,255,.25);}
.pip-music-account .pip-music-account-action:is(.gpfocus,:focus,:focus-visible,[data-focused="true"],:hover) {
    background:#fff !important;color:#18212b !important;border-color:#fff !important;
    outline:none !important;box-shadow:0 0 9px rgba(255,255,255,.55) !important;}
.pip-music-account-checking {cursor:wait;opacity:.9;}
.pip-music-account-action[aria-disabled="true"] {cursor:wait;opacity:.8;}
@container (max-width:260px) {.pip-music-account-inner {flex-wrap:wrap;}
    .pip-music-account-identity {flex-basis:100%;}.pip-music-account-action {margin-left:auto;}}
.pip-cookies {border:1px solid rgba(255,255,255,.13);border-radius:16px;margin-bottom:12px;padding:12px;box-sizing:border-box;
    background:linear-gradient(135deg,#ff000020,rgba(255,255,255,.02));box-shadow:inset 0 1px 0 rgba(255,255,255,.16);}
.pip-cookies-title {font-size:13.5px;font-weight:700;color:white;margin-bottom:4px;}
.pip-cookies-text {font-size:11.5px;line-height:1.4;color:#bac5d1;margin-bottom:10px;}
.pip-cookies-answers {display:flex;gap:8px;}
.pip-cookies-btn {flex:1 1 0;min-width:0;display:flex;align-items:center;justify-content:center;min-height:34px;box-sizing:border-box;
    border-radius:12px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.22);color:white;font-size:12px;font-weight:700;white-space:nowrap;cursor:pointer;}
.pip-cookies-more {width:fit-content;margin:8px auto 0;padding:4px 10px;border-radius:9px;color:#bac5d1;font-size:11px;text-decoration:underline;cursor:pointer;}
:is(.pip-cookies-btn,.pip-cookies-more):is(.gpfocus,:focus,:focus-visible,[data-focused="true"],:hover) {
    background:#fff !important;color:#18212b !important;border-color:#fff !important;outline:none !important;box-shadow:0 0 9px rgba(255,255,255,.55) !important;}


/* ==========================================================================
   STEP BUTTONS (Anterior / Siguiente)
   ========================================================================== */
.pip-player-step-btn {
    border-radius: 50% !important;
    padding: 0 !important;
    margin: 0 !important;
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
    box-sizing: border-box !important;
    transition: transform 0.12s ease, background 0.12s ease, box-shadow 0.12s ease, border-color 0.12s ease, outline 0.12s ease !important;
}
.pip-player-step-btn svg {
    display: block !important;
    margin: auto !important;
}
.pip-spotify-player-card .pip-player-step-btn.gpfocus,
.pip-spotify-player-card .pip-player-step-btn:focus,
.pip-spotify-player-card .pip-player-step-btn:focus-visible,
.pip-spotify-player-card .pip-player-step-btn[data-focused="true"],
.pip-spotify-player-card .pip-player-step-btn:hover,
.pip-music-container .pip-player-step-btn.gpfocus,
.pip-music-container .pip-player-step-btn:focus,
.pip-music-container .pip-player-step-btn:focus-visible,
.pip-music-container .pip-player-step-btn[data-focused="true"],
.pip-music-container .pip-player-step-btn:hover {
    transform: scale(1.10) !important;
    background: rgba(255, 255, 255, 0.20) !important;
    border-color: #ffffff !important;
    outline: 2px solid #1db954 !important;
    outline-offset: 2px !important;
    box-shadow: 0 0 12px rgba(29, 185, 84, 0.75) !important;
}

.pip-ytmusic-step-btn.gpfocus,
.pip-ytmusic-step-btn:focus,
.pip-ytmusic-step-btn:focus-visible,
.pip-ytmusic-step-btn[data-focused="true"],
.pip-ytmusic-step-btn:hover,
.pip-ytmusic-player-card .pip-player-step-btn.gpfocus,
.pip-ytmusic-player-card .pip-player-step-btn:focus,
.pip-ytmusic-player-card .pip-player-step-btn:focus-visible,
.pip-ytmusic-player-card .pip-player-step-btn[data-focused="true"],
.pip-ytmusic-player-card .pip-player-step-btn:hover,
.pip-ytmusic-container .pip-player-step-btn.gpfocus,
.pip-ytmusic-container .pip-player-step-btn:focus,
.pip-ytmusic-container .pip-player-step-btn:focus-visible,
.pip-ytmusic-container .pip-player-step-btn[data-focused="true"],
.pip-ytmusic-container .pip-player-step-btn:hover {
    transform: scale(1.10) !important;
    background: rgba(255, 255, 255, 0.20) !important;
    border-color: #ffffff !important;
    outline: 2px solid #ff0000 !important;
    outline-offset: 2px !important;
    box-shadow: 0 0 12px rgba(255, 0, 0, 0.75) !important;
}

.pip-applemusic-step-btn.gpfocus,
.pip-applemusic-step-btn:focus,
.pip-applemusic-step-btn:focus-visible,
.pip-applemusic-step-btn[data-focused="true"],
.pip-applemusic-step-btn:hover,
.pip-applemusic-player-card .pip-player-step-btn.gpfocus,
.pip-applemusic-player-card .pip-player-step-btn:focus,
.pip-applemusic-player-card .pip-player-step-btn:focus-visible,
.pip-applemusic-player-card .pip-player-step-btn[data-focused="true"],
.pip-applemusic-player-card .pip-player-step-btn:hover {
    transform: scale(1.10) !important;
    background: rgba(255, 255, 255, 0.20) !important;
    border-color: #ffffff !important;
    outline: 2px solid #fc3c63 !important;
    outline-offset: 2px !important;
    box-shadow: 0 0 12px rgba(252, 60, 99, 0.75) !important;
}

/* ==========================================================================
   SUB BUTTONS (Aleatorio / Repetir)
   ========================================================================== */
.pip-player-sub-btn {
    border-radius: 50% !important;
    padding: 0 !important;
    margin: 0 !important;
    display: flex !important;
    align-items: center !important;
    justify-content: center !important;
    box-sizing: border-box !important;
    transition: transform 0.12s ease, background 0.12s ease, box-shadow 0.12s ease, outline 0.12s ease !important;
}
.pip-player-sub-btn svg {
    display: block !important;
    margin: auto !important;
}
.pip-spotify-player-card .pip-player-sub-btn.gpfocus,
.pip-spotify-player-card .pip-player-sub-btn:focus,
.pip-spotify-player-card .pip-player-sub-btn:focus-visible,
.pip-spotify-player-card .pip-player-sub-btn[data-focused="true"],
.pip-spotify-player-card .pip-player-sub-btn:hover,
.pip-music-container .pip-player-sub-btn.gpfocus,
.pip-music-container .pip-player-sub-btn:focus,
.pip-music-container .pip-player-sub-btn:focus-visible,
.pip-music-container .pip-player-sub-btn[data-focused="true"],
.pip-music-container .pip-player-sub-btn:hover {
    transform: scale(1.14) !important;
    background: rgba(255, 255, 255, 0.15) !important;
    outline: 2px solid #1db954 !important;
    outline-offset: 2px !important;
    box-shadow: 0 0 12px rgba(29, 185, 84, 0.70) !important;
}

.pip-ytmusic-sub-btn.gpfocus,
.pip-ytmusic-sub-btn:focus,
.pip-ytmusic-sub-btn:focus-visible,
.pip-ytmusic-sub-btn[data-focused="true"],
.pip-ytmusic-sub-btn:hover,
.pip-ytmusic-player-card .pip-player-sub-btn.gpfocus,
.pip-ytmusic-player-card .pip-player-sub-btn:focus,
.pip-ytmusic-player-card .pip-player-sub-btn:focus-visible,
.pip-ytmusic-player-card .pip-player-sub-btn[data-focused="true"],
.pip-ytmusic-player-card .pip-player-sub-btn:hover,
.pip-ytmusic-container .pip-player-sub-btn.gpfocus,
.pip-ytmusic-container .pip-player-sub-btn:focus,
.pip-ytmusic-container .pip-player-sub-btn:focus-visible,
.pip-ytmusic-container .pip-player-sub-btn[data-focused="true"],
.pip-ytmusic-container .pip-player-sub-btn:hover {
    transform: scale(1.14) !important;
    background: rgba(255, 255, 255, 0.15) !important;
    outline: 2px solid #ff0000 !important;
    outline-offset: 2px !important;
    box-shadow: 0 0 12px rgba(255, 0, 0, 0.70) !important;
}

.pip-applemusic-sub-btn.gpfocus,
.pip-applemusic-sub-btn:focus,
.pip-applemusic-sub-btn:focus-visible,
.pip-applemusic-sub-btn[data-focused="true"],
.pip-applemusic-sub-btn:hover,
.pip-applemusic-player-card .pip-player-sub-btn.gpfocus,
.pip-applemusic-player-card .pip-player-sub-btn:focus,
.pip-applemusic-player-card .pip-player-sub-btn:focus-visible,
.pip-applemusic-player-card .pip-player-sub-btn[data-focused="true"],
.pip-applemusic-player-card .pip-player-sub-btn:hover {
    transform: scale(1.14) !important;
    background: rgba(255, 255, 255, 0.15) !important;
    outline: 2px solid #fc3c63 !important;
    outline-offset: 2px !important;
    box-shadow: 0 0 12px rgba(252, 60, 99, 0.70) !important;
}

/* ==========================================================================
   PROGRESS BAR & VOLUME SLIDERS
   ========================================================================== */
.pip-music-progress-bar,
.pip-music-volume-slider {
    border-radius: 6px !important;
    transition: outline 0.12s ease, box-shadow 0.12s ease, background 0.12s ease !important;
}
.pip-music-progress-bar.gpfocus,
.pip-music-progress-bar:focus,
.pip-music-progress-bar:hover,
.pip-music-progress-bar[data-focused="true"],
.pip-music-volume-slider.gpfocus,
.pip-music-volume-slider:focus,
.pip-music-volume-slider:hover,
.pip-music-volume-slider[data-focused="true"] {
    outline: 2px solid #ffffff !important;
    outline-offset: 2px !important;
    border-radius: 6px !important;
    background: rgba(255, 255, 255, 0.12) !important;
    box-shadow: 0 0 10px rgba(255, 255, 255, 0.5) !important;
}
.pip-music-progress-bar.gpfocus .pip-progress-track,
.pip-music-progress-bar:focus .pip-progress-track,
.pip-music-progress-bar:hover .pip-progress-track,
.pip-music-progress-bar[data-focused="true"] .pip-progress-track,
.pip-music-volume-slider.gpfocus .pip-volume-track,
.pip-music-volume-slider:focus .pip-volume-track,
.pip-music-volume-slider:hover .pip-volume-track,
.pip-music-volume-slider[data-focused="true"] .pip-volume-track {
    background: rgba(255, 255, 255, 0.35) !important;
}
.pip-spotify-player-card .pip-music-progress-bar.gpfocus .pip-progress-fill,
.pip-spotify-player-card .pip-music-progress-bar:focus .pip-progress-fill,
.pip-spotify-player-card .pip-music-progress-bar:focus-visible .pip-progress-fill,
.pip-spotify-player-card .pip-music-progress-bar[data-focused="true"] .pip-progress-fill,
.pip-spotify-player-card .pip-music-volume-slider.gpfocus .pip-volume-fill,
.pip-spotify-player-card .pip-music-volume-slider:focus .pip-volume-fill,
.pip-spotify-player-card .pip-music-volume-slider:focus-visible .pip-volume-fill,
.pip-spotify-player-card .pip-music-volume-slider[data-focused="true"] .pip-volume-fill,
.pip-music-container .pip-music-progress-bar.gpfocus .pip-progress-fill,
.pip-music-container .pip-music-progress-bar:focus .pip-progress-fill,
.pip-music-container .pip-music-progress-bar[data-focused="true"] .pip-progress-fill,
.pip-music-container .pip-music-volume-slider.gpfocus .pip-volume-fill,
.pip-music-container .pip-music-volume-slider:focus .pip-volume-fill,
.pip-music-container .pip-music-volume-slider[data-focused="true"] .pip-volume-fill {
    background: #1db954 !important;
    box-shadow: 0 0 8px rgba(29, 185, 84, 0.4) !important;
}

.pip-ytmusic-progress-bar.gpfocus .pip-progress-fill,
.pip-ytmusic-progress-bar:focus .pip-progress-fill,
.pip-ytmusic-progress-bar:focus-visible .pip-progress-fill,
.pip-ytmusic-progress-bar[data-focused="true"] .pip-progress-fill,
.pip-ytmusic-volume-slider.gpfocus .pip-volume-fill,
.pip-ytmusic-volume-slider:focus .pip-volume-fill,
.pip-ytmusic-volume-slider:focus-visible .pip-volume-fill,
.pip-ytmusic-volume-slider[data-focused="true"] .pip-volume-fill,
.pip-ytmusic-player-card .pip-music-progress-bar.gpfocus .pip-progress-fill,
.pip-ytmusic-player-card .pip-music-progress-bar:focus .pip-progress-fill,
.pip-ytmusic-player-card .pip-music-progress-bar:focus-visible .pip-progress-fill,
.pip-ytmusic-player-card .pip-music-progress-bar[data-focused="true"] .pip-progress-fill,
.pip-ytmusic-player-card .pip-music-volume-slider.gpfocus .pip-volume-fill,
.pip-ytmusic-player-card .pip-music-volume-slider:focus .pip-volume-fill,
.pip-ytmusic-player-card .pip-music-volume-slider:focus-visible .pip-volume-fill,
.pip-ytmusic-player-card .pip-music-volume-slider[data-focused="true"] .pip-volume-fill,
.pip-ytmusic-container .pip-music-progress-bar.gpfocus .pip-progress-fill,
.pip-ytmusic-container .pip-music-progress-bar:focus .pip-progress-fill,
.pip-ytmusic-container .pip-music-progress-bar[data-focused="true"] .pip-progress-fill,
.pip-ytmusic-container .pip-music-volume-slider.gpfocus .pip-volume-fill,
.pip-ytmusic-container .pip-music-volume-slider:focus .pip-volume-fill,
.pip-ytmusic-container .pip-music-volume-slider[data-focused="true"] .pip-volume-fill {
    background: #ff0000 !important;
    box-shadow: 0 0 8px rgba(255, 0, 0, 0.5) !important;
}

.pip-applemusic-progress-bar.gpfocus .pip-progress-fill,
.pip-applemusic-progress-bar:focus .pip-progress-fill,
.pip-applemusic-progress-bar:focus-visible .pip-progress-fill,
.pip-applemusic-progress-bar[data-focused="true"] .pip-progress-fill,
.pip-applemusic-volume-slider.gpfocus .pip-volume-fill,
.pip-applemusic-volume-slider:focus .pip-volume-fill,
.pip-applemusic-volume-slider:focus-visible .pip-volume-fill,
.pip-applemusic-volume-slider[data-focused="true"] .pip-volume-fill,
.pip-applemusic-player-card .pip-music-progress-bar.gpfocus .pip-progress-fill,
.pip-applemusic-player-card .pip-music-progress-bar:focus .pip-progress-fill,
.pip-applemusic-player-card .pip-music-progress-bar:focus-visible .pip-progress-fill,
.pip-applemusic-player-card .pip-music-progress-bar[data-focused="true"] .pip-progress-fill,
.pip-applemusic-player-card .pip-music-volume-slider.gpfocus .pip-volume-fill,
.pip-applemusic-player-card .pip-music-volume-slider:focus .pip-volume-fill,
.pip-applemusic-player-card .pip-music-volume-slider:focus-visible .pip-volume-fill,
.pip-applemusic-player-card .pip-music-volume-slider[data-focused="true"] .pip-volume-fill {
    background: #fc3c63 !important;
    box-shadow: 0 0 8px rgba(252, 60, 99, 0.5) !important;
}

.pip-music-progress-bar.gpfocus .pip-progress-thumb,
.pip-music-progress-bar:focus .pip-progress-thumb,
.pip-music-progress-bar:hover .pip-progress-thumb,
.pip-music-progress-bar[data-focused="true"] .pip-progress-thumb,
.pip-music-volume-slider.gpfocus .pip-volume-thumb,
.pip-music-volume-slider:focus .pip-volume-thumb,
.pip-music-volume-slider:hover .pip-volume-thumb,
.pip-music-volume-slider[data-focused="true"] .pip-volume-thumb {
    background: #ffffff !important;
    transform: scale(1.15) !important;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.4), 0 0 4px rgba(255, 255, 255, 0.35) !important;
}
.pip-spotify-player-card .pip-music-progress-bar.pip-slider-active,
.pip-spotify-player-card .pip-music-volume-slider.pip-slider-active,
.pip-music-container .pip-music-progress-bar.pip-slider-active,
.pip-music-container .pip-music-volume-slider.pip-slider-active {
    outline: 2px solid #1db954 !important;
    outline-offset: 2px !important;
    border-radius: 6px !important;
    background: rgba(29, 185, 84, 0.16) !important;
    box-shadow: 0 0 10px rgba(29, 185, 84, 0.45) !important;
}
.pip-spotify-player-card .pip-music-progress-bar.pip-slider-active .pip-progress-fill,
.pip-spotify-player-card .pip-music-volume-slider.pip-slider-active .pip-volume-fill,
.pip-music-container .pip-music-progress-bar.pip-slider-active .pip-progress-fill,
.pip-music-container .pip-music-volume-slider.pip-slider-active .pip-volume-fill {
    background: #1db954 !important;
    box-shadow: 0 0 8px rgba(29, 185, 84, 0.5) !important;
}
.pip-spotify-player-card .pip-music-progress-bar.pip-slider-active .pip-progress-thumb,
.pip-spotify-player-card .pip-music-volume-slider.pip-slider-active .pip-volume-thumb,
.pip-music-container .pip-music-progress-bar.pip-slider-active .pip-progress-thumb,
.pip-music-container .pip-music-volume-slider.pip-slider-active .pip-volume-thumb {
    background: #ffffff !important;
    transform: scale(1.18) !important;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.4), 0 0 5px rgba(29, 185, 84, 0.45) !important;
}

/* Estado Activo al pulsar A en YouTube Music */
.pip-ytmusic-progress-bar.pip-slider-active,
.pip-ytmusic-volume-slider.pip-slider-active,
.pip-ytmusic-player-card .pip-music-progress-bar.pip-slider-active,
.pip-ytmusic-player-card .pip-music-volume-slider.pip-slider-active,
.pip-ytmusic-container .pip-music-progress-bar.pip-slider-active,
.pip-ytmusic-container .pip-music-volume-slider.pip-slider-active {
    outline: 2px solid #ff0000 !important;
    outline-offset: 2px !important;
    border-radius: 6px !important;
    background: rgba(255, 0, 0, 0.16) !important;
    box-shadow: 0 0 10px rgba(255, 0, 0, 0.45) !important;
}
.pip-ytmusic-progress-bar.pip-slider-active .pip-progress-fill,
.pip-ytmusic-volume-slider.pip-slider-active .pip-volume-fill,
.pip-ytmusic-player-card .pip-music-progress-bar.pip-slider-active .pip-progress-fill,
.pip-ytmusic-player-card .pip-music-volume-slider.pip-slider-active .pip-volume-fill,
.pip-ytmusic-container .pip-music-progress-bar.pip-slider-active .pip-progress-fill,
.pip-ytmusic-container .pip-music-volume-slider.pip-slider-active .pip-volume-fill {
    background: #ff0000 !important;
    box-shadow: 0 0 8px rgba(255, 0, 0, 0.6) !important;
}
.pip-ytmusic-progress-bar.pip-slider-active .pip-progress-thumb,
.pip-ytmusic-volume-slider.pip-slider-active .pip-volume-thumb,
.pip-ytmusic-player-card .pip-music-progress-bar.pip-slider-active .pip-progress-thumb,
.pip-ytmusic-player-card .pip-music-volume-slider.pip-slider-active .pip-volume-thumb,
.pip-ytmusic-container .pip-music-progress-bar.pip-slider-active .pip-progress-thumb,
.pip-ytmusic-container .pip-music-volume-slider.pip-slider-active .pip-volume-thumb {
    background: #ffffff !important;
    transform: scale(1.18) !important;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.4), 0 0 5px rgba(255, 0, 0, 0.5) !important;
}

/* Estado Activo al pulsar A en Apple Music */
.pip-applemusic-progress-bar.pip-slider-active,
.pip-applemusic-volume-slider.pip-slider-active,
.pip-applemusic-player-card .pip-music-progress-bar.pip-slider-active,
.pip-applemusic-player-card .pip-music-volume-slider.pip-slider-active {
    outline: 2px solid #fc3c63 !important;
    outline-offset: 2px !important;
    border-radius: 6px !important;
    background: rgba(252, 60, 99, 0.16) !important;
    box-shadow: 0 0 10px rgba(252, 60, 99, 0.45) !important;
}
.pip-applemusic-progress-bar.pip-slider-active .pip-progress-fill,
.pip-applemusic-volume-slider.pip-slider-active .pip-volume-fill,
.pip-applemusic-player-card .pip-music-progress-bar.pip-slider-active .pip-progress-fill,
.pip-applemusic-player-card .pip-music-volume-slider.pip-slider-active .pip-volume-fill {
    background: #fc3c63 !important;
    box-shadow: 0 0 8px rgba(252, 60, 99, 0.6) !important;
}
.pip-applemusic-progress-bar.pip-slider-active .pip-progress-thumb,
.pip-applemusic-volume-slider.pip-slider-active .pip-volume-thumb,
.pip-applemusic-player-card .pip-music-progress-bar.pip-slider-active .pip-progress-thumb,
.pip-applemusic-player-card .pip-music-volume-slider.pip-slider-active .pip-volume-thumb {
    background: #ffffff !important;
    transform: scale(1.18) !important;
    box-shadow: 0 1px 4px rgba(0, 0, 0, 0.4), 0 0 5px rgba(252, 60, 99, 0.5) !important;
}

.pip-nav-btn.gpfocus svg,
.pip-nav-btn.gpfocus path,
.pip-nav-btn.gpfocus line,
.pip-nav-btn.gpfocus polyline,
.pip-nav-btn:hover svg,
.pip-nav-btn:hover path,
.pip-nav-btn:hover line,
.pip-nav-btn:hover polyline,
.pip-nav-btn:focus svg,
.pip-nav-btn:focus path,
.pip-nav-btn:focus line,
.pip-nav-btn:focus polyline {
    color: #1a1f26 !important;
    stroke: #1a1f26 !important;
}

            .pip-glass-slider-row {
    user-select: none;
    -webkit-user-select: none;
    touch-action: none;
    background: transparent;
    border: 1px solid transparent;
    border-radius: 13px !important;
    box-shadow: none;
    transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
}
.pip-glass-slider-row.gpfocus,
.pip-glass-slider-row:hover,
.pip-glass-slider-row:focus {
    background: rgba(255, 255, 255, 0.05) !important;
    border: 1px solid rgba(255, 255, 255, 0.13) !important;
    border-radius: 13px !important;
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.14) !important;
    backdrop-filter: blur(12px) !important;
    -webkit-backdrop-filter: blur(12px) !important;
    outline: none !important;
}
.pip-glass-slider-row.pip-glass-slider-active,
.pip-glass-slider-row.pip-glass-slider-active:hover,
.pip-glass-slider-row.pip-glass-slider-active:focus,
.pip-glass-slider-row.pip-glass-slider-active.gpfocus {
    background: rgba(255, 255, 255, 0.11) !important;
    border: 1px solid rgba(255, 255, 255, 0.28) !important;
    border-radius: 13px !important;
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.35), 0 3px 10px rgba(0, 0, 0, 0.25) !important;
    backdrop-filter: blur(12px) !important;
    -webkit-backdrop-filter: blur(12px) !important;
    outline: none !important;
}
.pip-glass-slider-row.gpfocus .pip-slider-label,
.pip-glass-slider-row:hover .pip-slider-label,
.pip-glass-slider-row:focus .pip-slider-label,
.pip-glass-slider-row.pip-glass-slider-active .pip-slider-label {
    color: #ffffff !important;
    font-weight: 600 !important;
    text-shadow: none !important;
}
.pip-glass-slider-row.gpfocus .pip-slider-val,
.pip-glass-slider-row:hover .pip-slider-val,
.pip-glass-slider-row:focus .pip-slider-val,
.pip-glass-slider-row.pip-glass-slider-active .pip-slider-val {
    color: #ffffff !important;
    font-weight: 700 !important;
    text-shadow: none !important;
}
.pip-glass-slider-row.gpfocus .pip-glass-track,
.pip-glass-slider-row:focus .pip-glass-track {
    background: rgba(255, 255, 255, 0.16) !important;
}
.pip-glass-slider-row.pip-glass-slider-active .pip-glass-track {
    background: rgba(255, 255, 255, 0.22) !important;
}
.pip-glass-slider-row.gpfocus .pip-glass-thumb,
.pip-glass-slider-row:hover .pip-glass-thumb {
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.5) !important;
}
.pip-glass-slider-row.pip-glass-slider-active .pip-glass-thumb {
    transform: translate(-50%, -50%) scale(1.18) !important;
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.6) !important;
}

/* ==========================================================================
   ANIMACIÓN DE APERTURA COMPARTIDA POR LOS CINCO SERVICIOS MUSICALES
   Apertura fluida 60 FPS / Retorno limpio e instantáneo al menú
   ========================================================================== */
.pip-music-slot {
    width: 100% !important;
    box-sizing: border-box !important;
}

.pip-music-morph-panel {
    width: 100% !important;
    box-sizing: border-box !important;
    transform-origin: top center !important;
    will-change: transform, opacity !important;
}

.pip-music-morph-panel.pip-music-morph-enter {
    animation: pipMusicMorphEnter 0.28s cubic-bezier(0.16, 1, 0.3, 1) forwards !important;
}

@keyframes pipMusicMorphEnter {
    0% {
        opacity: 0;
        transform: scale(0.96) translate3d(0, -10px, 0);
    }
    100% {
        opacity: 1;
        transform: scale(1) translate3d(0, 0, 0);
    }
}

/* Revelación suave escalonada de los elementos del reproductor */
.pip-music-morph-enter .pip-miniplayer-card,
.pip-music-morph-enter .pip-profile-header-card,
.pip-music-morph-enter .pip-search-card-frame,
.pip-music-morph-enter .pip-search-tab-pill {
    animation: pipMusicElemReveal 0.24s cubic-bezier(0.16, 1, 0.3, 1) backwards !important;
}

@keyframes pipMusicElemReveal {
    0% {
        opacity: 0;
        transform: translate3d(0, 5px, 0);
    }
    100% {
        opacity: 1;
        transform: translate3d(0, 0, 0);
    }
}
@keyframes pip-load-spin {to {transform:rotate(360deg)}}
.pip-load-indicator {position:absolute;right:14px;top:50%;transform:translateY(-50%);width:16px;height:16px;color:inherit;pointer-events:none}
.pip-load-indicator::before,.pip-load-indicator::after {content:"";position:absolute;inset:0;box-sizing:border-box;border-radius:50%}
.pip-load-indicator::before {border:2px solid currentColor;opacity:.24}
.pip-load-indicator::after {border:2px solid transparent;border-top-color:currentColor;border-right-color:currentColor;opacity:.95;animation:pip-load-spin .85s linear infinite}
@media(prefers-reduced-motion:reduce){.pip-load-indicator::after{animation:none}}
`;
