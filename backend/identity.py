"""What a page is told about the browser and device showing it.

Two identities, set before the page starts loading:
- 'mobile': an Android phone (Chrome, touch), so sites serve their phone
  version. The name, its Client Hints and touch tell the same story.
- 'steam' (everything else): Steam's own browser as it is, on a screen of a
  common size (SCREEN).

Why the screen: Steam divides the screen by its interface scale, and pages see
the result as the screen size (Legion Go at automatic scale: 2560x1600 / 1.8
= 1422x888). YouTube refuses browsers on such uncommon screens: playback stops
after ~45-60 s. With a common size it plays, at every scale and resolution
tested (December 2026; see the project notes). Only the screen is changed:
the window, its position on the display and the pixel density stay Steam's.
"""

CHROME_VERSION = "143"
CHROME_FULL_VERSION = CHROME_VERSION + ".0.7499.110"


def _brands(version, full):
    return [
        {"brand": "Not)A;Brand", "version": "8.0.0.0" if full else "8"},
        {"brand": "Chromium", "version": version},
        {"brand": "Google Chrome", "version": version},
    ]


def _metadata(**fields):
    return {
        "brands": _brands(CHROME_VERSION, False),
        "fullVersionList": _brands(CHROME_FULL_VERSION, True),
        "fullVersion": CHROME_FULL_VERSION,
        "wow64": False,
        **fields,
    }


MOBILE = {
    "userAgent": "Mozilla/5.0 (Linux; Android 13; SM-S908B) AppleWebKit/537.36 "
                 "(KHTML, like Gecko) Chrome/" + CHROME_VERSION + ".0.0.0 Mobile Safari/537.36",
    "platform": "Linux armv8l",
    "userAgentMetadata": _metadata(platform="Android", platformVersion="13.0.0", architecture="",
                                   model="SM-S908B", mobile=True, bitness=""),
}



SCREEN = {"screenWidth": 1280, "screenHeight": 800}  # the Steam Deck's screen


def device_metrics(identity, width=0, height=0, scale=1.0):
    """Emulation.setDeviceMetricsOverride for this identity.

    Width and height 0 leave the page the window's own size. Every call
    replaces the previous one whole, so anything that lays a page out must
    send its size through here, or the screen goes back to Steam's.
    """
    metrics = {"width": width, "height": height, "deviceScaleFactor": 0, "mobile": False}
    if scale != 1.0:
        metrics["scale"] = scale
    if identity != "mobile":
        metrics.update(SCREEN)
    return metrics


def cdp_commands(identity):
    """The DevTools commands that give a page this identity, in order.

    'steam' clears any browser-name override, so the page sees Steam's own
    browser, and gives it the common screen size.
    """
    if identity == "mobile":
        return [
            ("Network.setUserAgentOverride", MOBILE),
            ("Emulation.setUserAgentOverride", MOBILE),
            ("Emulation.setTouchEmulationEnabled", {"enabled": True, "maxTouchPoints": 5}),
        ]
    steam = {"userAgent": ""}
    return [
        ("Network.setUserAgentOverride", steam),
        ("Emulation.setUserAgentOverride", steam),
        ("Emulation.setTouchEmulationEnabled", {"enabled": False}),
        ("Emulation.setDeviceMetricsOverride", device_metrics(identity)),
    ]


def network_user_agent(identity):
    """The browser name the PiP window must put on every request it sends.

    DevTools only changes what the page itself sees; on the network Steam's
    browser keeps its own name (Steam, Chrome 126) unless the window is given
    one. m.youtube.com then sent the phone identity to the desktop site.
    None: keep Steam's.
    """
    if identity == "mobile":
        return MOBILE["userAgent"]
    return None
