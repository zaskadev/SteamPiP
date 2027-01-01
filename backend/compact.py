# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""Layout recovery based on ad-only ancestors and measured sibling geometry."""
INSTALL = r"""(() => {
    if (window !== window.top || window.__pipCompact ||
        !['http:', 'https:'].includes(location.protocol)) return;
    const sheet=new CSSStyleSheet();
    const empty='data-pip-only-ad', layout='data-pip-fill', cell='data-pip-tile';
    sheet.insertRule('['+empty+']{display:none!important}');
    sheet.insertRule('['+layout+']{grid-auto-flow:row dense!important}');
    sheet.insertRule('['+layout+'="flex"]{display:grid!important;grid-template-columns:repeat(var(--pip-columns),minmax(0,1fr))!important;align-content:start}');
    sheet.insertRule('['+layout+'="flex"] > :not(['+cell+']){grid-column:1/-1!important}');
    sheet.insertRule('['+layout+'="flex"] > ['+cell+']{width:auto!important;min-width:0!important;max-width:none!important}');
    document.adoptedStyleSheets=[...document.adoptedStyleSheets,sheet];
    const sources=new Set(), marked=new Set(), grids=new Map();
    const protectedNode='html,body,main,nav,header,footer,form,button,a,input,video,audio,dialog,[role],[tabindex],[contenteditable],[aria-live]';
    let selector='', frame=0, stopped=false;
    function clearGrid(parent) {
        parent.removeAttribute(layout);
        parent.style.removeProperty('--pip-columns');
        for(const e of grids.get(parent)||[]) e.removeAttribute(cell);
        grids.delete(parent);
    }
    function compact(parent) {
        if (!parent.isConnected || parent.childElementCount<3 || parent.childElementCount>400) return;
        const style=getComputedStyle(parent);
        if (!['flex','grid'].includes(style.display) || style.position==='fixed') return;
        const flex=style.display==='flex';
        if (flex && (style.flexWrap!=='wrap'||style.flexDirection!=='row')) return;
        if (!flex && style.gridAutoFlow!=='row') return;
        const gap=parseFloat(style.columnGap)||0;
        const width=parent.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight);
        if(width<160) return;
        const tiles=[];
        let size=0, shelves=0;
        for(const e of parent.children){
            if(e.hasAttribute(empty)) continue;
            const s=getComputedStyle(e);
            if(s.display==='none'||s.position==='absolute'||s.position==='fixed'||!e.offsetWidth) continue;
            if(s.order!=='0'||e.matches('input,button,form,nav,[contenteditable]')) return;
            const w=e.offsetWidth+(parseFloat(s.marginLeft)||0)+(parseFloat(s.marginRight)||0);
            if(w>=width-3){shelves++;continue}
            if(w<60 || (size && Math.abs(size-w)>3)) return;
            size=w; tiles.push(e);
        }
        if(!shelves || tiles.length<2) return;
        const n=Math.round((width+gap)/(size+gap));
        if(n<2||n>10||Math.abs(width+gap-n*(size+gap))>n*2) return;
        grids.set(parent,tiles);
        if(flex){
            for(const tile of tiles) tile.setAttribute(cell,'');
            parent.style.setProperty('--pip-columns',String(n));
        }
        parent.setAttribute(layout,style.display);
    }
    function refresh(){
        if(stopped) return;
        cancelAnimationFrame(frame);frame=0;
        const candidates=new Set();
        for(const parent of grids.keys()) clearGrid(parent);
        for(const e of marked) e.removeAttribute(empty);
        marked.clear();
        if(!selector) return;
        for(const ad of document.querySelectorAll(selector)){
            if(getComputedStyle(ad).display!=='none') continue;
            let el=ad;
            for(let level=0;level<2;level++){
                const p=el.parentElement;
                if(!p||p.matches(protectedNode)||p.childElementCount!==1 ||
                   [...p.childNodes].some(n=>n.nodeType===3&&n.data.trim())) break;
                if(!['DIV','LI','ASIDE','SECTION','SPAN','ARTICLE'].includes(p.tagName)
                   && !p.localName.includes('-')) break;
                p.setAttribute(empty,'');
                marked.add(p); el=p;
            }
            if(el.parentElement) candidates.add(el.parentElement);
        }
        for(const parent of candidates) compact(parent);
    }
    function schedule(){if(!frame&&!stopped)frame=requestAnimationFrame(refresh)}
    const observer=new MutationObserver(records=>{
        for(const r of records){
            if(r.type==='attributes'){
                if(selector && (r.target.matches(selector)||marked.has(r.target.parentElement)||
                   marked.has(r.target))) return schedule();
                continue;
            }
            if(marked.has(r.target)||grids.has(r.target)||
               (r.target.parentElement&&marked.has(r.target.parentElement))) return schedule();
            for(const n of [...r.addedNodes,...r.removedNodes]){
                if(n.nodeType===1&&selector&&(n.matches(selector)||n.querySelector(selector))) return schedule();
            }
        }
    });
    observer.observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['class','id','data-ad-slot','data-testid']});
    window.addEventListener('resize',schedule);
    Object.defineProperty(window,'__pipCompact',{configurable:true,value:{
        register(list){
            for(const s of list) if(!s.includes(':has(')&&s.length<1200)sources.add(s);
            selector=[...sources].join(',');
            schedule();
        },refresh,
        stop(){
            stopped=true;observer.disconnect();cancelAnimationFrame(frame);
            window.removeEventListener('resize',schedule);
            for(const parent of grids.keys())clearGrid(parent);
            for(const el of marked)el.removeAttribute(empty);
            document.adoptedStyleSheets=document.adoptedStyleSheets.filter(s=>s!==sheet);
            delete window.__pipCompact;
        }
    }});
})()"""
STOP = "void window.__pipCompact?.stop?.()"
