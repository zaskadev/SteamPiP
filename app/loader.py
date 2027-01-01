#!/usr/bin/env python3
"""Steam PiP without Decky: a normal user's program. It waits for Steam, puts the
interface in it through Steam's local debugging port and answers its calls.
No administrator rights and no port of its own."""
import asyncio
import json
import logging
import os
import platform
import signal
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.expanduser(os.environ.get("STEAM_PIP_DATA", "~/.local/share/steam-pip/settings"))
BASE = os.path.dirname(DATA)
with open(os.path.join(HERE, "version.json"), encoding="utf-8") as file:
    ABOUT = json.load(file)
VERSION = ABOUT["version"]  # this version's own, not the plugin's
RELEASES = (ABOUT["repository"], ABOUT["package"]) if ABOUT["repository"] else None  # None: nothing published yet
sys.path.insert(0, HERE)
sys.path.append(os.path.join(HERE, "lib"))  # last: only for a system without these
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s", stream=sys.stdout)

import aiohttp  # noqa: E402
import update  # noqa: E402
from backend import tools  # noqa: E402
from backend.cdp import CdpConnection, CdpError, list_pages  # noqa: E402
from backend.service import Service  # noqa: E402

log = logging.getLogger("steam-pip")
if platform.machine() == "aarch64":  # the shared code only knows the x86-64 downloads
    tools.TOOLS.update({"qjs": ("quickjs-ng/quickjs", "qjs-linux-aarch64")})
FLAG = "~/.steam/steam/.cef-enable-remote-debugging"
CHECK = 5  # seconds between looks at our own interface
# The same plugin, loaded by Decky: two of them would fight over the window.
TWIN = "!!window.DeckyPluginLoader?.plugins?.some?.((plugin) => plugin?.name === 'Steam PiP')"


def script(name):
    with open(os.path.join(HERE, "dist", name), encoding="utf-8") as file:
        return file.read()


class App(Service):
    """What the interface can ask for, plus what only this version does."""
    installing = False

    async def update_install(self, version):
        if self.installing:
            return
        self.installing = True
        try:
            release = (await self.updates.check())["release"]
            if not release or release["version"] != version:
                raise ValueError("that version is not the published one")
            log.info("updating to %s", version)
            await update.install(release, BASE)
        finally:
            self.installing = False


class Loader:
    def __init__(self):
        self.service = App()
        self.page = None
        self.tasks = set()
        self.again = asyncio.Event()
        self.leaving = False
        self.aside = False

    def spawn(self, work):
        task = asyncio.create_task(work)
        self.tasks.add(task)
        task.add_done_callback(self.done)

    def done(self, task):
        self.tasks.discard(task)
        if not task.cancelled() and task.exception():
            log.warning("task failed: %r", task.exception())

    def on_event(self, message):
        method = message.get("method")
        if method == "Runtime.bindingCalled" and message["params"]["name"] == "__steamPipSend":
            data = json.loads(message["params"]["payload"])
            self.spawn(self.scope(data["scope"]) if "scope" in data else self.answer(data))
        elif method in ("Runtime.executionContextsCleared", "@closed"):
            self.again.set()

    async def answer(self, data):
        name, value, error = str(data["method"]), None, None
        method = None if name.startswith("_") else getattr(self.service, name, None)
        try:
            if method is None:
                raise ValueError(f"unknown method {name}")
            value = await method(*data["args"])
        except Exception as problem:  # noqa: BLE001 - goes back to the interface
            log.warning("%s failed: %r", name, problem)
            error = f"{type(problem).__name__}: {problem}"
        await self.page.evaluate(f"window.__steamPip?.reply({int(data['id'])},{json.dumps(value)},{json.dumps(error)})")

    async def emit(self, event, *args):
        if self.page and self.page.open:
            await self.page.evaluate(f"window.__steamPip?.event({json.dumps(event)},{json.dumps(args)})")

    async def scope(self, ident):
        """Gives the interface the private variables of one of Steam's modules."""
        call = self.page.call
        function = (await call("Runtime.evaluate", {"expression": f"__steamPip.objects.get({int(ident)})", "objectGroup": "scopes"}))["result"]["objectId"]
        found = None
        inside = (await call("Runtime.getProperties", {"objectId": function, "ownProperties": True})).get("internalProperties", [])
        chain = next((item["value"]["objectId"] for item in inside if item["name"] == "[[Scopes]]"), None)
        if chain:
            for item in (await call("Runtime.getProperties", {"objectId": chain, "ownProperties": True})).get("result", []):
                if item.get("value", {}).get("description") == "Module":
                    found = item["value"]["objectId"]
                    break
        await call("Runtime.callFunctionOn", {"objectId": function, "functionDeclaration": "function(id, scope) { __steamPip.scope(id, scope); }",
                                              "arguments": [{"value": ident}, {"objectId": found} if found else {"value": None}]})

    async def inject(self, session):
        page = next((p for p in await list_pages(session) if p.get("title") == "SharedJSContext" and p.get("webSocketDebuggerUrl")), None)
        if page is None:
            return False
        self.again.clear()
        self.page = await CdpConnection(session, page, self.on_event).connect()
        await self.page.call("Runtime.enable")
        await self.page.call("Runtime.addBinding", {"name": "__steamPipSend"})
        self.again.clear()
        if await self.page.evaluate(TWIN):
            if not self.aside:
                log.info("Decky already has Steam PiP in this Steam: staying aside")
            self.aside = True
            return False
        self.aside = False
        await self.remove()  # what a program that ended badly may have left
        await self.page.evaluate(script("boot.js") + ";0", timeout=20)
        log.info("boot: %s", await self.page.evaluate("__steamPipBoot()", timeout=90, await_promise=True))
        await self.page.call("Runtime.releaseObjectGroup", {"objectGroup": "scopes"})
        await self.page.evaluate(script("shell.js") + ";0", timeout=20)
        started = await self.page.evaluate("__steamPipStart()", timeout=20)
        log.info("start: %s", started)
        if started.get("ok"):
            version = update.ended(BASE)
            if version:
                await self.page.evaluate(f"window.__steamPip.updated({json.dumps(VERSION)},{json.dumps(version == VERSION)})")
        return not started.get("retry")

    async def watch(self):
        """Until Steam reloads its interface, or ours has to be put again or taken off."""
        while not self.again.is_set():
            try:
                await asyncio.wait_for(self.again.wait(), CHECK)
            except asyncio.TimeoutError:
                state = await self.page.evaluate(f"({TWIN}) ? 'twin' : window.__steamPip?.healthy?.() === false ? 'lost' : 'ok'")
                if state != "ok":
                    log.info("check: %s", state)
                    await self.remove()
                    return

    async def run(self):
        flag = os.path.expanduser(FLAG)
        if not os.path.exists(flag):
            open(flag, "w", encoding="utf-8").close()
            open(os.path.join(BASE, "opened-port"), "w", encoding="utf-8").close()  # quitar.sh closes it again
            log.info("debugging port enabled: Steam has to restart once")
        self.service._start(DATA, VERSION, RELEASES, log, self.emit)
        log.info("Steam PiP started")
        async with aiohttp.ClientSession() as session:
            while True:
                try:
                    if await self.inject(session):
                        await self.watch()
                        log.info("starting again")
                except (aiohttp.ClientError, asyncio.TimeoutError, CdpError, OSError) as problem:
                    log.info("waiting for Steam: %r", problem)
                finally:
                    if self.page:
                        if self.leaving:  # while the connection is still there
                            await self.remove()
                        await self.page.close()
                await asyncio.sleep(CHECK if self.aside else 2)

    async def remove(self):
        try:
            if self.page.open:
                await self.page.evaluate("window.__steamPip?.stop?.()", timeout=2)
        except Exception as problem:  # noqa: BLE001 - Steam may be gone
            log.info("could not remove the interface: %r", problem)


async def main():
    loader = Loader()
    work = asyncio.create_task(loader.run())

    def leave():
        loader.leaving = True
        work.cancel()
    for name in (signal.SIGTERM, signal.SIGINT):
        asyncio.get_running_loop().add_signal_handler(name, leave)
    try:
        await work
    except asyncio.CancelledError:
        loader.service._stop()
        log.info("Steam PiP stopped")

asyncio.run(main())
