# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""Small fixes for particular websites, in one place.

One script, registered before any page loads (in the PiP and in Steam's
browser), looks at the page's host and applies only that site's entry. Each
entry is plain data: a style sheet and values the site keeps in its session
storage, plus page kinds («flags») read from the address: the root element
carries ``data-steampip-<flag>`` while the address matches, so the styles can
tell, say, a recording from a live channel. Websites that change page without
loading a new document are followed through the browser's own navigation
events. Nothing polls the page.

One optional entry more, ``fills``: a flag whose pages are all video
(Twitch's live channels on the phone). There the zoom is held at 100 %, as in
fullscreen, and the page tells the PiP so the panel shows it. And
``stopEvents``: events of the site's own that never reach the elements a
selector names (YouTube's drag gesture on the video).
"""
import json

# The back button, styled like the panel's own navigation button.
BACK_CSS = (
    '#steampip-back{position:fixed;top:12px;left:12px;z-index:2147483646;display:none;'
    'box-sizing:border-box;width:32px;height:32px;padding:0;margin:0;border-radius:9px;'
    'background:rgba(24,28,34,.35);-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);'
    'color:#cbd5e1;border:1px solid rgba(255,255,255,.09);box-shadow:inset 0 1px 0 rgba(255,255,255,.08);'
    'cursor:pointer;opacity:0;pointer-events:none;transition:opacity 160ms ease-out,background 120ms ease-out}'
    '#steampip-back svg{display:block;width:14px;height:14px;margin:auto;pointer-events:none}'
    '#steampip-back:active{background:rgba(40,45,53,.5);border-color:rgba(255,255,255,.25)}'
    '#steampip-back.shown{opacity:1;pointer-events:auto}'
)


# YouTube mobile: the layout the first plugin used, unchanged (it worked):
# one column and one scroll, a player that never turns sticky, related videos
# as a list, comments under the top bar, and the closed side menu kept out of
# sight (at small sizes it showed as a white strip on the left).
YOUTUBE_MOBILE_CSS = """
html {
    overflow-y: auto !important;
    overflow-x: hidden !important;
}
html::-webkit-scrollbar {
    display: none !important;
}
body, ytm-app {
    overflow: visible !important;
    overflow-x: visible !important;
    overflow-y: visible !important;
}
.player-container,
.player-container.sticky-player,
#player-container-id,
#player-container-id.sticky-player {
    position: absolute !important;
}

.player-container,
.player-placeholder-wrapper,
.player-placeholder,
ytm-watch,
.watch-content,
.page-container {
    right: 0 !important;
    max-width: 100% !important;
    width: 100% !important;
}
.related-items-container {
    position: static !important;
    width: 100% !important;
    height: auto !important;
    margin-top: 16px !important;
    overflow-y: visible !important;
}
ytm-watch ytm-media-item,
[section-identifier="related-items"] ytm-media-item {
    display: flex !important;
    flex-direction: row !important;
    align-items: flex-start !important;
    min-width: 0 !important;
    padding: 8px 12px !important;
}
ytm-watch .media-item-thumbnail-container,
ytm-watch .video-thumbnail-container-large,
ytm-watch .video-thumbnail-container-compact,
[section-identifier="related-items"] .media-item-thumbnail-container,
[section-identifier="related-items"] .video-thumbnail-container-large,
[section-identifier="related-items"] .video-thumbnail-container-compact {
    width: clamp(160px, 26vw, 220px) !important;
    min-width: clamp(160px, 26vw, 220px) !important;
    max-width: clamp(160px, 26vw, 220px) !important;
    aspect-ratio: 16 / 9 !important;
    height: auto !important;
    padding-bottom: 0 !important;
    flex-shrink: 0 !important;
    margin: 0 !important;
}
ytm-watch .media-item-details,
[section-identifier="related-items"] .media-item-details {
    flex: 1 1 auto !important;
    margin-left: 12px !important;
    margin-top: 0 !important;
    min-width: 0 !important;
    display: flex !important;
    flex-direction: column !important;
}
ytm-watch .media-channel,
[section-identifier="related-items"] .media-channel {
    display: none !important;
}
ytm-watch .media-item-headline,
[section-identifier="related-items"] .media-item-headline {
    font-size: clamp(1.3rem, 1.6vw, 1.5rem) !important;
    line-height: 1.35 !important;
    margin-bottom: 4px !important;
    -webkit-line-clamp: 2 !important;
    display: -webkit-box !important;
    -webkit-box-orient: vertical !important;
    overflow: hidden !important;
}
ytm-watch ytm-badge-and-byline-renderer,
[section-identifier="related-items"] ytm-badge-and-byline-renderer {
    font-size: clamp(1.1rem, 1.3vw, 1.3rem) !important;
}

ytm-engagement-panel {
    position: fixed !important;
    top: 48px !important;
    left: 0 !important;
    right: 0 !important;
    bottom: 0 !important;
    height: calc(100vh - 48px) !important;
    z-index: 9999 !important;
}
ytm-engagement-panel-section-list-renderer,
.engagement-panel-section-list-background,
.engagement-panel-container {
    height: 100% !important;
    max-height: 100% !important;
}
ytm-section-list-renderer {
    flex: 1 1 auto !important;
    overflow-y: auto !important;
    -webkit-overflow-scrolling: touch !important;
    height: 100% !important;
}

drawer-layout-container:not(.ytmDrawerLayoutContainerOpened),
.ytmDrawerLayoutContainerDrawerLayout:not(.ytmDrawerLayoutContainerOpened) {
    display: none !important;
}
"""


SITES = [
    {
        "hosts": ["m.youtube.com"],
        "phoneWindow": True,
        "css": YOUTUBE_MOBILE_CSS,
    },
    {
        # YouTube on the computer: in fullscreen the player is at least 240 px
        # tall. In a small PiP that is taller than the window, so the video
        # slid up and its controls stayed below, out of reach. A live stream's
        # chat is not shown in fullscreen: its width is fixed, so on a smaller
        # PiP only the video shrank.
        "hosts": ["www.youtube.com"],
        "css": "ytd-watch-flexy[fullscreen] #full-bleed-container{min-height:0 !important}"
               "ytd-watch-flexy[fullscreen] #panels-full-bleed-container{display:none !important}",
        # Dragging the video down is YouTube's gesture to shrink it or leave
        # fullscreen. As the finger moves Steam's browser takes the touch to
        # scroll and cancels it; YouTube never hears the end, so the page stays
        # moved down with a black strip above until the PiP is closed. In a
        # PiP the gesture has no use: it is turned off, taps are not touched.
        "stopEvents": {"ytd-watch-flexy #player-container": ["panstart", "panmove", "panend"]},
    },
    {
        # Twitch mobile.
        "hosts": ["m.twitch.tv"],
        # Twitch asks «Open in the app / Keep using the web» on every visit,
        # until this session value says the question was already answered.
        "session": {"twilight.mweb-upsell-dismissed": "true"},
        "flags": {
            "vod": r"^/videos/\d+/?$",
            # A channel's own page: one segment that is not one of Twitch's
            # sections.
            "channel": r"^/(?!(?:directory|search|activity|settings|videos|downloads|login|signup|"
                       r"subscriptions|inventory|wallet|drops|turbo|jobs|store|following|p)/?$)[^/]+/?$",
        },
        # A live channel fills the page with video and chat, without Twitch's
        # top bar: this button is the way back. It shows on arriving and on
        # every touch, then fades.
        "back": "channel",
        # A live channel is all video: the zoom would only shrink its buttons.
        "fills": "channel",
        "css": (
            # The «Open app» button of the top bar.
            'a[href*="open_in_app"]{display:none !important}'
            # Live channels: in fullscreen the player's controls stay behind
            # it, leaving no way out. Recordings handle fullscreen well.
            'html:not([data-steampip-vod]) button[data-a-target="player-fullscreen-button"]'
            '{display:none !important}'
        ) + BACK_CSS,
    },
    {
        # Twitch's TV app: its player is always as tall as a 16:9 TV
        # (56.25vw). On a 16:10 screen that left an empty strip under the
        # video. The player takes the whole height and the picture is centred
        # in it, whole: nothing of it is cut off (Zaska, 2026-12-30).
        "hosts": ["lg.tv.twitch.tv"],
        "css": "main:has(video){height:100vh !important}main video{object-fit:contain !important}",
    },
]


def site_script(binding=None) -> str:
    """``binding``: the PiP's channel back to the plugin (pages that fill)."""
    return _SITE.replace("__SITES__", json.dumps(SITES)).replace("__BINDING__", json.dumps(binding))


_SITE = r"""(() => {
    if (window !== window.top || window.__steamPipSite) return;
    Object.defineProperty(window, '__steamPipSite', {value: true});
    const host = location.hostname.toLowerCase();
    const SHOWN_FOR = 3000;
    // At document start the page has no root element yet: wait once for it.
    const whenRoot = run => {
        if (document.documentElement) { run(document.documentElement); return; }
        const wait = new MutationObserver(() => {
            if (!document.documentElement) return;
            wait.disconnect();
            run(document.documentElement);
        });
        wait.observe(document, {childList: true});
    };
    const BINDING = __BINDING__;
    const tell = note => {
        try { if (BINDING && window[BINDING]) window[BINDING](JSON.stringify(note)); } catch (_) {}
    };
    const addBack = attribute => {
        const button = document.createElement('button');
        button.id = 'steampip-back';
        button.setAttribute('aria-label', 'Back');
        // Built node by node: some sites refuse markup set through innerHTML.
        const svgNode = (tag, attributes) => {
            const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
            for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
            return node;
        };
        const arrow = svgNode('svg', {viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2.5',
                                      'stroke-linecap': 'round', 'stroke-linejoin': 'round'});
        arrow.append(svgNode('line', {x1: 19, y1: 12, x2: 5, y2: 12}), svgNode('polyline', {points: '12 19 5 12 12 5'}));
        button.append(arrow);
        let timer = 0;
        const show = () => {
            const wanted = !!document.documentElement?.hasAttribute(attribute);
            button.style.display = wanted ? 'block' : 'none';
            clearTimeout(timer);
            if (!wanted) { button.classList.remove('shown'); return; }
            requestAnimationFrame(() => button.classList.add('shown'));
            timer = setTimeout(() => button.classList.remove('shown'), SHOWN_FOR);
        };
        // The page's own controls must not see the tap.
        for (const type of ['pointerdown', 'touchstart', 'mousedown']) {
            button.addEventListener(type, event => event.stopPropagation());
        }
        button.addEventListener('click', event => {
            event.stopPropagation();
            const before = location.href;
            if (window.navigation?.canGoBack === false) { location.href = '/'; return; }
            history.back();
            setTimeout(() => { if (location.href === before) location.href = '/'; }, 400);
        });
        const place = () => document.body.appendChild(button);
        if (document.body) place(); else document.addEventListener('DOMContentLoaded', place, {once: true});
        window.navigation?.addEventListener('currententrychange', () => setTimeout(show));
        document.addEventListener('pointerdown', show, {capture: true, passive: true});
        whenRoot(show);
    };
    // Any touch, click, wheel or key: the gamepad's row of buttons comes back.
    // Not a mouse moving: backend/gamepad.py moves it now and then to keep players' buttons up.
    let poked = 0;
    const poke = () => { const now = Date.now(); if (now - poked > 400) { poked = now; tell({poke: true}); } };
    for (const type of ['pointerdown', 'wheel', 'keydown']) addEventListener(type, poke, {capture: true, passive: true});
    for (const site of __SITES__) {
        if (!site.hosts.includes(host)) continue;
        // A phone's browser fills its screen: here the screen and the window
        // are the page (in fullscreen YouTube sizes the video to them; with the
        // real screen it came out cropped). But on every resize YouTube divides
        // the window's area by the largest it has seen and below 30 % takes the
        // page for Android's floating window, where it pauses videos without
        // Premium and leaves fullscreen: shrinking the PiP or zooming paused
        // them. That check reads screen.height and then outerHeight and
        // outerWidth at once; only there the window is as big as the screen.
        if (site.phoneWindow) {
            const full = {width: screen.width, height: screen.height};
            let step = 0;
            const read = (name, page) => {
                const probing = (step === 1 && name === 'outerHeight') || (step === 2 && name === 'outerWidth');
                step = probing ? step + 1 : name === 'screenHeight' ? 1 : 0;
                if (step === 1) queueMicrotask(() => { step = 0; });
                if (step === 3) step = 0;
                return probing ? (name === 'outerHeight' ? full.height : full.width) : page();
            };
            const define = (target, prop, name, page) =>
                Object.defineProperty(target, prop, {configurable: true, get: () => read(name, page)});
            define(screen, 'width', 'screenWidth', () => innerWidth);
            define(screen, 'height', 'screenHeight', () => innerHeight);
            define(screen, 'availWidth', 'availWidth', () => innerWidth);
            define(screen, 'availHeight', 'availHeight', () => innerHeight);
            define(window, 'outerWidth', 'outerWidth', () => innerWidth);
            define(window, 'outerHeight', 'outerHeight', () => innerHeight);
        }
        for (const [key, value] of Object.entries(site.session || {})) {
            try { sessionStorage.setItem(key, value); } catch (_) {}
        }
        const flags = Object.entries(site.flags || {}).map(([name, path]) => [`data-steampip-${name}`, new RegExp(path)]);
        let filled = null;
        const mark = () => {
            const root = document.documentElement;
            if (!root) return;
            for (const [name, path] of flags) root.toggleAttribute(name, path.test(location.pathname));
            if (site.fills) {
                const fills = root.hasAttribute(`data-steampip-${site.fills}`);
                root.toggleAttribute('data-steampip-fills', fills);
                if (fills !== filled) {
                    filled = fills;
                    tell({fills});
                    // Pages lay their player out again on a resize.
                    dispatchEvent(new Event('resize'));
                }
            }
        };
        if (flags.length) {
            whenRoot(mark);
            // Fires for every change of address, pushState and back included.
            window.navigation?.addEventListener('currententrychange', mark);
            // Back to a page kept whole by the browser: tell the PiP again.
            addEventListener('pageshow', event => { if (event.persisted) { filled = null; mark(); } });
        }
        // Events the site's own code must not get. Listening on the window
        // before anything else, they stop on their way down to the element.
        for (const [selector, types] of Object.entries(site.stopEvents || {})) {
            for (const type of types) {
                addEventListener(type, event => {
                    if (event.target instanceof Element && event.target.matches(selector)) event.stopPropagation();
                }, true);
            }
        }
        if (site.css) {
            try {
                const sheet = new CSSStyleSheet();
                sheet.replaceSync(site.css);
                document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
            } catch (error) { console.warn('[Steam PiP] site styles', error); }
        }
        if (site.back) {
            try { addBack(`data-steampip-${site.back}`); }
            catch (error) { console.warn('[Steam PiP] back button', error); }
        }
    }
})()"""
