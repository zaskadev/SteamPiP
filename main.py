# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""Decky entry point, only for the plugin. What it serves is in backend/service.py."""
import os
import sys

import decky

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from backend.service import Service  # noqa: E402

RELEASES = ("zaskadev/SteamPiP", "SteamPiP.zip")  # where the plugin's new versions are published


class Plugin(Service):
    async def _main(self):
        self._start(decky.DECKY_PLUGIN_SETTINGS_DIR, decky.DECKY_PLUGIN_VERSION, RELEASES,
                    decky.logger, decky.emit)
        decky.logger.info("Steam PiP started")

    async def _unload(self):
        # Nothing here may wait: right after asking, Decky (4.0.0 at least) closes
        # its end of the plugin's socket, and from then on the plugin's loop gets
        # no turns. The connections close with this process.
        self._stop()
        decky.logger.info("Steam PiP stopped")
