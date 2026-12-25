# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""What runs inside Steam's browser while the plugin follows it: the floating
«Restore in PiP» button and the notes the page sends the plugin.

Notes go through a DevTools binding, never a timer: one when the video's second
changes (at most once a second), on play/pause/fullscreen, when the button is
pressed and when the page is hidden (the user left the browser).
"""
import json

from .player import WATCHING


def browser_script(binding: str, label: str, busy_label: str) -> str:
    return (_SCRIPT
            .replace("__BINDING__", json.dumps(binding))
            .replace("__LABEL__", json.dumps(label))
            .replace("__BUSY__", json.dumps(busy_label))
            .replace("WATCHING", WATCHING))


def reset_button_script() -> str:
    return "window.__steamPipBrowser?.reset()"


# The button's look is the previous version's, unchanged.
_SCRIPT = r"""(() => {
    if (window !== window.top || window.__steamPipBrowser) return;
    const binding = __BINDING__, label = __LABEL__, busy = __BUSY__;
    const send = (kind, state) => { try { window[binding](JSON.stringify({kind, state})); } catch (_) {} };
    const cleanups = [];
    const listen = (target, type, fn, options) => {
        target.addEventListener(type, fn, options);
        cleanups.push(() => target.removeEventListener(type, fn, options));
    };

    // ---- Where the video is -------------------------------------------------
    const advert = () => !!document.querySelector('.ad-showing, .ad-interrupting');
    let lastTime = null, lastSecond = -1, pausedByReveal = false, revealedAt = 0;
    const state = () => {
        const v = document.querySelector('video');
        const mp = document.querySelector('#movie_player');
        let live = null;
        try { const data = mp?.getVideoData?.(); if (typeof data?.isLive === 'boolean') live = data.isLive; } catch (_) {}
        if (live === null) live = !!v && (v.duration === Infinity || (v.readyState > 0 && !v.duration));
        if (v && !advert() && !live && v.currentTime > 0) lastTime = v.currentTime;
        return {
            url: location.href, time: live ? null : lastTime, live, video: WATCHING,
            paused: v ? (advert() || pausedByReveal ? false : v.paused) : null,
            fullscreen: mp && typeof mp.isFullscreen === 'function' ? mp.isFullscreen() : !!document.fullscreenElement,
        };
    };
    const report = () => send('state', state());
    listen(document, 'timeupdate', event => {
        if (!(event.target instanceof HTMLVideoElement)) return;
        const second = Math.floor(event.target.currentTime || 0);
        if (second !== lastSecond) { lastSecond = second; report(); }
    }, true);
    for (const type of ['play', 'pause', 'seeked', 'loadeddata'])
        listen(document, type, event => { if (event.target instanceof HTMLVideoElement) report(); }, true);
    listen(document, 'fullscreenchange', report);
    listen(window, 'yt-navigate-finish', report);
    listen(document, 'visibilitychange', () => { if (document.visibilityState === 'hidden') send('hidden', state()); });

    // ---- Floating button ----------------------------------------------------
    const btn = document.createElement('div');
    btn.id = '__steampip_restore__';
    const svgNs = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNs, 'svg');
    for (const [k, v] of Object.entries({width: 15, height: 15, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
        'stroke-width': 2.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round'})) svg.setAttribute(k, v);
    const rect = (attrs) => { const r = document.createElementNS(svgNs, 'rect'); for (const [k, v] of Object.entries(attrs)) r.setAttribute(k, v); return r; };
    svg.append(rect({x: 2, y: 2, width: 20, height: 20, rx: 3, ry: 3}),
        rect({x: 11, y: 11, width: 9, height: 9, rx: 1.5, ry: 1.5, fill: '#1a9fff', stroke: '#1a9fff'}));
    const text = document.createElement('span');
    text.textContent = label;
    btn.append(svg, text);
    const style = (name, value) => btn.style.setProperty(name, value, 'important');
    Object.entries({
        position: 'fixed', top: '24px', right: '24px', 'z-index': '2147483647', display: 'flex', 'align-items': 'center',
        gap: '8px', padding: '8px 14px', background: 'rgba(18, 22, 30, 0.88)', color: '#ffffff',
        border: '1px solid rgba(255, 255, 255, 0.25)', 'border-radius': '20px',
        'box-shadow': '0 4px 14px rgba(0, 0, 0, 0.55), 0 0 1px rgba(255, 255, 255, 0.3)',
        'font-family': '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif', 'font-size': '13px',
        'font-weight': '600', cursor: 'grab', 'user-select': 'none', '-webkit-user-select': 'none',
        'touch-action': 'none', opacity: '0.85', transition: 'opacity 0.35s ease, transform 0.1s ease',
    }).forEach(([name, value]) => style(name, value));
    try {
        const saved = JSON.parse(sessionStorage.getItem('__steampip_restore_pos__') || 'null');
        if (typeof saved?.top === 'number' && typeof saved?.left === 'number') {
            style('top', Math.max(10, Math.min(innerHeight - 50, saved.top)) + 'px');
            style('left', Math.max(10, Math.min(innerWidth - 150, saved.left)) + 'px');
            style('right', 'auto');
        }
    } catch (_) {}

    // Drag to move it (finger or trackpad); a press without moving restores.
    let dragging = false, moved = false, startX = 0, startY = 0, fromLeft = 0, fromTop = 0;
    const start = (x, y) => {
        dragging = true; moved = false; startX = x; startY = y;
        const r = btn.getBoundingClientRect(); fromLeft = r.left; fromTop = r.top;
        btn.style.cursor = 'grabbing'; btn.style.transition = 'none';
    };
    const move = (x, y) => {
        if (!dragging) return;
        if (Math.hypot(x - startX, y - startY) > 5) moved = true;
        if (!moved) return;
        style('left', Math.max(10, Math.min(innerWidth - btn.offsetWidth - 10, fromLeft + x - startX)) + 'px');
        style('top', Math.max(10, Math.min(innerHeight - btn.offsetHeight - 10, fromTop + y - startY)) + 'px');
        style('right', 'auto');
    };
    const end = () => {
        if (!dragging) return;
        dragging = false;
        btn.style.cursor = 'grab'; btn.style.transition = 'opacity 0.35s ease, transform 0.1s ease';
        if (moved) {
            const r = btn.getBoundingClientRect();
            try { sessionStorage.setItem('__steampip_restore_pos__', JSON.stringify({top: r.top, left: r.left})); } catch (_) {}
        }
    };
    listen(btn, 'mousedown', e => { start(e.clientX, e.clientY); e.preventDefault(); });
    listen(window, 'mousemove', e => move(e.clientX, e.clientY));
    listen(window, 'mouseup', end);
    listen(btn, 'touchstart', e => { if (e.touches[0]) start(e.touches[0].clientX, e.touches[0].clientY); }, {passive: true});
    listen(window, 'touchmove', e => { if (e.touches[0]) move(e.touches[0].clientX, e.touches[0].clientY); }, {passive: true});
    listen(window, 'touchend', end);

    let pressed = false;
    listen(btn, 'click', () => {
        if (moved || pressed) return;
        pressed = true;
        text.textContent = busy;
        style('pointer-events', 'none'); style('opacity', '1');
        send('restore', state());
    });

    // In fullscreen the button fades out after 3 s and comes back on any touch
    // or movement. The touch that brings it back may land on the video and
    // pause it (YouTube): that pause is not the user's, so it is not carried.
    const isFull = () => !!document.fullscreenElement;
    let hideTimer = null;
    const wake = () => {
        if (btn.style.opacity === '0') revealedAt = Date.now();
        if (!pressed) { style('opacity', '0.85'); style('pointer-events', 'auto'); }
        clearTimeout(hideTimer);
        if (isFull()) hideTimer = setTimeout(() => {
            if (isFull() && !dragging && !pressed) { style('opacity', '0'); style('pointer-events', 'none'); }
        }, 3000);
    };
    listen(document, 'pause', e => { if (e.target instanceof HTMLVideoElement && Date.now() - revealedAt < 1500) pausedByReveal = true; }, true);
    listen(document, 'play', e => { if (e.target instanceof HTMLVideoElement) pausedByReveal = false; }, true);
    for (const type of ['mousemove', 'touchstart', 'mousedown', 'keydown'])
        listen(window, type, wake, {capture: true, passive: true});

    // The button lives in the fullscreen element when there is one (anything
    // else is hidden then), otherwise on the root, out of the site's reach.
    // At the very start of a page there is no root yet: the document itself
    // is watched until it has one, and then the root's direct children too.
    let watched = null;
    const mount = () => {
        const root = document.documentElement;
        if (root && watched !== root) { watched = root; observer.observe(root, {childList: true}); }
        const home = document.fullscreenElement || root;
        if (home && btn.parentElement !== home) home.appendChild(btn);
    };
    const observer = new MutationObserver(mount);
    observer.observe(document, {childList: true});
    listen(document, 'fullscreenchange', () => { mount(); wake(); });
    if (document.readyState === 'loading') listen(document, 'DOMContentLoaded', () => { mount(); wake(); });
    else { mount(); wake(); }

    Object.defineProperty(window, '__steamPipBrowser', {configurable: true, value: Object.freeze({
        reset() { pressed = false; text.textContent = label; wake(); return true; },
        dispose() {
            observer.disconnect(); clearTimeout(hideTimer);
            cleanups.splice(0).forEach(fn => fn());
            btn.remove();
            delete window.__steamPipBrowser;
        },
    })});
})()"""
