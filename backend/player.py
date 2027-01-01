# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""The video player of a page (PiP or Steam's browser), driven over DevTools.

The same few steps serve both directions of the trip between the PiP and the
browser: read where the video is, wait for the other side's player, put it at
that second, put it in fullscreen, and start it.
"""
from __future__ import annotations

import asyncio
import json
import math

from .cdp import CdpError

# Whether the page is showing a video to carry over (not a list of videos with
# small previews): on YouTube a video page, elsewhere a large video in view.
WATCHING = r"""((v) => {
    if (!v) return false;
    if (/(^|\.)youtube\.com$/.test(location.hostname))
        return /^\/(watch|shorts\/|live\/)/.test(location.pathname);
    if (document.fullscreenElement) return true;
    const r = v.getBoundingClientRect();
    return r.width >= innerWidth * 0.4 && r.bottom > 0 && r.top < innerHeight;
})(document.querySelector('video'))"""

# Where the page's video is. During a YouTube advert the <video> is the advert,
# so no second is given (the destination then starts where the address says).
_STATE = r"""(() => {
    const v = document.querySelector('video');
    const mp = document.querySelector('#movie_player');
    const youtube = /(^|\.)youtube\.com$/.test(location.hostname);
    let live = null;
    if (youtube) {
        try {
            const data = mp?.getVideoData?.();
            if (typeof data?.isLive === 'boolean') live = data.isLive;
        } catch (_) {}
    }
    if (live === null) live = !!v && (v.duration === Infinity || (v.readyState > 0 && !v.duration));
    const advert = youtube && !!document.querySelector('.ad-showing, .ad-interrupting');
    const fullscreen = mp && typeof mp.isFullscreen === 'function' ? mp.isFullscreen() : !!document.fullscreenElement;
    return {
        url: location.href,
        time: v && !advert && !live && Number.isFinite(v.currentTime) ? v.currentTime : null,
        paused: v ? v.paused && !advert : null,
        live, fullscreen, video: WATCHING,
    };
})()""".replace("WATCHING", WATCHING)

# Same, after pausing and silencing the page: the moment the video changes side.
_HOLD = r"""(() => {
    const state = STATE;
    window.__steamPip?.silence();
    const mp = document.querySelector('#movie_player');
    try { mp?.pauseVideo?.(); } catch (_) {}
    document.querySelectorAll('video, audio').forEach(el => { try { el.pause(); } catch (_) {} });
    return state;
})()""".replace("STATE", _STATE)

# Resolves true once the page's video can show a frame (YouTube: its player
# knows the video), or 'not-yet' after a short while. Driven by media events
# and by videos being added; everything it installs goes away when it resolves.
_READY = r"""(() => new Promise(resolve => {
    const ready = () => {
        const v = document.querySelector('video');
        if (!v || v.readyState < 2) return false;
        const mp = document.querySelector('#movie_player');
        if (mp && typeof mp.getDuration === 'function' && !(mp.getDuration() > 0) && v.duration !== Infinity) return false;
        return true;
    };
    if (ready()) { resolve(true); return; }
    let done = false;
    const check = () => { if (!done && ready()) finish(true); };
    const observer = new MutationObserver(check);
    const events = ['loadeddata', 'canplay', 'playing', 'durationchange'];
    const finish = value => {
        done = true;
        observer.disconnect(); clearTimeout(deadline);
        events.forEach(type => document.removeEventListener(type, check, true));
        removeEventListener('pagehide', stop);
        resolve(value);
    };
    const stop = () => finish('not-yet');
    const deadline = setTimeout(stop, TIMEOUT);
    events.forEach(type => document.addEventListener(type, check, true));
    addEventListener('pagehide', stop);
    observer.observe(document.documentElement, {childList: true, subtree: true});
}))()"""

# Resolves once the player has settled (YouTube: playing, paused or cued, not
# still buffering its start), or after a few seconds. Pressed earlier, YouTube's
# fullscreen button fills the page without its player noticing. A short, bounded
# check: this runs once per trip.
_SETTLED = r"""(() => new Promise(resolve => {
    const mp = document.querySelector('#movie_player');
    if (!mp || typeof mp.getPlayerState !== 'function') { resolve(true); return; }
    const started = Date.now();
    const check = () => {
        if ([1, 2, 5].includes(mp.getPlayerState()) && document.readyState === 'complete') resolve(true);
        else if (Date.now() - started > 4000) resolve(false);
        else setTimeout(check, 100);
    };
    check();
}))()"""

# One fullscreen attempt, with the player's own button where the site has one
# (the player then lays itself out for it), otherwise the box around the video.
# Must run as a user gesture, and a page grants one fullscreen per gesture:
# each attempt is a separate call.
_FULLSCREEN = r"""(async () => {
    const mp = document.querySelector('#movie_player');
    const youtube = !!(mp && typeof mp.isFullscreen === 'function');
    const isFull = () => youtube ? mp.isFullscreen() : !!document.fullscreenElement;
    const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
    if (isFull()) return true;
    // A page in fullscreen whose player did not notice: leave it first.
    if (document.fullscreenElement) { try { await document.exitFullscreen(); } catch (_) {} await pause(150); }
    const entered = new Promise(resolve => {
        const done = () => { document.removeEventListener('fullscreenchange', done); clearTimeout(timer); resolve(); };
        const timer = setTimeout(done, 1500);
        document.addEventListener('fullscreenchange', done);
    });
    const BUTTONS = [
        '#movie_player .ytp-fullscreen-button',
        'button[data-a-target="player-fullscreen-button"]',
        'button[data-testid="video-player-fullscreen"]',
        '.vjs-fullscreen-control',
    ].join(',');
    const video = document.querySelector('video');
    let button = document.querySelector(BUTTONS);
    // Kick builds its controls, button included, only while the pointer is
    // over the video, and not before its player is ready: a move over it
    // every quarter second, for up to two seconds. Only its own button makes
    // Kick's controls answer taps in fullscreen.
    for (let i = 0; i < 8 && !button && video; i++) {
        const r = video.getBoundingClientRect();
        video.dispatchEvent(new MouseEvent('mousemove', {bubbles: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2}));
        await pause(250);
        button = document.querySelector(BUTTONS);
    }
    if (button) button.click();
    else if (video) {
        // A box around the video, never the video alone (its site's controls
        // would stay out of fullscreen, and taps with them).
        const box = video.parentElement?.closest('.player-container, #player-container-id, [class*="player" i]') || video.parentElement || video;
        try { await box.requestFullscreen(); } catch (_) {
            try { await video.requestFullscreen(); } catch (_) {}
        }
    } else return false;
    await entered;
    // The player may take a moment after the page to call itself fullscreen.
    for (let i = 0; i < 8 && !isFull(); i++) await pause(100);
    return isFull();
})()"""


def _place(seconds, play):
    """Puts the video at ``seconds`` (None: where it is) and plays, pauses
    or (``play`` None) leaves it as it is."""
    return r"""((t, play) => {
        const mp = document.querySelector('#movie_player');
        const v = document.querySelector('video');
        if (!v) return false;
        const youtube = mp && typeof mp.seekTo === 'function';
        if (t !== null) { if (youtube) mp.seekTo(t, true); else v.currentTime = t; }
        if (play === true) { if (youtube && mp.playVideo) mp.playVideo(); else v.play().catch(() => {}); }
        else if (play === false) { try { if (youtube && mp.pauseVideo) mp.pauseVideo(); v.pause(); } catch (_) {} }
        return true;
    })(SECONDS, PLAY)""".replace("SECONDS", json.dumps(seconds)).replace("PLAY", json.dumps(None if play is None else bool(play)))


def seconds_or_none(value):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    value = float(value)
    return value if math.isfinite(value) and value >= 0 else None


async def read(connection):
    value = await connection.evaluate(_STATE, timeout=2)
    return value if isinstance(value, dict) else None


_PAGE = r"""(() => ({
    url: location.href,
    name: String(document.querySelector('meta[property="og:site_name"],meta[name="application-name"]')?.content || '').slice(0, 100),
}))()"""


async def page(connection):
    """The address the page is at and what the site calls itself, to save it in the panel."""
    value = await connection.evaluate(_PAGE, timeout=2)
    if not isinstance(value, dict) or not str(value.get("url", "")).startswith(("https://", "http://")):
        return None
    return value


async def hold(connection):
    """Pauses and silences the page, and says where the video was."""
    value = await connection.evaluate(_HOLD, timeout=2)
    return value if isinstance(value, dict) else None


async def wait_ready(connection, still_wanted, seconds=15.0):
    """Waits for a playable video. Short rounds: a page that reloads loses the round."""
    loop = asyncio.get_running_loop()
    deadline = loop.time() + seconds
    while still_wanted() and loop.time() < deadline:
        try:
            ready = await connection.evaluate(_READY.replace("TIMEOUT", "2000"), timeout=3, await_promise=True)
        except (CdpError, asyncio.TimeoutError):
            ready = "not-yet"
        if ready is True:
            return True
        if not connection.open:
            return False
        await asyncio.sleep(0.1)
    return False


async def place(connection, seconds, play):
    if seconds_or_none(seconds) is None and play is None:
        return True
    return await connection.evaluate(_place(seconds_or_none(seconds), play), timeout=2) is True


async def fullscreen(connection, attempts=3):
    for _ in range(attempts):
        try:
            await connection.evaluate(_SETTLED, timeout=6, await_promise=True)
            if await connection.evaluate(_FULLSCREEN, timeout=5, await_promise=True, user_gesture=True) is True:
                return True
        except (CdpError, asyncio.TimeoutError):
            if not connection.open:
                return False
    return False


async def present(connection, still_wanted, seconds, want_fullscreen):
    """Destination side: player ready, paused at ``seconds``, fullscreen if asked.

    Stays paused and silent; ``place`` plus unsilencing start it at the end.
    """
    if not await wait_ready(connection, still_wanted):
        return {"ok": False, "fullscreen": False}
    await place(connection, seconds, False)
    full = await fullscreen(connection) if want_fullscreen else False
    # Some players start playing again when they change size: stay paused.
    await place(connection, None, False)
    return {"ok": True, "fullscreen": full}
