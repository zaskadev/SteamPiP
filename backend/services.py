"""The backend view of shared/services.json, the single list of video services."""
import json
import os
from urllib.parse import urlsplit

_CATALOG = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "shared", "services.json")

with open(_CATALOG, encoding="utf-8") as _file:
    SERVICES = {service["id"]: service for service in json.load(_file)["services"]}

CUSTOM = "custom"


def get_service(service_id):
    return SERVICES.get(service_id) if isinstance(service_id, str) else None


def service_for_url(url, preferred=None):
    """Exact host match; `preferred` breaks ties between services sharing a host."""
    try:
        parts = urlsplit(url)
    except (TypeError, ValueError):
        return None
    if parts.scheme not in ("http", "https") or not parts.hostname:
        return None
    host = parts.hostname.lower()
    matches = [service for service in SERVICES.values() if host in service["hosts"]]
    for service in matches:
        if service["id"] == preferred:
            return service
    for service in matches:
        if service["variant"] == "web":
            return service
    return matches[0] if matches else None


def identity_of(service_id):
    """'mobile', 'tv' or 'steam'. Unknown and custom addresses get 'steam'."""
    service = get_service(service_id)
    return service["identity"] if service else "steam"
