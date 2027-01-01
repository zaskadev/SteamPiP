# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""Google Chrome, which Spotify and Apple Music need: they protect their songs with
Widevine and Steam's own browser does not have it.

``Chrome`` installs and removes the Flatpak. ``HiddenChrome`` runs it without a
window on a profile of the plugin's own, so the user's Chrome is never touched.
"""
from __future__ import annotations

import asyncio
import os
import shutil
import signal

APP = "com.google.Chrome"
EVENT = "chrome_event"
PLACES = {"system": "/var/lib/flatpak/app", "user": "~/.local/share/flatpak/app"}
INSTALL_SECONDS = 1800
PORT_FILE = "DevToolsActivePort"
FLAGS = (
    "--headless=new", "--remote-debugging-port=0", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
    "--autoplay-policy=no-user-gesture-required", "--password-store=basic",
    # Only the sound matters: no pictures, extensions or background services.
    "--blink-settings=imagesEnabled=false", "--disable-extensions", "--disable-sync", "--disable-background-networking",
    "--renderer-process-limit=1", "--disable-site-isolation-trials",
    "--disable-features=IsolateOrigins,site-per-process,Translate,OptimizationHints,MediaRouter,AudioServiceSandbox",
)


def environment() -> dict:
    """Decky's own libraries must not reach other programs."""
    clean = {key: value for key, value in os.environ.items()
             if key not in ("LD_LIBRARY_PATH", "PYTHONPATH", "PYTHONHOME") and not key.startswith("_PYI_")}
    runtime = clean.setdefault("XDG_RUNTIME_DIR", f"/run/user/{os.getuid()}")
    clean.setdefault("DBUS_SESSION_BUS_ADDRESS", f"unix:path={runtime}/bus")
    return clean


def installations() -> list:
    return [scope for scope, folder in PLACES.items()
            if os.path.lexists(os.path.join(os.path.expanduser(folder), APP, "current"))]


class Chrome:
    def __init__(self, logger=None, emit=None, release=None):
        self.logger = logger
        self.emit = emit
        self.release = release  # closes the plugin's own Chrome before removing it
        self.busy = ""
        self.error = ""
        self.task = None

    def state(self) -> dict:
        return {"installed": bool(installations()), "busy": self.busy, "problem": self.error}

    async def status(self) -> dict:
        return self.state()

    async def install(self) -> dict:
        return self._begin("installing") if not installations() else self.state()

    async def uninstall(self) -> dict:
        return self._begin("removing") if installations() else self.state()

    def _begin(self, work: str) -> dict:
        """The work belongs to the plugin: closing the menu does not stop it."""
        if not self.busy:
            self.busy, self.error = work, ""
            self.task = asyncio.get_running_loop().create_task(self._work(work))
        return self.state()

    async def _work(self, work: str) -> None:
        try:
            if work == "installing":
                await self._flatpak("system", "install", "flathub", APP)
            else:
                if self.release:
                    await self.release()
                for scope in installations():
                    await self._flatpak(scope, "uninstall", APP)
            if bool(installations()) != (work == "installing"):
                raise RuntimeError("nothing changed")
        except Exception as error:  # noqa: BLE001 - offline, no space, refused by the system
            self.error = work
            if self.logger:
                self.logger.warning(f"chrome {work} failed: {type(error).__name__}: {error}")
        finally:
            self.busy = ""
        if self.emit:
            await self.emit(EVENT, self.state())

    async def _flatpak(self, scope: str, action: str, *what: str) -> None:
        """Run from the user's own session, where SteamOS lets them manage applications
        without a password, exactly as its software centre does."""
        process = await asyncio.create_subprocess_exec(
            "systemd-run", "--user", "--wait", "--pipe", "--quiet", "--collect",
            "flatpak", action, "--" + scope, "-y", "--noninteractive", *what,
            env=environment(), stdin=asyncio.subprocess.DEVNULL,
            stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.STDOUT)
        try:
            output, _ = await asyncio.wait_for(process.communicate(), INSTALL_SECONDS)
        except BaseException:
            if process.returncode is None:
                process.kill()
            raise
        if process.returncode:
            raise RuntimeError(output.decode("utf-8", "replace").strip()[-400:])


def owned(profile: str) -> list:
    """Processes of the Chrome that runs on ``profile``, found by that exact option."""
    option, found = f"--user-data-dir={profile}".encode(), []
    for name in os.listdir("/proc"):
        if name.isdigit() and int(name) != os.getpid():
            try:
                with open(f"/proc/{name}/cmdline", "rb") as file:
                    if option in file.read().split(b"\0"):
                        found.append(int(name))
            except OSError:
                pass
    return found


class HiddenChrome:
    """One Chrome without a window, with one page driven through DevTools."""

    def __init__(self, profile: str):
        self.profile = profile
        self.process = None
        self.address = ""
        self.session = None
        self.page = None

    @property
    def running(self) -> bool:
        return self.page is not None and self.page.open

    def has_profile(self) -> bool:
        return os.path.isdir(self.profile)

    async def start(self, on_event):
        import aiohttp
        from backend.cdp import CdpConnection, list_pages
        await self.stop()
        os.makedirs(self.profile, mode=0o700, exist_ok=True)
        os.chmod(self.profile, 0o700)
        port_file = os.path.join(self.profile, PORT_FILE)
        if os.path.exists(port_file):
            os.remove(port_file)
        self.process = await asyncio.create_subprocess_exec(
            "flatpak", "run", APP, f"--user-data-dir={self.profile}", *FLAGS, "about:blank",
            env=environment(), start_new_session=True, stdin=asyncio.subprocess.DEVNULL,
            stdout=asyncio.subprocess.DEVNULL, stderr=asyncio.subprocess.DEVNULL)
        self.session = aiohttp.ClientSession()
        for _ in range(200):
            if self.process.returncode is not None:
                raise ConnectionError(f"Chrome closed while starting ({self.process.returncode})")
            if not self.address:
                self.address = self._read_address(port_file)
            if self.address:
                try:
                    page = next((page for page in await list_pages(self.session, self.address)
                                 if page.get("type") == "page" and page.get("webSocketDebuggerUrl")), None)
                except (OSError, aiohttp.ClientError):
                    page = None
                if page:
                    self.page = await CdpConnection(self.session, page, on_event=on_event).connect()
                    return self.page
            await asyncio.sleep(0.1)
        raise ConnectionError("Chrome does not answer")

    @staticmethod
    def _read_address(port_file: str) -> str:
        """Chrome picks a free port and writes it, followed by a line break, in its profile."""
        try:
            with open(port_file, encoding="utf-8") as file:
                port, end, _ = file.read().partition("\n")
            return f"http://127.0.0.1:{int(port)}" if end else ""
        except (OSError, ValueError):
            return ""

    async def stop(self) -> None:
        """Asks Chrome to quit, so that it saves its session, and makes sure it did."""
        page, self.page, self.address = self.page, None, ""
        process, self.process = self.process, None
        if page is not None:
            page.on_event = None
            try:
                await page.call("Browser.close", timeout=1)
            except Exception:  # noqa: BLE001 - it may close before answering
                pass
            await page.close()
        if self.session is not None:
            await self.session.close()
            self.session = None
        for attempt in range(20):
            if not await asyncio.to_thread(owned, self.profile):
                break
            if page is None or attempt == 10:
                # Nobody to ask (left from another time) or it does not listen.
                for pid in await asyncio.to_thread(owned, self.profile):
                    try:
                        os.kill(pid, signal.SIGKILL)
                    except ProcessLookupError:
                        pass
            await asyncio.sleep(0.05)
        if process is not None:
            try:
                await asyncio.wait_for(process.wait(), 0.5)
            except asyncio.TimeoutError:
                process.kill()

    def quit(self) -> None:
        """Asks Chrome to quit without waiting. Only its main process: it closes
        the others and saves its session, which killing its sandbox would prevent."""
        for pid in owned(self.profile):
            try:
                with open(f"/proc/{pid}/cmdline", "rb") as file:
                    command = file.read().split(b"\0")
                if command[0].endswith(b"/chrome") and not any(part.startswith(b"--type=") for part in command):
                    os.kill(pid, signal.SIGTERM)
            except OSError:
                pass

    async def forget(self) -> None:
        await self.stop()
        if os.path.isdir(self.profile) and not os.path.islink(self.profile):
            await asyncio.to_thread(shutil.rmtree, self.profile)
