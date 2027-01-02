# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""Filter YouTube player responses and collapse dedicated advertising surfaces."""
_SCRIPT = r"""(() => {
    if (!__HOSTS__.includes(location.hostname)
        || window !== window.top || window.__pipYTFilter) return;
    const keys = ['adPlacements','playerAds','adSlots','adBreakHeartbeatParams'];
    const stats = {responses:0, filtered:0, placements:0, slots:0, ads:0};
    let active = true;
    // Dedicated ad components only. Don't match text, regular recommendations,
    // the player, sponsorship disclosures or the skip/close buttons.
    const units = ['ad-slot-renderer','in-feed-ad-layout-renderer','promoted-video-renderer',
        'promoted-sparkles-web-renderer','promoted-sparkles-text-search-renderer',
        'display-ad-renderer','masthead-ad-v3-renderer',
        'action-companion-ad-renderer','companion-slot-renderer',
        'player-legacy-desktop-watch-ads-renderer'];
    const names = units.flatMap(s => ['ytd-'+s,'ytm-'+s]);
    const adUnit = ':is('+names.join(',')+')';
    const hide = [adUnit,'#masthead-ad','#player-ads','#panels ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-ads"]',
        'ytd-search-pyv-renderer','ytm-search-pyv-renderer'];
    let sheet;
    if (typeof document !== 'undefined') {
        try {
            sheet = new CSSStyleSheet();
            for (const selector of hide) sheet.insertRule(selector+' { display:none !important }');
            window.__pipCompact?.register(hide);
            document.adoptedStyleSheets = [...document.adoptedStyleSheets,sheet];
        } catch (_) { sheet = null; }
    }
    function clean(obj) {
        if (!active || !obj || typeof obj !== 'object') return obj;
        try {
            // Navigation can preload several responses in a single batch.
            // Only inspect known player envelopes, never walk every UI element.
            const entries = Array.isArray(obj) ? obj.slice(0,32) : [obj];
            for (const entry of entries) {
              if (!entry || typeof entry !== 'object') continue;
              for (const p of [entry, entry.playerResponse, entry.player?.playerResponse,
                  entry.response?.playerResponse, entry.playerResponse?.playerResponse,
                  entry.player?.response, entry.reelWatchEndpointResponse?.playerResponse]) {
                if (!p || !(p.videoDetails || p.playabilityStatus || p.streamingData)) continue;
                stats.responses++;
                let changed = false;
                for (const [i,k] of keys.entries()) {
                    if (!Object.hasOwn(p,k)) continue;
                    if (i < 3 && Array.isArray(p[k])) stats[['placements','ads','slots'][i]]+=p[k].length;
                    if (Reflect.deleteProperty(p,k)) changed = true;
                }
                if (changed) stats.filtered++;
              }
            }
        } catch (_) {}
        return obj;
    }
    const originalParse=JSON.parse, originalJSON=Response.prototype.json;
    function parse(...args) {
        const obj=Reflect.apply(originalParse,this,args);
        return typeof args[0]==='string' && /"(?:adPlacements|adSlots|playerAds|adBreakHeartbeatParams)"/.test(args[0]) ? clean(obj) : obj;
    }
    function json(...args) {
        return Reflect.apply(originalJSON,this,args).then(clean);
    }
    const prop='ytInitialPlayerResponse';
    const old=Object.getOwnPropertyDescriptor(window,prop);
    let initial=window[prop];
    function get(){return initial}
    function set(value){initial=clean(value)}
    if (!old || (old.configurable && old.writable)) {
        Object.defineProperty(window,prop,{get,set,configurable:true,enumerable:true});
    }
    JSON.parse=parse;
    Response.prototype.json=json;
    Object.defineProperty(window,'__pipYTFilter',{configurable:true,value:{stats,stop(){
        active=false;
        if (sheet) {
            try { document.adoptedStyleSheets=document.adoptedStyleSheets.filter(s=>s!==sheet); }
            catch (_) {}
        }
        if (JSON.parse===parse) JSON.parse=originalParse;
        if (Response.prototype.json===json) Response.prototype.json=originalJSON;
        if (Object.getOwnPropertyDescriptor(window,prop)?.get===get) {
            if (!old && initial===undefined) delete window[prop];
            else Object.defineProperty(window,prop,{configurable:true,enumerable:true,writable:true,...old,value:initial});
        }
        delete window.__pipYTFilter;
    }}});
})()"""
INSTALL = _SCRIPT.replace("__HOSTS__", "['www.youtube.com','youtube.com','m.youtube.com']")
# For the hidden page that plays the music (see ytmusic_player.py).
INSTALL_MUSIC = _SCRIPT.replace("__HOSTS__", "['music.youtube.com']")
STOP = "void window.__pipYTFilter?.stop?.()"
