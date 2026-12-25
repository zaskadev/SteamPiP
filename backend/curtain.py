# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""The black curtain that covers the change from the PiP to Steam's browser.

The look is the previous version's: black, a spinner in the site's colour with
a soft glow of the same colour, and one line of text.

Steam's browser opens straight on a page that is only this curtain (it covers
the screen, the PiP included, from its first frame); the site then loads behind
an identical curtain, and it fades out once the video is really showing as it
must (second, playing or paused, fullscreen or not).

One copy lives on the root and another inside the fullscreen element when
there is one; while they are up a one-rule sheet keeps the fullscreen element
itself invisible, so entering fullscreen never shows a frame of the video.
Everything (copies, sheet, watcher) goes away with the curtain.
"""
import json
from urllib.parse import quote, urlsplit


def curtain_script(text: str, shown: bool, host: str = "") -> str:
    """Defines ``window.__steamPipCurtain`` with ``show()`` and ``hide()``.

    With ``shown`` the curtain is up from the page's very first frame (for a
    page that starts loading behind it). ``host`` picks the colour when the page
    is not the site itself."""
    return (_CURTAIN
            .replace("__TEXT__", json.dumps(text))
            .replace("__HOST__", json.dumps(host))
            .replace("__SHOWN__", "true" if shown else "false"))


def curtain_page_url(text: str, site_url: str, marker: str) -> str:
    """A page that is only the curtain, in the colour of ``site_url``'s site."""
    host = urlsplit(site_url).hostname or ""
    html = ('<!doctype html><html style="background:#000"><head><meta name="color-scheme" content="dark">'
            '</head><body style="margin:0;background:#000"><script>'
            + curtain_script(text, True, host) + "</script></body></html>")
    return "data:text/html;charset=utf-8," + quote(html, safe="") + marker


def hide_curtain_script() -> str:
    return "window.__steamPipCurtain ? window.__steamPipCurtain.hide() : true"


def reveal_script(fullscreen: bool, playing) -> str:
    """Waits (up to a few seconds) until the page shows what it must, then
    fades the curtain out: the main video drawing frames, playing or paused as
    asked (``playing`` None: no video), and fullscreen filling the screen or
    no fullscreen at all."""
    return (_REVEAL
            .replace("__FULLSCREEN__", "true" if fullscreen else "false")
            .replace("__PLAYING__", "null" if playing is None else ("true" if playing else "false")))


_REVEAL = r"""(async () => {
    const WANT_FS = __FULLSCREEN__, PLAYING = __PLAYING__;
    const until = Date.now() + 5000;
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const frame = () => new Promise(r => requestAnimationFrame(() => r()));
    const area = el => { const r = el.getBoundingClientRect(); return r.width * r.height; };
    const video = () => [...document.querySelectorAll('video')].sort((a, b) => area(b) - area(a))[0] || null;
    let last = null;
    const ready = () => {
        const full = document.fullscreenElement;
        if (WANT_FS !== Boolean(full)) return false;
        if (PLAYING === null) return document.readyState !== 'loading';
        const v = video();
        if (!v || v.readyState < 3 || v.paused === PLAYING) return false;
        if (WANT_FS) {
            const r = v.getBoundingClientRect();
            if (r.width < innerWidth * 0.9 && r.height < innerHeight * 0.9) return false;
        }
        if (PLAYING) {
            const moved = last !== null && v.currentTime > last;
            last = v.currentTime;
            if (!moved) return false;
        }
        return true;
    };
    let streak = 0;
    while (Date.now() < until && streak < 2) {
        streak = ready() ? streak + 1 : 0;
        if (streak < 2) await sleep(120);
    }
    const v = video();
    if (v && v.requestVideoFrameCallback) {
        await Promise.race([new Promise(r => v.requestVideoFrameCallback(() => r())), sleep(400)]);
    }
    await frame(); await frame();
    return window.__steamPipCurtain ? window.__steamPipCurtain.hide() : true;
})()"""


_CURTAIN = r"""(() => {
    if (window !== window.top || window.__steamPipCurtain) return;
    const FADE_IN = 300, FADE_OUT = 350, PAINT_WAIT = 250;
    const host = (__HOST__ || location.hostname).toLowerCase();
    const site = domain => host === domain || host.endsWith('.' + domain);
    const color = site('youtube.com') || site('youtu.be') ? '255,45,55'
        : site('twitch.tv') ? '165,100,255' : site('kick.com') ? '83,252,24' : '180,195,205';

    const set = (el, styles) => Object.entries(styles).forEach(([k, v]) => el.style.setProperty(k, v, 'important'));
    const make = () => {
        const curtain = document.createElement('div');
        set(curtain, {
            position: 'fixed', inset: '0', background: '#000', 'z-index': '2147483647', display: 'flex',
            'align-items': 'center', 'justify-content': 'center', color: '#f1f1f1', visibility: 'visible',
            'font-family': '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif', 'font-size': '17px',
            'font-weight': '500', 'pointer-events': 'none', 'user-select': 'none', opacity: '0',
        });
        const box = document.createElement('div');
        set(box, {position: 'relative', isolation: 'isolate', display: 'flex', 'flex-direction': 'column',
            'align-items': 'center', 'text-align': 'center', gap: '17px', padding: '20px'});
        const glow = document.createElement('div');
        set(glow, {position: 'absolute', inset: '-65px -90px', 'z-index': '-1', 'pointer-events': 'none',
            background: `radial-gradient(ellipse at center, rgba(${color},0.105) 0%, rgba(${color},0.035) 36%, transparent 70%)`});
        const spinner = document.createElement('div');
        set(spinner, {width: '22px', height: '22px', 'box-sizing': 'border-box', 'border-radius': '50%',
            border: '2.5px solid rgba(255,255,255,0.2)', 'border-top-color': `rgb(${color})`});
        const label = document.createElement('span');
        label.textContent = __TEXT__;
        box.append(glow, spinner, label);
        curtain.append(box);
        return {curtain, spinner, spin: null};
    };
    // Two identical curtains: one over the page, one inside whatever is in
    // fullscreen (the browser draws that above the page). While they are up,
    // the page's body is fully transparent and the fullscreen element itself
    // invisible (only the curtains show in it). A playing video is drawn by
    // the browser above every other layer, the curtain included: only an
    // invisible body keeps it from showing (the old plugin did the same).
    const page = make(), full = make();
    const both = [page, full];
    // The guard: one style sheet of the curtain's own, whose rules change
    // with the step (hidden, painting under the curtain, fading in).
    const BLACK = 'html{background:#000 !important;scrollbar-color:#000 #000 !important}';
    const RULES = {
        hidden: BLACK + 'body{opacity:0 !important}:fullscreen{visibility:hidden !important}',
        // Barely visible: the page paints for real, still invisible to the eye.
        paint: BLACK + 'body{opacity:0.004 !important}',
        // Body and curtain fade together, so the video never shows first.
        reveal: `body{opacity:1 !important;transition:opacity ${FADE_OUT}ms ease-out !important}`,
    };
    let guard = null;
    try { guard = new CSSStyleSheet(); } catch { guard = null; }
    const guarded = step => {
        if (!guard || !document.adoptedStyleSheets) return;
        if (step) guard.replaceSync(RULES[step]);
        const others = document.adoptedStyleSheets.filter(sheet => sheet !== guard);
        document.adoptedStyleSheets = step ? [...others, guard] : others;
    };

    // The page's own zoom (the PiP's content zoom) must not shrink the curtain.
    const unzoom = () => {
        const zoom = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
        both.forEach(c => c.curtain.style.setProperty('zoom', String(1 / zoom), 'important'));
    };
    const place = (c, home) => {
        if (!home) { c.curtain.remove(); return; }
        if (c.curtain.parentElement !== home || home.lastElementChild !== c.curtain) home.appendChild(c.curtain);
    };
    let watched = new Set();
    const watch = el => { if (el && !watched.has(el)) { watched.add(el); observer.observe(el, {childList: true}); } };
    const mount = () => {
        const root = document.documentElement, fs = document.fullscreenElement;
        watch(root); watch(fs);
        place(page, root);
        place(full, fs && fs !== root ? fs : null);
        if (root) unzoom();
    };
    const observer = new MutationObserver(mount);
    let up = false;
    const fade = (to, ms) => new Promise(resolve => {
        both.forEach(c => c.curtain.style.setProperty('transition', `opacity ${ms}ms ease-out`, 'important'));
        requestAnimationFrame(() => {
            both.forEach(c => c.curtain.style.setProperty('opacity', to, 'important'));
            setTimeout(resolve, ms + 30);
        });
    });
    const raise = () => {
        if (up) return;
        up = true;
        guarded('hidden');
        observer.observe(document, {childList: true});
        document.addEventListener('fullscreenchange', mount, true);
        mount();
        both.forEach(c => {
            if (!c.spin && c.spinner.animate) c.spin = c.spinner.animate(
                [{transform: 'rotate(0deg)'}, {transform: 'rotate(360deg)'}], {duration: 800, iterations: Infinity});
        });
    };
    const lower = () => {
        up = false; watched = new Set();
        observer.disconnect();
        document.removeEventListener('fullscreenchange', mount, true);
        both.forEach(c => { c.spin?.cancel(); c.spin = null; c.curtain.remove(); });
    };

    Object.defineProperty(window, '__steamPipCurtain', {configurable: true, value: Object.freeze({
        async show() { raise(); await fade('1', FADE_IN); return true; },
        async hide() {
            if (!up) return true;
            // The page paints for the first time now, which is heavy: let it
            // finish under the curtain so the fade shows it whole and smooth.
            guarded('paint');
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, PAINT_WAIT))));
            if (!up) return true;
            guarded('reveal');
            await fade('0', FADE_OUT);
            if (page.curtain.style.opacity === '0') { guarded(null); lower(); }
            return true;
        },
    })});

    if (__SHOWN__) { both.forEach(c => c.curtain.style.setProperty('opacity', '1', 'important')); raise(); }
})()"""
