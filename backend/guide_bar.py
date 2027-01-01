# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""The row of the gamepad's buttons, in a little window of its own over the PiP.

Steam's window can only draw under the PiP, so the interface draws the row
there, out of sight, and sends what it drew here; the little window shows it,
see-through, and says what was touched (``tap``), that it is being dragged
(``drag``, then ``drop``) and that it was touched at all (``poke``).
"""
import asyncio
import json
import re
import secrets

import aiohttp

from .cdp import CdpConnection, CdpError, find_page

TOKEN = re.compile(r"[a-f0-9]{32}")
EVENT = "steampip_bar"  # the event to the interface
TAP = re.compile(r"[a-zA-Z]{1,20}")


def blank_url(token: str) -> str:
    return "about:blank#steampip-bar-" + token


_PAGE = r"""(() => {
    if (window.__steamPipBar) return;
    const BINDING = __BINDING__;
    const tell = note => { try { window[BINDING](JSON.stringify(note)); } catch (_) {} };
    const style = document.createElement('style');
    style.textContent = 'html,body{margin:0;height:100%;overflow:hidden;background:transparent;' +
        'font-family:"Motiva Sans",Arial,sans-serif;-webkit-user-select:none;user-select:none;cursor:default}' +
        '[data-tap]{cursor:pointer}[data-tap]:active{background:rgba(255,255,255,.14)!important}' +
        '[data-drag]{touch-action:none}';
    (document.head || document.documentElement).appendChild(style);
    const root = document.createElement('div');
    document.body.appendChild(root);
    let lastPoke = 0;
    const poke = () => { const now = Date.now(); if (now - lastPoke > 300) { lastPoke = now; tell({poke: true}); } };
    // With a finger, Steam gives event.screenX inside this window, which moves along: where the window is gets added.
    let drag = null;
    addEventListener('pointerdown', event => {
        poke();
        const handle = event.target.closest && event.target.closest('[data-drag]');
        if (!handle) return;
        drag = {id: event.pointerId, x: event.clientX, y: event.clientY, left: screenX, top: screenY, moved: false, tap: handle.dataset.drag};
        try { handle.setPointerCapture(event.pointerId); } catch (_) {}
    }, true);
    const follow = event => {
        if (!drag || event.pointerId !== drag.id) return;
        // Not dragged yet, the window has not moved: Steam was only late to say where it is.
        if (!drag.moved) { drag.left = screenX; drag.top = screenY; }
        const dx = event.clientX + screenX - drag.x - drag.left, dy = event.clientY + screenY - drag.y - drag.top;
        if (!drag.moved && Math.hypot(dx, dy) < 6) return;
        drag.moved = true;
        tell({drag: [Math.round(dx), Math.round(dy)]});
    };
    addEventListener('pointermove', follow, true);
    const up = event => {
        if (!drag || event.pointerId !== drag.id) return;
        // The window may have moved since the last one: where the finger leaves is what counts.
        if (drag.moved && event.type === 'pointerup') follow(event);
        const was = drag; drag = null;
        if (was.moved) tell({drop: true}); else tell({tap: was.tap});
    };
    addEventListener('pointerup', up, true);
    addEventListener('pointercancel', up, true);
    addEventListener('click', event => {
        const target = event.target.closest && event.target.closest('[data-tap]');
        if (target) tell({tap: target.dataset.tap});
    }, true);
    window.__steamPipBar = {show: html => { root.innerHTML = html; }};
})()"""


class GuideBar:
    def __init__(self, logger, emit):
        self.logger = logger
        self.emit = emit  # async (event, payload) -> None
        self.session = None
        self.connection = None
        self.token = None
        self.binding = None
        self.lock = asyncio.Lock()

    def _current(self, token):
        return token == self.token and self.connection is not None and self.connection.open

    async def open(self, token):
        if not isinstance(token, str) or not TOKEN.fullmatch(token):
            return {"ok": False, "error": "bad_token"}
        self.token = token
        async with self.lock:
            await self._disconnect()
            if self.session is None or self.session.closed:
                self.session = aiohttp.ClientSession()
            page = await find_page(self.session, blank_url(token), attempts=30)
            if page is None or self.token != token:
                return {"ok": False, "error": "page_not_found"}
            self.binding = "steamPipBar" + secrets.token_hex(8)
            try:
                connection = await CdpConnection(self.session, page, on_event=lambda event: self._event(token, event)).connect()
                self.connection = connection
                await connection.call("Runtime.enable")
                await connection.call("Runtime.addBinding", {"name": self.binding})
                await self._evaluate(_PAGE.replace("__BINDING__", json.dumps(self.binding)))
            except (CdpError, asyncio.TimeoutError, aiohttp.ClientError, ValueError) as error:
                self.logger.warning("The gamepad's row could not open: %s", error)
                await self._disconnect()
                return {"ok": False, "error": "open_failed"}
            return {"ok": self.token == token}

    async def show(self, token, html):
        if not self._current(token) or not isinstance(html, str) or len(html) > 400_000:
            return {"ok": False}
        try:
            await self._evaluate(f"window.__steamPipBar && window.__steamPipBar.show({json.dumps(html)})")
        except (CdpError, asyncio.TimeoutError) as error:
            self.logger.warning("The gamepad's row could not be drawn: %s", error)
            return {"ok": False}
        return {"ok": True}

    async def close(self, token):
        if token == self.token:
            self.token = None
            async with self.lock:
                await self._disconnect()
        return {"ok": True}

    async def _evaluate(self, expression):
        answer = await self.connection.call("Runtime.evaluate", {"expression": expression})
        if answer.get("exceptionDetails"):
            raise ValueError(str(answer["exceptionDetails"].get("text", "script error")))

    def _event(self, token, event):
        params = event.get("params", {})
        if event.get("method") != "Runtime.bindingCalled" or params.get("name") != self.binding or token != self.token:
            return
        try:
            note = json.loads(params.get("payload", ""))
        except (TypeError, ValueError):
            return
        if not isinstance(note, dict):
            return
        out = {"token": token}
        if isinstance(note.get("tap"), str) and TAP.fullmatch(note["tap"]):
            out["tap"] = note["tap"]
        drag = note.get("drag")
        if isinstance(drag, list) and len(drag) == 2 and all(isinstance(n, (int, float)) and abs(n) < 10000 for n in drag):
            out["drag"] = [int(drag[0]), int(drag[1])]
        if note.get("drop") is True:
            out["drop"] = True
        if note.get("poke") is True:
            out["poke"] = True
        if len(out) > 1:
            asyncio.get_running_loop().create_task(self.emit(EVENT, out))

    async def _disconnect(self):
        connection, self.connection = self.connection, None
        if connection is not None:
            try:
                await connection.close()
            except Exception:  # noqa: BLE001 - already gone
                pass
