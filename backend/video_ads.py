# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""Empty, local XML schedules for unambiguous video-ad endpoints."""
from base64 import b64encode
from urllib.parse import parse_qs, urlsplit

# Limit new rules to explicitly named ad schedules, never .m3u8, MPD,
# fragments, programme URLs, or generic player endpoints.
RULES = """
/ads/vast.xml^$xmlhttprequest
/ads/vmap.xml^$xmlhttprequest
/preroll/vast.xml^$xmlhttprequest
/midroll/vast.xml^$xmlhttprequest
/postroll/vast.xml^$xmlhttprequest
"""
_EMPTY = {
    "vast": b'<VAST version="3.0"></VAST>',
    "vmap": b'<vmap:VMAP xmlns:vmap="http://www.iab.net/videosuite/vmap" version="1.0"></vmap:VMAP>',
}


def schedule(request):
    """Call only for blocked XHR/Fetch requests. Never echo remote data."""
    if request.get("method", "GET") != "GET":
        return None
    parsed = urlsplit(request["url"])
    path = parsed.path.lower()
    kind = None
    if path.endswith(("/ads/vast.xml", "/preroll/vast.xml", "/midroll/vast.xml", "/postroll/vast.xml")):
        kind = "vast"
    elif path.endswith("/ads/vmap.xml"):
        kind = "vmap"
    elif path == "/gampad/ads" and (parsed.hostname or "").endswith(".doubleclick.net"):
        fmt = parse_qs(parsed.query, max_num_fields=256).get("output", [""])[0].lower()
        if fmt in ("vast", "xml_vast2", "xml_vast3", "xml_vast4"):
            kind = "vast"
        elif fmt in ("vmap", "xml_vmap1"):
            kind = "vmap"
    if kind is None:
        return None
    return {"responseCode": 200, "responseHeaders": [
        {"name": "Content-Type", "value": "application/xml; charset=utf-8"},
        {"name": "Cache-Control", "value": "no-store"},
        {"name": "Access-Control-Allow-Origin", "value": "*"},
    ], "body": b64encode(_EMPTY[kind]).decode("ascii")}
