# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""Which address and service each side of the PiP ⇄ browser trip uses.

Everything comes from the service list (shared/services.json): the browser
always gets a service's web version, and the PiP the version chosen on return.
"""
from __future__ import annotations

from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from .services import CUSTOM, get_service, service_for_url


def version_of(service_id, variant):
    """The service's ``variant`` ('web' or 'mobile') sibling, or the service itself."""
    service = get_service(service_id)
    if service is None:
        return service_id
    if service["variant"] == variant:
        return service_id
    sibling = get_service(service.get("counterpart"))
    return sibling["id"] if sibling and sibling["variant"] == variant else service_id


def move_url(url, service_id):
    """``url`` as ``service_id`` serves it (its own host, e.g. m. or www.)."""
    service = get_service(service_id)
    try:
        parts = urlsplit(url)
    except (TypeError, ValueError):
        return url
    if service is None or not parts.hostname or parts.hostname.lower() in service["hosts"]:
        return url
    current = service_for_url(url)
    if current is None or current["family"] != service["family"]:
        return url
    host = urlsplit(service["home"]).hostname
    path, query = parts.path, parts.query
    if parts.hostname.lower() == "youtu.be" and path.strip("/"):
        query = urlencode([("v", path.strip("/"))] + parse_qsl(query, keep_blank_values=True))
        path = "/watch"
    return urlunsplit((parts.scheme, host, path, query, parts.fragment))


def with_time(url, seconds):
    """Starts a YouTube video near ``seconds`` while loading (the exact second
    is set afterwards); a time from before is dropped when there is none."""
    try:
        parts = urlsplit(url)
    except (TypeError, ValueError):
        return url
    if not (parts.hostname or "").endswith("youtube.com") or parts.path != "/watch":
        return url
    query = [(key, value) for key, value in parse_qsl(parts.query, keep_blank_values=True) if key not in ("t", "start")]
    if seconds is not None and seconds > 3:
        query.append(("t", f"{int(seconds)}s"))
    return urlunsplit(parts._replace(query=urlencode(query)))


def browser_target(url, service_id, seconds):
    """Service and address for Steam's browser: always the web version."""
    target = version_of(service_id, "web")
    return target, with_time(move_url(url, target), seconds)


def pip_target(url, service_id, variant):
    """Service and address for the PiP on return. ``variant`` is 'web' or 'mobile'.

    The address decides the service (the user may have moved to another site
    in the browser); ``service_id`` only settles sites with two versions.
    """
    found = service_for_url(url, version_of(service_id, variant))
    if found is None:
        return CUSTOM, url
    target = version_of(found["id"], variant)
    return target, move_url(url, target)
