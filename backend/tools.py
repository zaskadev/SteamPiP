# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""The system's trusted certificates, for what this process asks the internet."""
from __future__ import annotations

import os
import ssl

# Where each system keeps the list of certificates it trusts. The first one is almost
# everywhere, but Fedora may lose it when it is upgraded (bugzilla.redhat.com 2461749).
CERTIFICATES = (
    "/etc/ssl/certs/ca-certificates.crt",
    "/etc/pki/ca-trust/extracted/pem/tls-ca-bundle.pem",  # Fedora and Bazzite: the list itself
    "/etc/pki/tls/certs/ca-bundle.crt",
    "/etc/ssl/ca-bundle.pem",  # openSUSE
    "/etc/ssl/cert.pem",
)


def certificates(exists=os.path.exists) -> str | None:
    return next((path for path in CERTIFICATES if exists(path)), None)


def ssl_context() -> ssl.SSLContext:
    # Decky's bundled Python has no certificate store of its own: use the system's.
    return ssl.create_default_context(cafile=certificates())
