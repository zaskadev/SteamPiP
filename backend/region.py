# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""The interface's language and the console's country, for the music services.

The interface sends both (src/music/region.ts): the language is the one it is
shown in, and the country the one Steam sees the console in.
"""
from __future__ import annotations

import re

# Each language of the interface, with the country to assume when Steam gives none.
COUNTRIES = {"es": "ES", "en": "US", "de": "DE", "fr": "FR", "pt": "BR"}


class Region:
    def __init__(self, language: object = "en", country: object = ""):
        code = str(language or "").lower()[:2]
        self.language = code if code in COUNTRIES else "en"
        given = str(country or "").upper()
        self.country = given if re.fullmatch(r"[A-Z]{2}", given) else COUNTRIES[self.language]

    def __eq__(self, other) -> bool:
        return isinstance(other, Region) and (self.language, self.country) == (other.language, other.country)

    @property
    def google(self) -> str:
        """The language as Google's sites name it: they write Portuguese in two ways."""
        if self.language == "pt":
            return "pt-PT" if self.country == "PT" else "pt-BR"
        return self.language
