# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""Static, reversible cosmetic rules. No third-party scripts or text matching."""
INSTALL = r"""(() => {
    if (window !== window.top || window.__pipAdStyles ||
        !['https:', 'http:'].includes(location.protocol)) return;
    const host=location.hostname;
    const on=domain=>host===domain || host.endsWith('.'+domain);
    const hide=['ins.adsbygoogle','[id^="div-gpt-ad-"]','[id^="google_ads_iframe_"]',
        '[data-ad-client^="ca-pub-"][data-ad-slot]','[data-google-query-id][data-ad-slot]',
        'iframe[src^="https://googleads.g.doubleclick.net/"]',
        'iframe[src^="https://tpc.googlesyndication.com/"]'];

    if (on('twitch.tv')) {
        hide.push('.stream-display-ad__wrapper','[data-test-selector="sda-wrapper"]',
          '[data-a-target="stream-display-ad"]','[data-test-selector="stream-display-ad"]');

    }
    if (on('kick.com')) hide.push('[data-testid="ad-banner"]',
        '[data-testid="display-ad"]','[data-testid="ad-slot"]','[data-testid="ad-container"]:not(:has(video))');
    if (on('www.google.com') || on('www.google.es')) hide.push(
        '#tads','#tadsb','#tvcap:has(#tads)','[data-text-ad]','[data-pla-slot]');
    try {
        const sheet=new CSSStyleSheet();
        for (const selector of hide) sheet.insertRule(selector+' { display:none !important }');
        window.__pipCompact?.register([...hide,'.ad-slot','.ad-banner','.ad-unit','.ad-container']);
        document.adoptedStyleSheets=[...document.adoptedStyleSheets,sheet];
        Object.defineProperty(window,'__pipAdStyles',{configurable:true,value:{
          add(domain,rules){
            if (location.hostname!==domain || !document.adoptedStyleSheets.includes(sheet)) return;
            for (const selector of rules) {
                try {
                    if (CSS.supports('selector('+selector+')'))
                        sheet.insertRule(selector+' { display:none !important }');
                } catch (_) {}
            }
          },
          stop(){
            document.adoptedStyleSheets=document.adoptedStyleSheets.filter(s=>s!==sheet);
            delete window.__pipAdStyles;
        }}});
    } catch (_) {}
})()"""
STOP = "void window.__pipAdStyles?.stop?.()"


def extra_rules(engine, host):
    """Use only CSS from the bundled list. Drop procedural rules and actions."""
    # Dedicated ad selectors replace generic rules
    # on these sites to avoid hiding shopping shelves and player controls.
    if any(host == h or host.endswith("." + h) for h in ("youtube.com", "twitch.tv")):
        return []
    resources = engine.url_cosmetic_resources("https://" + host + "/")
    selectors = set(resources.hide_selectors)
    if not resources.generichide:
        units = ["ad-slot", "ad-banner", "ad-wrapper", "advertisement", "adsbygoogle",
                 "ad-leaderboard", "ad_rectangle", "ad-unit", "ad-300x250", "ad-728x90",
                 "ad-sidebar", "ad-header", "banner-ad", "ad-skyscraper", "ad-container"]
        selectors.update(engine.hidden_class_id_selectors(units, units, resources.exceptions))
    return sorted(s for s in selectors if len(s) <= 256 and not any(
        c in s.lower() for c in ("{", "}", ";", "@", "url(", ":has-text", ":matches-css",
                               ":style", ":remove", ":xpath", "/*", "\\", "+js(")))[:700]
