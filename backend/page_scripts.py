# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""Scripts the PiP page runs. They are registered before the website loads, so
zoom, volume and silence are already in place when the first frame is drawn.

Nothing here polls: zoom is one stylesheet rule and volume reacts to the page's
own media events.
"""
import json
import math


def _number(value, low, high):
    value = float(value)
    if not math.isfinite(value):
        raise ValueError("not a number")
    return max(low, min(high, value))


def bootstrap_script(token: str, zoom: float, volume: float, silent: bool) -> str:
    """Runs in every document the PiP loads (also after a full page reload)."""
    return (_BOOTSTRAP
            .replace("__TOKEN__", json.dumps(token))
            .replace("__ZOOM__", json.dumps(_number(zoom, 30, 150) / 100))
            .replace("__VOLUME__", json.dumps(_number(volume, 0, 100) / 100))
            .replace("__SILENT__", "true" if silent else "false"))


def set_zoom_script(zoom: float) -> str:
    return f"window.__steamPip?.setZoom({json.dumps(_number(zoom, 30, 150) / 100)})"


def set_volume_script(volume: float) -> str:
    return f"window.__steamPip?.setVolume({json.dumps(_number(volume, 0, 100) / 100)})"


def content_ready_script(token: str, timeout_ms: int = 18000) -> str:
    return (_CONTENT_READY
            .replace("__TOKEN__", json.dumps(token))
            .replace("__TIMEOUT__", str(int(timeout_ms))))


# Zoom: one rule on the root, lifted while the page or anything in it is in
# fullscreen (YouTube puts the whole page in fullscreen), and on pages that are
# all video (``data-steampip-fills``, see site_scripts.py).
#
# The zoom is CSS zoom (Steam's browser view has no page zoom of its own), which
# leaves two things out of step, both fixed here without polling:
#   - viewport units (vh, vw) still measure the unzoomed window, so players
#     sized with them (YouTube) came out too small. Rules that use them are
#     rewritten once to read the zoomed size from two variables, only when a
#     zoom other than 100 % is first used; new stylesheets are caught by events.
#   - pages lay their player out again only on a resize event, so one is sent
#     whenever the zoom changes.
#
# Volume: the plugin's volume multiplies whatever the website sets, so the
# website keeps its own slider. The page's media events keep every element in
# step; nothing scans the page.
_BOOTSTRAP = r"""(() => {
    if (window.__steamPip) return;
    const token = __TOKEN__;
    let zoom = __ZOOM__, master = __VOLUME__, silent = __SILENT__;

    const sheet = new CSSStyleSheet();
    const applyZoom = () => sheet.replaceSync(zoom === 1 ? '' :
        `html:not(:fullscreen):not(:has(:fullscreen)):not([data-steampip-fills]){zoom:${zoom} !important;` +
        `--steampip-vh:${innerHeight / zoom / 100}px;--steampip-vw:${innerWidth / zoom / 100}px}`);
    const adopt = () => {
        if (!document.adoptedStyleSheets.includes(sheet))
            document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    };

    // Viewport units → the variables above (plain vh/vw when not zoomed).
    const UNIT = /(-?(?:\d*\.)?\d+)(?:d|s|l)?(vh|vw)\b/g;
    const done = new WeakSet();
    const rewriteRules = rules => {
        for (const rule of rules) {
            if (rule.cssRules) rewriteRules(rule.cssRules);
            const style = rule.style;
            if (!style) continue;
            const changes = [];
            for (let i = 0; i < style.length; i++) {
                const name = style[i], value = style.getPropertyValue(name);
                if (!value.includes('v')) continue;
                const fixed = value.replace(UNIT, (_, n, unit) => `calc(${n} * var(--steampip-${unit}, 1${unit}))`);
                if (fixed !== value) changes.push([name, fixed, style.getPropertyPriority(name)]);
            }
            for (const [name, value, priority] of changes) style.setProperty(name, value, priority);
        }
    };
    // A sheet from another origin (Kick's) cannot be read: fetched again, its
    // rules with viewport units go in a sheet of our own, rewritten.
    const copy = async href => {
        try {
            const response = await fetch(href, {credentials: 'omit'});
            if (!response.ok) return;
            const own = new CSSStyleSheet();
            own.replaceSync((await response.text()).replace(/@import[^;]*;/g, ''));
            const deleteFrom = (list, holder) => {
                for (let i = list.length - 1; i >= 0; i--) {
                    const rule = list[i];
                    // Style rules have cssRules too (nesting): kept for their own units or a child's.
                    const nested = rule.cssRules && !(rule instanceof CSSKeyframesRule);
                    if (nested) deleteFrom(rule.cssRules, rule);
                    const keep = (nested && rule.cssRules.length > 0) ||
                        (rule instanceof CSSStyleRule && /\dv[hw]\b|\d[dsl]v[hw]\b/.test(rule.style.cssText));
                    if (!keep) holder.deleteRule(i);
                }
            };
            deleteFrom(own.cssRules, own);
            if (!own.cssRules.length) return;
            rewriteRules(own.cssRules);
            done.add(own);
            document.adoptedStyleSheets = [...document.adoptedStyleSheets.filter(s => s !== sheet), own, sheet];
        } catch (_) { /* not reachable either: left as it is */ }
    };
    const rewrite = s => {
        if (!s || done.has(s) || s === sheet) return;
        try { rewriteRules(s.cssRules); done.add(s); }
        catch (_) { done.add(s); if (s.href) copy(s.href); }
    };
    let units = false;
    const fixUnits = () => {
        if (units) return;
        units = true;
        const all = () => { for (const s of document.styleSheets) rewrite(s); document.adoptedStyleSheets.forEach(rewrite); };
        const watch = () => {
            all();
            const styles = new MutationObserver(records => {
                for (const r of records) for (const node of r.addedNodes)
                    if (node.tagName === 'STYLE') rewrite(node.sheet);
                    else if (node.parentElement?.tagName === 'STYLE') { done.delete(node.parentElement.sheet); rewrite(node.parentElement.sheet); }
            });
            if (document.head) styles.observe(document.head, {childList: true, subtree: true});
        };
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch, {once: true});
        else watch();
        document.addEventListener('load', e => { if (e.target.tagName === 'LINK') rewrite(e.target.sheet); }, true);
    };

    const zoomed = () => {
        applyZoom(); adopt();
        if (zoom !== 1) fixUnits();
    };
    zoomed();
    addEventListener('resize', e => { if (e.isTrusted && zoom !== 1) applyZoom(); });

    const proto = HTMLMediaElement.prototype;
    const volume = Object.getOwnPropertyDescriptor(proto, 'volume');
    const muted = Object.getOwnPropertyDescriptor(proto, 'muted');
    const own = new WeakMap();
    const known = new Set();
    let last = null; // the last one started: one with no place in the page is found again when paused
    const state = el => {
        let s = own.get(el);
        if (!s) {
            s = {volume: volume.get.call(el), muted: muted.get.call(el)};
            own.set(el, s);
        }
        known.add(el);
        return s;
    };
    const sync = el => {
        const s = state(el), gain = silent ? 0 : master;
        const quiet = s.muted || gain === 0;
        if (quiet && !muted.get.call(el)) muted.set.call(el, true);
        const level = s.volume * gain;
        if (volume.get.call(el) !== level) volume.set.call(el, level);
        if (!quiet && muted.get.call(el)) muted.set.call(el, false);
    };
    Object.defineProperty(proto, 'volume', {...volume,
        get() { return state(this).volume; },
        set(value) {
            const number = Number(value);
            if (!Number.isFinite(number) || number < 0 || number > 1)
                throw new DOMException('The volume provided is outside the range [0, 1].', 'IndexSizeError');
            state(this).volume = number; sync(this);
        }});
    Object.defineProperty(proto, 'muted', {...muted,
        get() { return state(this).muted; },
        set(value) { state(this).muted = Boolean(value); sync(this); }});
    const play = proto.play;
    proto.play = function (...args) { last = this; sync(this); return play.apply(this, args); };
    const onMedia = event => { if (event.target instanceof HTMLMediaElement) sync(event.target); };
    for (const type of ['loadstart', 'play', 'volumechange'])
        document.addEventListener(type, onMedia, true);
    const syncAll = () => {
        document.querySelectorAll('video, audio').forEach(el => known.add(el));
        for (const el of known) {
            if (el.isConnected || !el.paused || el === last) sync(el); else known.delete(el);
        }
    };

    Object.defineProperty(window, '__steamPip', {configurable: true, value: Object.freeze({
        token,
        setZoom(value) {
            if (value === zoom) return true;
            zoom = value; zoomed();
            requestAnimationFrame(() => dispatchEvent(new Event('resize')));
            return true;
        },
        setVolume(value) { master = value; silent = false; syncAll(); return true; },
        silence() { silent = true; syncAll(); return true; },
        media() { return [...known]; },
    })});
})()"""


# Resolves true when the page shows real content (painted, readable text or a
# loaded image/video in view), or 'not-yet' after a short while. Driven by the
# page's own events; everything it installs is removed when it resolves.
_CONTENT_READY = r"""(() => new Promise(resolve => {
    // Still the blank page (the website has not replaced it yet): ask again.
    if (window.__steamPip?.token !== __TOKEN__) { resolve('not-yet'); return; }
    const inView = el => {
        const r = el.getBoundingClientRect();
        return r.width > 12 && r.height > 12 && r.right > 0 && r.bottom > 0 &&
            r.left < innerWidth && r.top < innerHeight && getComputedStyle(el).visibility !== 'hidden';
    };
    const ready = () => {
        if (!document.body || document.readyState === 'loading') return false;
        if (!performance.getEntriesByType('paint').some(e => e.name === 'first-contentful-paint')) return false;
        const roots = [...document.querySelectorAll('main, [role="main"], article')].filter(inView);
        if (!roots.length) roots.push(document.body);
        return roots.slice(0, 8).some(root => {
            if (!inView(root) || root.closest('[aria-busy="true"]')) return false;
            if ((root.innerText || '').trim().length > 24) return true;
            return [...root.querySelectorAll('img, video, canvas')].slice(0, 80).some(el => inView(el) && (
                el.tagName === 'IMG' ? el.complete && el.naturalWidth > 32 :
                el.tagName === 'VIDEO' ? el.readyState >= 2 : el.width > 32));
        });
    };
    let done = false, scheduled = false;
    const observer = new MutationObserver(() => schedule());
    const paint = window.PerformanceObserver ? new PerformanceObserver(() => schedule()) : null;
    const finish = value => {
        if (done) return;
        done = true;
        observer.disconnect(); paint?.disconnect(); clearTimeout(deadline);
        removeEventListener('load', schedule); removeEventListener('pagehide', stop);
        document.removeEventListener('loadeddata', schedule, true);
        document.removeEventListener('load', schedule, true);
        resolve(value);
    };
    // At most one check every 50 ms, however many changes the page makes.
    const schedule = () => {
        if (done || scheduled) return;
        scheduled = true;
        setTimeout(() => { scheduled = false; try { if (ready()) finish(true); } catch (_) {} }, 50);
    };
    // Deadline or page replaced: the backend asks again while its own time lasts.
    const stop = () => finish('not-yet');
    const deadline = setTimeout(stop, __TIMEOUT__);
    observer.observe(document, {childList: true, subtree: true, attributes: true, characterData: true});
    paint?.observe({type: 'paint', buffered: true});
    addEventListener('load', schedule); addEventListener('pagehide', stop);
    document.addEventListener('loadeddata', schedule, true);
    document.addEventListener('load', schedule, true);
    schedule();
}))()"""
