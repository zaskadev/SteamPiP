// The settings screen's look, copied unchanged from the previous version of the plugin.
export const settingsStyles = `
.pip-settings-inline {width:100%;min-width:0;box-sizing:border-box}
.pip-settings-inline * {box-sizing:border-box}
.pip-settings-scroll {overflow-y:auto;overflow-x:hidden;scrollbar-width:none;overscroll-behavior:contain;scroll-padding:14px;padding:16px 14px 22px}
.pip-settings-scroll::-webkit-scrollbar {display:none}
.pip-settings-group {min-width:0;margin:0 0 20px}
.pip-settings-group h3 {font-size:11px;letter-spacing:.8px;text-transform:uppercase;color:#8ebbd7;margin:8px 0 10px;font-weight:700}
.pip-settings-card {min-width:0;border:1px solid rgba(255,255,255,.13);border-radius:14px;overflow:visible;background:radial-gradient(140% 160% at 15% 0%,rgba(255,255,255,.045),transparent 75%);box-shadow:inset 0 1px 0 rgba(255,255,255,.09)}
.pip-settings-row {display:flex;align-items:center;justify-content:space-between;gap:12px;padding:13px 12px;border-bottom:1px solid rgba(255,255,255,.06);flex-wrap:wrap;min-width:0}
.pip-settings-row:last-child {border-bottom:0}
.pip-settings-qam-position .pip-settings-label {flex:1 1 0;min-width:0}
.pip-settings-qam-position > .pip-settings-action {margin-inline:0}
.pip-settings-inline .pip-settings-row.pip-settings-qam-position {flex-wrap:wrap}
.pip-settings-label {flex:1 1 140px;min-width:0;overflow-wrap:anywhere}
.pip-settings-label strong {font-size:13px;font-weight:600;color:#e2e8f0}
.pip-settings-label small,.pip-settings-menu small,.pip-settings-select small {display:block;font-size:11px;line-height:1.5;color:#98a4b2;margin-top:5px;white-space:normal}
.pip-settings-account-actions {display:flex;flex:1 1 100%;min-width:0;flex-wrap:wrap;gap:8px}
.pip-settings-stacked {display:block}
.pip-settings-action {display:flex;align-items:center;justify-content:center;gap:8px;min-width:0;max-width:100%;min-height:32px;padding:7px 10px;border-radius:9px;font-size:12px;line-height:1.3;color:#e2e8f0;background:radial-gradient(130% 180% at 20% 0%,rgba(255,255,255,.09),transparent 75%);border:1px solid rgba(255,255,255,.13);box-shadow:inset 0 1px 0 rgba(255,255,255,.15);cursor:pointer;white-space:normal}
.pip-settings-action:is(.gpfocus,:focus,:hover,[data-focused="true"]) {background:#fff!important;color:#1a1f26!important;outline:2px solid #fff;outline-offset:-2px;border-color:#fff!important;box-shadow:0 0 10px rgba(255,255,255,.55)!important}
.pip-settings-action:is(.gpfocus,:focus,:hover,[data-focused="true"]) small {color:#354656!important}
.pip-settings-inline [aria-disabled="true"] {opacity:.45;cursor:default}
.pip-settings-shadow-slider {padding:8px 10px 12px;min-width:0;width:100%}
.pip-settings-shadow-slider .pip-glass-slider-row {max-width:100%;box-sizing:border-box}
.pip-settings-inline {container-type:inline-size}
.pip-settings-card {border:1px solid #ffffff22;border-radius:15px;background:radial-gradient(ellipse at 0% 0%,#ffffff09,transparent 75%),linear-gradient(145deg,#182027,#0e151b);box-shadow:inset 0 1px 0 #ffffff18,0 7px 20px #00000018}
.pip-settings-row:not(.pip-settings-account) {flex-wrap:nowrap}
.pip-settings-chrome {display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px 12px;align-items:center;padding:12px}
.pip-settings-chrome > .pip-settings-label {min-width:0}
.pip-settings-chrome .pip-settings-label small {margin-top:4px}
.pip-settings-chrome-actions {display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;min-width:0;margin:0}
.pip-settings-chrome-actions > .pip-settings-action {width:100%;min-width:0;min-height:32px;font-size:11px;line-height:1.3;padding:6px 9px;border-radius:9px}
.pip-settings-chrome-actions > :only-child {grid-column:1/-1;justify-self:end;width:auto}
.pip-settings-chrome:has(> .pip-settings-chrome-actions > :nth-child(2)) {grid-template-columns:minmax(0,1fr)}
.pip-settings-chrome-confirm,.pip-settings-chrome-message {grid-column:1/-1;min-width:0;border-top:1px solid #ffffff10;padding-top:10px}
.pip-settings-chrome-confirm p {margin:0 0 10px}
.pip-settings-chrome-message {margin:0}
.pip-settings-chrome-spinner {width:12px;height:12px;flex:0 0 12px;border:2px solid currentColor;border-right-color:transparent;border-radius:50%;animation:pip-chrome-spin .8s linear infinite}
@keyframes pip-chrome-spin {to {transform:rotate(360deg)}}
@media(prefers-reduced-motion:reduce) {.pip-settings-chrome-spinner {animation:none}}
.pip-settings-chrome-confirm p,.pip-settings-chrome-message {font-size:12px;line-height:1.5;color:#b7c3cf}
.pip-settings-label {overflow-wrap:normal;word-break:normal}
.pip-settings-identity {display:flex;align-items:center;gap:8px;min-width:0;font-size:12px;font-weight:650;line-height:1.35}
.pip-settings-logo {display:flex;width:20px;height:22px;align-items:center;flex:0 0 20px}
.pip-settings-logo svg {width:100%;height:100%}
.pip-settings-account {gap:7px;padding:10px;flex-wrap:nowrap}
.pip-settings-account .pip-settings-label {flex:1;min-width:0}
.pip-settings-account .pip-settings-identity {font-size:12px;line-height:1.35}
.pip-settings-account-actions {flex:0 0 auto;gap:5px;flex-wrap:nowrap}
.pip-settings-account-actions .pip-settings-action {font-size:10px;padding:6px 7px;min-height:30px;border-radius:8px;white-space:nowrap;background:linear-gradient(150deg,#ffffff0e,#ffffff02);border:1px solid #ffffff20;box-shadow:inset 0 1px 0 #ffffff15}
.pip-settings-account .pip-settings-session {margin:1px 0 0 28px;font-size:10.5px;line-height:1.35;color:#8fd19e}
.pip-settings-accounts-note {margin:0 2px 12px;font-size:11px;line-height:1.5;color:#98a4b2}
.pip-settings-account-confirm {flex-basis:100%;padding-top:7px}
.pip-settings-account:has(.pip-settings-account-confirm) {flex-wrap:wrap}
.pip-settings-account:has(.pip-settings-account-confirm) .pip-settings-label {flex-basis:100%}
.pip-settings-switch {position:relative;isolation:isolate;display:inline-flex;align-items:center;justify-content:center;flex:0 0 46px;width:46px;min-width:46px;max-width:46px;height:27px;min-height:27px;padding:3px;border-radius:20px;border:1px solid #ffffff24;background:linear-gradient(180deg,#202a33,#111920);box-shadow:inset 0 2px 5px #0009,inset 0 -1px 0 #ffffff12;cursor:pointer}
.pip-settings-switch i {position:relative;z-index:1;display:block;flex:0 0 19px;width:19px;height:19px;border-radius:50%;transform:translateX(-9px);background:linear-gradient(145deg,#e7edf2,#8997a5);border:1px solid #ffffff65;box-shadow:0 2px 4px #0008,inset 0 1px 1px #fff8;transition:transform .15s}
.pip-settings-switch[aria-checked="true"] {background:linear-gradient(160deg,#4594b5,#236180);border-color:#85c9df77;box-shadow:inset 0 1px 0 #d4f3ff50,inset 0 -2px 4px #0003,0 0 9px #429fc51f}
.pip-settings-switch[aria-checked="true"] i {transform:translateX(9px);background:linear-gradient(145deg,#fff,#c0d0dc);box-shadow:0 2px 5px #0007,inset 0 1px 1px white}
.pip-settings-switch:before {content:"";position:absolute;inset:-9px 0}
.pip-settings-switch:after {content:'';position:absolute;inset:1px 3px auto;height:9px;border-radius:18px 18px 6px 6px;background:linear-gradient(#ffffff28,transparent);pointer-events:none}
.pip-settings-switch:is(.gpfocus,:focus,:hover,[data-focused="true"]) {outline:2px solid white;outline-offset:4px}
.pip-settings-account-actions .pip-settings-action:is(.gpfocus,:focus,:hover,[data-focused="true"]) {background:#e7edf2!important;color:#101820!important}
@container (max-width:270px) {
 .pip-settings-account {flex-wrap:wrap;row-gap:8px}
 .pip-settings-account .pip-settings-label {flex-basis:100%}
 .pip-settings-account-actions {margin-left:27px}
}
@media(pointer:coarse) {
 .pip-settings-account-actions .pip-settings-action {min-height:44px}
 .pip-settings-account {flex-wrap:wrap}
 .pip-settings-account .pip-settings-label {flex-basis:100%}
 .pip-settings-account-actions {margin-left:27px}
}
@media(prefers-reduced-motion:reduce) {.pip-settings-switch i{transition:none}}
.pip-settings-row.pip-settings-service {gap:8px;padding:9px 10px;min-height:52px;box-sizing:border-box}
.pip-settings-service .pip-settings-label {flex:1 1 0}
.pip-settings-service .pip-settings-identity > :last-child {min-width:0;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere}
.pip-settings-service .pip-settings-action.pip-settings-icon {flex:0 0 32px;width:32px;height:32px;padding:0;box-sizing:border-box}
.pip-settings-service .pip-settings-icon:not(.gpfocus,:focus,:hover,[data-focused="true"]) {background:none;border-color:transparent;box-shadow:none;color:#98a4b2}
.pip-settings-grip {display:flex;align-items:center;justify-content:center;align-self:stretch;flex:0 0 34px;margin:-9px -6px -9px -10px;color:#7f8c9a;touch-action:none;cursor:grab;user-select:none;-webkit-user-select:none}
.pip-settings-service {position:relative;transition:opacity .18s}
.pip-settings-moving .pip-settings-service:not(.pip-settings-held) {opacity:.55}
.pip-settings-row.pip-settings-held {z-index:2;background:#2b3a48;border-color:transparent;border-radius:12px;box-shadow:0 10px 24px rgba(0,0,0,.55),inset 0 0 0 1px rgba(255,255,255,.4)}
.pip-settings-held .pip-settings-grip {color:#fff;cursor:grabbing}
.pip-settings-held > [data-pip-focus]:not(.pip-settings-lift) {opacity:0;pointer-events:none}
.pip-settings-place {position:absolute;right:16px;font-size:14px;font-weight:700;color:#fff}
.pip-settings-place i {font-style:normal;font-weight:500;color:#a9b6c3}
.pip-settings-lift {position:absolute;inset:0;border-radius:12px;cursor:default}
.pip-settings-lift:is(.gpfocus,:focus) {background:rgba(255,255,255,.1);box-shadow:inset 0 0 0 2px #fff}
.pip-settings-lift ~ .pip-settings-grip {z-index:1}
.pip-settings-held .pip-settings-lift {background:none;box-shadow:none}
.pip-settings-group-head {display:flex;align-items:center;justify-content:space-between;gap:10px}
.pip-settings-group .pip-settings-group-head .pip-settings-order {flex:0 0 32px;width:32px;height:28px;min-height:0;padding:0;margin:-6px 0 0}
.pip-settings-order:not(.gpfocus,:focus,:hover,[data-focused="true"]) {background:none;border-color:transparent;box-shadow:none;color:#b7c3cf}
.pip-settings-order[aria-pressed="true"]:not(.gpfocus,:focus,:hover,[data-focused="true"]) {background:rgba(255,255,255,.14);color:#fff}
.pip-settings-row.pip-settings-add {justify-content:flex-start;gap:8px;padding:9px 10px 9px 36px;min-height:46px;box-sizing:border-box;border-radius:0 0 13px 13px;font-size:12px;font-weight:650;color:#a9b6c3;cursor:pointer}
.pip-settings-add:is(.gpfocus,:focus,:hover,[data-focused="true"]) {background:#fff;color:#1a1f26}
.pip-settings-full small {font-size:11px;line-height:1.5;color:#98a4b2}
.pip-settings-menu-label {display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%}
.pip-settings-menu strong {font-size:15px}
.pip-settings-intro {color:#9ca8b5;font-size:12px;margin:0 0 16px;line-height:1.5}
.pip-updates {display:flex;flex-direction:column;gap:10px;padding-bottom:12px}
.pip-updates-versions {display:flex;align-items:center;gap:10px;padding:14px}
.pip-updates-versions.pip-has-update {background:radial-gradient(130% 180% at 20% 0%,rgba(96,165,250,.22) 0%,transparent 70%),linear-gradient(145deg,#182027,#0e151b);border-color:rgba(96,165,250,.35)}
.pip-updates-version {flex:1;min-width:0}
.pip-updates-version small {display:block;font-size:10px;letter-spacing:.8px;text-transform:uppercase;color:#8ebbd7;font-weight:700;margin-bottom:3px}
.pip-updates-version strong {display:block;font-size:17px;font-weight:700;color:#e2e8f0;overflow-wrap:anywhere}
.pip-updates-new {text-align:right}
.pip-updates-new strong {color:#8ec5ff}
.pip-updates-arrow {font-size:18px;color:#8ec5ff;flex:0 0 auto}
.pip-updates .pip-settings-group {margin:6px 0 2px}
.pip-updates-notes {padding:12px 14px;font-size:12px;line-height:1.55;color:#c9d3dd;overflow-wrap:anywhere}
.pip-updates-notes p {margin:0 0 8px}
.pip-updates-notes > :last-child {margin-bottom:0}
.pip-updates-title {display:block;font-size:13px;color:#e2e8f0;margin:0 0 8px}
.pip-updates-point {position:relative;padding-left:14px;margin:0 0 6px}
.pip-updates-point:before {content:"";position:absolute;left:2px;top:.6em;width:5px;height:5px;border-radius:50%;background:#69baff}
.pip-settings-action.pip-updates-install:not(.gpfocus,:focus,:hover,[data-focused="true"]) {background:radial-gradient(130% 180% at 20% 0%,rgba(96,165,250,.34) 0%,rgba(96,165,250,.08) 75%);border-color:rgba(96,165,250,.4);font-weight:600}
.pip-updates-pair {display:grid;grid-template-columns:1fr 1fr;gap:8px}
.pip-updates-hint,.pip-updates-state {margin:0 2px;font-size:11px;line-height:1.5;color:#98a4b2}
.pip-updates-state {font-size:12px;color:#b7c3cf}
.pip-updates-message {margin:0 2px;font-size:12px;color:#f3b77d}
.pip-settings-dot {display:inline-block;width:7px;height:7px;border-radius:50%;background:#69baff;margin-left:8px}
.pip-settings-select-label {font-size:13px;line-height:1.5;font-weight:600;color:#e2e8f0;margin-bottom:10px}
.pip-settings-select-trigger {width:100%;justify-content:space-between;text-align:left;min-height:36px}
.pip-settings-select-options {display:flex;flex-direction:column;gap:6px;padding-top:8px}
.pip-settings-select-options [aria-selected="true"] {border-color:rgba(255,255,255,.45)}
`;
