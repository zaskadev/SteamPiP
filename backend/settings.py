"""Interface settings saved as one JSON file in Decky's settings folder.

The interface owns the meaning of each setting (src/settings/store.ts); this
side only keeps the file safe: bounded size, private, written atomically.
"""
import json
import os
import tempfile

MAX_BYTES = 64 * 1024


class SettingsFile:
    def __init__(self, folder):
        self.path = os.path.join(folder, "settings.json")

    def load(self):
        """The saved settings, or None when there are none (first run)."""
        try:
            with open(self.path, encoding="utf-8") as file:
                data = json.load(file)
        except FileNotFoundError:
            return None
        except (OSError, ValueError):
            # A damaged file must not stop the plugin; defaults replace it.
            return None
        return data if isinstance(data, dict) else None

    def save(self, data):
        if not isinstance(data, dict):
            raise ValueError("settings must be an object")
        text = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
        if len(text.encode("utf-8")) > MAX_BYTES:
            raise ValueError("settings too large")
        folder = os.path.dirname(self.path)
        os.makedirs(folder, mode=0o700, exist_ok=True)
        handle, temporary = tempfile.mkstemp(prefix=".settings-", dir=folder)
        try:
            with os.fdopen(handle, "w", encoding="utf-8") as file:
                file.write(text)
                file.flush()
                os.fsync(file.fileno())
            os.replace(temporary, self.path)
        except BaseException:
            try:
                os.unlink(temporary)
            except FileNotFoundError:
                pass
            raise
