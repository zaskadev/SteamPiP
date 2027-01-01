# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""TV versions are made for a remote: everything reaches them as its keys.

``press`` sends the key of an action (``tvKeys`` in shared/services.json): the
gamepad uses it (backend/gamepad.py) and so does the finger. These pages take a
tap but cannot be dragged. ``touch_script`` lets a finger do it: the list moves
with it, and the arrows that bring the page to the same place are sent behind,
which also makes it load what comes next. Where there is no list (menus, a
video) a swipe is arrows: one as it starts and one more for each stretch.
Let go fast, both go on a little; a touch stops them, as on a phone.
"""
import json

DIRECTIONS = ("up", "down", "left", "right")
# What the arrows and OK are called, for the pages that read the name of the key and not its code.
KEY_NAMES = {38: "ArrowUp", 40: "ArrowDown", 37: "ArrowLeft", 39: "ArrowRight", 13: "Enter", 27: "Escape"}


async def press(connection, tv_keys, action):
    code = (tv_keys or {}).get(action)
    if isinstance(code, list) and len(code) == 2:
        paused = await connection.evaluate("!!document.querySelector('video')?.paused")
        code = code[0] if paused else code[1]
    if not isinstance(code, int):
        return
    name = KEY_NAMES.get(code)
    for kind in ("rawKeyDown", "keyUp"):
        await connection.call("Input.dispatchKeyEvent", {
            "type": kind, "windowsVirtualKeyCode": code, "nativeVirtualKeyCode": code, **({"key": name, "code": name} if name else {})})


def touch_script(binding, home) -> str:
    """``home``: the TV version's address; on any other page the finger is left alone."""
    return _TOUCH.replace("__BINDING__", json.dumps(binding)).replace("__HOME__", json.dumps(home))


_TOUCH = r"""(() => {
    if (window !== window.top || !location.href.startsWith(__HOME__) || window.__steamPipSwipe) return;
    Object.defineProperty(window, '__steamPipSwipe', {value: true});
    const tell = note => { try { window[__BINDING__](JSON.stringify(note)); } catch (_) {} };
    // On YouTube's time bar the finger carries the mark with it, and letting go
    // jumps there: a remote would need OK, and a tap on the video cancels it.
    let marked = false, jump = 0;
    const onBar = () => document.activeElement?.localName === 'ytlr-progress-bar';
    const send = way => {
        const along = (way === 'left' || way === 'right') && onBar();
        if (along) { marked = true; way = way === 'left' ? 'right' : 'left'; }
        tell({swipe: way});
    };
    const done = () => {
        if (!marked) return;
        marked = false;
        jump = setTimeout(() => { if (onBar()) tell({pick: true}); }, 350);
    };
    // Otherwise the browser keeps the finger to itself as soon as it moves.
    const sheet = new CSSStyleSheet();
    sheet.replaceSync('*{touch-action:none !important} [data-steampip-held]{transition:none !important}');
    const HELD = 'data-steampip-held', inHand = sheet.cssRules[1].style;
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    const START = 14, FAST = 0.5, EVERY = 110, MOST = 5, LONG = 400;  // pixels, pixels per ms, ms, arrows, ms
    let finger = null, coasting = 0, swallow = false;
    const stop = () => { const was = coasting !== 0; clearTimeout(coasting); coasting = 0; return was; };
    const stretch = axis => axis === 'x' ? Math.max(40, innerWidth * 0.16) : Math.max(40, innerHeight * 0.22);
    // The page follows the finger: dragged to the left, what is on the right comes.
    const way = (axis, distance) => axis === 'x' ? (distance < 0 ? 'right' : 'left') : (distance < 0 ? 'down' : 'up');
    // The piece each page moves to scroll a list: in YouTube the inside of its
    // lists; in Twitch the nearest moved box is the row and the next, the page.
    const place = (box, axis) => new DOMMatrix(getComputedStyle(box).transform)[axis === 'x' ? 'm41' : 'm42'];
    const listOf = axis => {
        if (onBar()) return null;
        const boxes = [];
        for (let e = document.activeElement?.parentElement; e && e !== document.body; e = e.parentElement) {
            if (e.parentElement?.localName === 'yt-virtual-list') {
                if (e.style.transform.includes(axis === 'x' ? 'translateX' : 'translateY')) return e;
            } else if (location.hostname.endsWith('twitch.tv') && getComputedStyle(e).transitionProperty === 'transform'
                && getComputedStyle(e).transform !== 'none') boxes.push(e);
        }
        return boxes.length === 2 ? boxes[axis === 'x' ? 0 : 1] : null;
    };
    // A list in the hand. ``want`` is where the finger has it and ``at`` where
    // the page has it; CSS's own ``translate``, which the pages do not use, makes
    // up the difference. The pages take away the items that are far and move the
    // rest to fill in, so ``at`` follows an item that stays and not the list.
    const WAIT = 200, SOON = 90, LATE = 500, TRIES = 3, MANY = 14;  // ms: without an answer, between arrows, for a list to move; arrows
    let held = null;
    const hold = (box, axis) => {
        const list = {box, axis, at: 0, want: 0, step: 0, first: false, end: 0, tries: 0, many: 0,
            sent: 0, asked: 0, from: null, speed: 0, free: false, last: performance.now(), raf: 0};
        let items = new Map(), drawn = 0;
        const start = item => { const r = item.getBoundingClientRect(); return axis === 'x' ? r.left : r.top; };
        const measure = () => {
            const moved = place(box, axis), now = new Map(), zero = start(box.parentElement) + drawn;
            // YouTube gives each item a fixed place and uses its boxes again; Twitch closes the gap when it takes one away.
            if (box.style.transform) now.set(box, moved);
            else for (const item of box.children) { const link = item.querySelector('a')?.href; if (link || axis === 'y') now.set(link || item, start(item) - zero); }
            let by = 0;
            for (const [item, was] of items) if (now.has(item)) { by = now.get(item) - was; break; }
            items = now;
            list.first = Math.abs(moved) < 1;
            return by;
        };
        // From the chosen item to the next: what an arrow moves the list.
        const size = () => {
            const all = [...box.children], i = all.findIndex(item => item.contains(document.activeElement));
            const next = all[i + 1] || all[i - 1];
            const far = i >= 0 && next ? Math.abs(start(next) - start(all[i])) : 0;
            return far > 20 ? far : axis === 'x' ? innerWidth * 0.25 : innerHeight * 0.4;
        };
        const draw = () => {
            // Past the first or the last it gives only a little.
            let off = list.want - list.at;
            if ((list.first && off > 0) || (list.end && Math.sign(off) === list.end)) off *= 0.3;
            drawn = off = Math.round(off * 10) / 10;
            inHand.setProperty('translate', axis === 'x' ? `${off}px 0px` : `0px ${off}px`, 'important');
        };
        const read = () => {
            const by = measure();
            if (Math.abs(by) < 8) return;  // an item growing as it is chosen
            list.at += by; list.sent = 0; list.tries = 0; list.many = 0; list.end = 0;
            draw();
            // The page waits for its own animation, which is off, before it moves again.
            setTimeout(() => box.dispatchEvent(new TransitionEvent('transitionend', {propertyName: 'transform', bubbles: true, elapsedTime: 0.2})));
        };
        // Before the page paints its own jump, so that it is never seen.
        list.watch = new MutationObserver(read);
        list.drop = () => {
            cancelAnimationFrame(list.raf);
            list.watch.disconnect();
            box.removeAttribute(HELD);
            if (held === list) held = null;
        };
        const ask = now => {
            const off = list.want - list.at, side = Math.sign(off);
            if (Math.abs(off) <= list.step * 0.55 || side === list.end || (list.first && off > 0)) return;
            if (list.sent) {
                const answered = document.activeElement !== list.from;
                if (now - list.sent < (answered ? SOON : WAIT)) return;
                list.tries = answered ? 0 : list.tries + 1;
            }
            if (list.tries >= TRIES || list.many >= MANY) { list.end = side; list.sent = 0; list.tries = 0; list.many = 0; return; }
            list.step = size();
            list.many++; list.sent = list.asked = now; list.from = document.activeElement;
            tell({swipe: way(axis, off)});
        };
        const frame = now => {
            const past = Math.max(0, Math.min(50, now - list.last));
            list.last = now;
            if (!box.isConnected || Math.abs(list.want - list.at) > 4 * innerWidth) { list.drop(); return; }
            read();
            if (list.free) {
                const off = list.want - list.at, over = (list.first && off > 0) || (list.end && Math.sign(off) === list.end);
                if (Math.abs(list.speed) > 0.05 && !over) {
                    list.want += list.speed * past;
                    list.speed *= Math.exp(-past / 300);
                } else {
                    // At rest where the page has it.
                    list.speed = 0;
                    if (over || Math.abs(off) <= list.step * 0.55) {
                        list.want = list.at + off * Math.exp(-past / 70);
                        if (Math.abs(list.want - list.at) < 0.5 && now - list.asked > LATE) { list.drop(); return; }
                    }
                }
            }
            draw();
            ask(now);
            list.raf = requestAnimationFrame(frame);
        };
        list.step = size();
        measure();
        draw();  // the rule still has the last list's
        box.setAttribute(HELD, '');
        list.watch.observe(box, {attributes: true, attributeFilter: ['class', 'style', 'href'], childList: true, subtree: true});
        list.raf = requestAnimationFrame(frame);
        return list;
    };
    addEventListener('pointerdown', event => {
        if (!event.isPrimary || event.button !== 0) return;
        swallow = stop() || (held !== null && Math.abs(held.speed) > 0.05);
        if (held) held.speed = 0;
        clearTimeout(jump);
        finger = {id: event.pointerId, x: event.clientX, y: event.clientY, axis: null, trail: [],
                  mouse: event.pointerType === 'mouse', press: null, hold: 0};
    }, true);
    addEventListener('pointermove', event => {
        if (!finger || event.pointerId !== finger.id) return;
        const at = {x: event.clientX, y: event.clientY, t: event.timeStamp};
        finger.trail = [...finger.trail.filter(point => at.t - point.t < 100), at];
        if (!finger.axis) {
            const dx = at.x - finger.x, dy = at.y - finger.y;
            if (Math.hypot(dx, dy) < START) return;
            finger.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
            swallow = true;
            clearTimeout(finger.hold);
            const box = listOf(finger.axis);
            if (held && (held.box !== box || held.axis !== finger.axis)) held.drop();
            if (box) {
                held = held || hold(box, finger.axis);
                held.free = false;
                finger.list = held;
                finger.from = held.want - (finger.axis === 'x' ? dx : dy);
                held.want = finger.from + (finger.axis === 'x' ? dx : dy);
                finger.start = finger[finger.axis];
                return;
            }
            send(way(finger.axis, finger.axis === 'x' ? dx : dy));
            finger.x = at.x; finger.y = at.y;
            return;
        }
        const {axis} = finger, size = stretch(axis);
        if (finger.list) { finger.list.want = finger.from + at[axis] - finger.start; return; }
        for (let left = 6; left && Math.abs(at[axis] - finger[axis]) >= size; left--) {
            const distance = at[axis] - finger[axis];
            send(way(axis, distance));
            finger[axis] += Math.sign(distance) * size;
        }
    }, true);
    addEventListener('pointerup', event => {
        if (!finger || event.pointerId !== finger.id) return;
        const {axis, trail, press, list} = finger, now = event.timeStamp;
        clearTimeout(finger.hold);
        finger = null;
        if (!axis) press?.();
        const recent = trail.filter(point => now - point.t < 100);
        if (list) {
            const a = recent[0], b = recent[recent.length - 1];
            list.speed = recent.length < 2 ? 0 : Math.max(-4, Math.min(4, (b[axis] - a[axis]) / Math.max(16, b.t - a.t)));
            // Pulled past the first: what is beyond the list (the menu).
            if (list.first && list.want - list.at > 60) { list.speed = 0; tell({swipe: way(axis, 1)}); }
            list.free = true;
            return;
        }
        if (!axis || recent.length < 2) { done(); return; }
        const first = recent[0], last = recent[recent.length - 1];
        const speed = (last[axis] - first[axis]) / Math.max(16, last.t - first.t);
        if (Math.abs(speed) < FAST) { done(); return; }
        let more = Math.min(MOST, Math.round(Math.abs(speed) * 250 / stretch(axis))), wait = EVERY;
        const next = () => {
            if (more-- <= 0) { coasting = 0; done(); return; }
            send(way(axis, speed));
            wait *= 1.25;
            coasting = setTimeout(next, wait);
        };
        coasting = setTimeout(next, wait);
    }, true);
    addEventListener('pointercancel', event => { 
        if (!finger || event.pointerId !== finger.id) return;
        if (finger.list) finger.list.free = true;
        finger = null;
    }, true);
    // A mouse says at once that its button is down (a finger, only after a tap)
    // and a page may take a drag for a long press: it is told when the button
    // comes up without having moved, or after a real long press.
    addEventListener('mousedown', event => {
        if (!event.isTrusted || !finger?.mouse || swallow || event.button !== 0) return;
        event.stopImmediatePropagation();
        const {target} = event, copy = new MouseEvent('mousedown', event);
        finger.press = () => target.dispatchEvent(copy);
        finger.hold = setTimeout(() => { const press = finger?.press; finger = null; press?.(); }, LONG);
    }, true);
    // A swipe, or the touch that stops it, opens nothing.
    for (const type of ['mousedown', 'mouseup', 'click']) addEventListener(type, event => {
        if (!swallow || !event.isTrusted) return;
        if (type === 'click') swallow = false;
        event.preventDefault();
        event.stopImmediatePropagation();
    }, true);
})()"""
