# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""What is playing in the PiP and its play, pause and jump, for the panel.

Websites are not asked to say what they play (many say it late, wrong or never):
the players themselves are looked at, wherever they are. That is, the ones in the
page, in its closed-off pieces, those with no place in the page (radios, music) and
those of a website within the page. What the page says only gives the name.
"""
import asyncio
import json
import time

from .cdp import DEBUGGER, CdpConnection, CdpError, list_pages

# Called with (width, height) of the PiP's window, an action and its seconds.
_LOOK = r"""function (W, H, action, by) {
    const D = document, KEY = Symbol.for('steam-pip-held');
    const all = new Set(D.querySelectorAll('video,audio'));
    try { for (const el of window.__steamPip?.media?.() || globalThis[Symbol.for('steam-pip-players')] || []) all.add(el); } catch (_) {}
    // Pieces of the page apart from the rest (web components): only when there is nothing outside them.
    if (!all.size) {
        const walk = node => { for (const e of node.querySelectorAll('*')) if (e.shadowRoot) { e.shadowRoot.querySelectorAll('video,audio').forEach(v => all.add(v)); walk(e.shadowRoot); } };
        walk(D);
    }
    const held = globalThis[KEY]?.deref?.();
    const size = el => { if (el.tagName !== 'VIDEO') return 0; const r = el.getBoundingClientRect(); return r.width * r.height / (W * H); };
    // 5 heard, 4 paused from the panel, 3 a big one without sound, 2 paused half way, 1 waiting to be started.
    const rank = el => {
        if (!el.currentSrc && !el.srcObject) return 0;
        const big = size(el) > .18, going = !el.paused && !el.ended;
        if (going && !el.muted && el.volume > 0 && el.readyState > 0) return 5;
        if (el === held) return 4;
        if (going) return big ? 3 : 0;
        if (el.tagName === 'AUDIO') return el.played.length && el.currentTime > 0 && !el.ended ? 2 : 0;
        return !big ? 0 : el.played.length ? 2 : 1;
    };
    let best = null, most = 0, area = 0;
    for (const el of all) {
        const r = rank(el), a = r ? size(el) : 0;
        if (r > most || (r && r === most && a > area)) { best = el; most = r; area = a; }
    }
    if (!best) return null;
    const mp = best.closest?.('#movie_player'), data = (() => { try { return mp?.getVideoData?.() || null; } catch (_) { return null; } })();
    const ad = !!mp && mp.matches('.ad-showing,.ad-interrupting');
    // Some players give a live broadcast an impossible length instead of none.
    const live = !ad && (data?.isLive === true || best.duration === Infinity || best.duration > 360000);
    const length = Number.isFinite(best.duration) && best.duration > 0 && !live ? best.duration : null;
    if (action === 'toggle') {
        // Paused here, it stays the one in the panel. Started, an advert of its own may come before it.
        if (best.paused || best.ended) {
            // Some (Twitch) stop again at once when the window is hidden: for this start, they see it shown.
            if (D.hidden) {
                const shown = {hidden: false, visibilityState: 'visible'};
                for (const name in shown) Object.defineProperty(D, name, {configurable: true, get: () => shown[name]});
                setTimeout(() => { for (const name in shown) delete D[name]; }, 6000);
            }
            best.play().catch(() => {}); globalThis[KEY] = null;
        }
        else { best.pause(); globalThis[KEY] = new WeakRef(best); }
    }
    if (action === 'seek' && length && !ad) best.currentTime = Math.min(length - .5, Math.max(0, best.currentTime + by));

    const plain = s => String(s || '').replace(/\s+/g, ' ').trim();
    const bare = s => plain(s).normalize('NFD').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
    const site = [bare(D.querySelector('meta[property="og:site_name"],meta[name="application-name"]')?.content), ...location.hostname.split('.').slice(0, -1).map(bare).filter(s => s.length > 2 && s !== 'www')].filter(Boolean);
    // "(3) A video - YouTube" is "A video".
    const named = () => {
        let parts = plain(D.title).replace(/^\(\d+\+?\)\s*/, '').replace(/^[▶►⏸❚\s]+/, '').split(/\s+[-|–—·•:]\s+/);
        const its = s => site.some(name => bare(s) === name || bare(s).startsWith(name) && bare(s).length < name.length + 8 || bare(s).endsWith(name) && s.split(' ').length < 7);
        while (parts.length > 1 && its(parts.at(-1))) parts.pop();
        while (parts.length > 1 && its(parts[0])) parts.shift();
        return parts.join(' - ');
    };
    const said = navigator.mediaSession?.metadata;
    return {
        rank: most, title: (plain(data?.title) || plain(said?.title) || named()).slice(0, 200), artist: plain(said?.artist || data?.author).slice(0, 100),
        paused: best.paused || best.ended, time: ad || live ? null : best.currentTime, length: ad ? null : length, live, ad,
    };
}"""

# The plugin's own script (page_scripts.py) knows every player of the page and of what shares its
# process. A website within it that Steam runs apart is told late: what it has now, and what it starts later.
_MET = "Symbol.for('steam-pip-players') in globalThis"
_MEET = r"""function () {
    const players = new Set(), add = el => { players.delete(el); players.add(el); if (players.size > 30) players.delete(players.values().next().value); };
    for (const el of this) try { if (el.currentSrc || el.srcObject) add(el); } catch (_) { /* the prototype itself */ }
    Object.defineProperty(globalThis, Symbol.for('steam-pip-players'), {value: players});
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...args) { add(this); return play.apply(this, args); };
}"""

_NUMBERS = (int, float)


class Media:
    """``page`` is the PipPage whose connection is used."""

    def __init__(self, page):
        self.page = page
        self.lock = asyncio.Lock()
        self.debugger = DEBUGGER
        self.connection = None  # the one everything below is about
        self.guests = {}        # frame id -> connection of its own, for those Steam runs apart
        self.frame = None       # the website within the page that is playing
        self.searched = float("-inf")

    async def do(self, token, action="look", by=0):
        if not self.page._current(token) or action not in ("look", "toggle", "seek") or isinstance(by, bool) or not isinstance(by, _NUMBERS):
            return {"ok": False}
        try:
            async with self.lock:
                if self.connection is not self.page.connection:
                    await self.forget()
                    self.connection = self.page.connection
                return {"ok": True, "media": await self._media(action, float(by))}
        except (CdpError, asyncio.TimeoutError, KeyError, OSError) as error:
            self.page.logger.debug("media: %s", error)
            return {"ok": False}

    async def forget(self):
        guests, self.guests, self.frame, self.searched, self.connection = self.guests, {}, None, float("-inf"), None
        for guest in guests.values():
            await guest.close()

    async def _media(self, action, by):
        main = self.connection
        width, height = await main.evaluate("[innerWidth, innerHeight]", timeout=2)
        # Looked at first: what is pressed is what was seen.
        found, where = await self._in_page(main, width, height, "look", 0), None
        if (found or {}).get("rank", 0) < 5:
            other, frame = await self._within(width, height)
            if other and other["rank"] > (found or {}).get("rank", 0):
                found, where = other, frame
        if found and action != "look":
            found = await (self._in_frame(where, width, height, action, by) if where else self._in_page(main, width, height, action, by)) or found
        if where and found and not found["title"]:
            found["title"] = str(await main.evaluate("document.title", timeout=2) or "")[:200]
        if found:
            found.pop("rank", None)
        return found

    async def _in_page(self, connection, width, height, action, by):
        call = f"({_LOOK})({json.dumps(width)},{json.dumps(height)},{json.dumps(action)},{json.dumps(by)})"
        return await connection.evaluate(call, timeout=2, user_gesture=action != "look")

    async def _in_frame(self, frame, width, height, action, by):
        guest = self.guests.get(frame)
        if guest is not None and guest.open:
            await self._meet(guest)
            return await self._in_page(guest, width, height, action, by)
        # Its document as the website itself sees it: there are the players with no place in the page.
        call = self.connection.call
        owner = await call("DOM.getFrameOwner", {"frameId": frame})
        node = (await call("DOM.describeNode", {"backendNodeId": owner["backendNodeId"], "depth": 1, "pierce": True}))["node"]
        document = (await call("DOM.resolveNode", {"backendNodeId": node["contentDocument"]["backendNodeId"]}))["object"]["objectId"]
        try:
            result = await call("Runtime.callFunctionOn", {
                "objectId": document, "functionDeclaration": _LOOK, "returnByValue": True, "userGesture": action != "look",
                "arguments": [{"value": value} for value in (width, height, action, by)]}, timeout=2)
        finally:
            await call("Runtime.releaseObject", {"objectId": document})
        return result.get("result", {}).get("value")

    async def _meet(self, guest):
        if await guest.evaluate(_MET, timeout=1):
            return
        kind = (await guest.call("Runtime.evaluate", {"expression": "HTMLMediaElement.prototype"}))["result"]["objectId"]
        players = (await guest.call("Runtime.queryObjects", {"prototypeObjectId": kind}))["objects"]["objectId"]
        await guest.call("Runtime.callFunctionOn", {"objectId": players, "functionDeclaration": _MEET})
        await guest.call("Runtime.releaseObject", {"objectId": players})

    async def _within(self, width, height):
        """The websites within the page: the one known to play at every turn, the rest now and then."""
        best, where = None, None
        if self.frame:
            best, where = await self._try(self.frame, width, height), self.frame
            if (best or {}).get("rank", 0) >= 4:
                return best, where
        if time.monotonic() - self.searched < 3:
            return best, where
        self.searched = time.monotonic()
        for frame in await self._frames():
            found = await self._try(frame, width, height) if frame != self.frame else None
            if found and found["rank"] > (best or {}).get("rank", 0):
                best, where = found, frame
        self.frame = where if best else None
        return best, where

    async def _try(self, frame, width, height):
        try:
            return await self._in_frame(frame, width, height, "look", 0)
        except (CdpError, asyncio.TimeoutError, KeyError, OSError):
            return None

    async def _frames(self):
        main, frames = self.connection, []

        def walk(tree):
            for child in tree.get("childFrames", []):
                frames.append(child["frame"]["id"])
                walk(child)
        walk((await main.call("Page.getFrameTree"))["frameTree"])
        for page in await list_pages(main.session, self.debugger):
            frame = page.get("id")
            if page.get("type") != "iframe" or not page.get("webSocketDebuggerUrl"):
                continue
            known = self.guests.get(frame)
            if known is None or not known.open:
                try:  # another window of Steam's may have its own
                    await main.call("DOM.getFrameOwner", {"frameId": frame})
                    self.guests[frame] = await CdpConnection(main.session, page).connect()
                except (CdpError, asyncio.TimeoutError, OSError):
                    continue
            if frame not in frames:
                frames.append(frame)
        return frames[:24]
