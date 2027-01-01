# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""Using the page of the PiP with a gamepad, on any website (prototype).

The page part lives in a JavaScript world of its own: the website cannot see it
nor break it. It finds what can be pressed, chooses where each direction goes
and draws the frame and the pointer. Presses are real clicks, sent from here.
"""
import asyncio
import json
import time

from . import player, tv_remote
from .cdp import DEBUGGER, CdpConnection, CdpError, list_pages

WORLD = "steam-pip-gamepad"

PAGE = r"""(() => {
if (globalThis.pad || !document.documentElement) return;
const D = document, root = () => D.documentElement;
const SELECTOR = 'a[href],button,input:not([type=hidden]),select,textarea,summary,video,[role=button],[role=link],[role=menuitem],' +
  '[role=menuitemradio],[role=menuitemcheckbox],[role=tab],[role=option],[role=checkbox],[role=radio],[role=switch],[role=combobox],[role=searchbox],[role=textbox],' +
  '[contenteditable=""],[contenteditable=true],[onclick],[tabindex]:not([tabindex="-1"])';
const STRONG = 'a[href],button,input,select,textarea,summary,video,[role=button],[role=link],[role=menuitem],[role=tab],[role=option],[role=checkbox],[role=radio],[role=switch]';
const up = el => el.assignedSlot || el.parentElement || (el.getRootNode() instanceof ShadowRoot ? el.getRootNode().host : null);
const inside = (el, box) => { for (let e = el; e; e = up(e)) if (e === box) return true; return false; };
// Our zoom of the page is CSS zoom. In Steam's browser an element is measured
// without it, while the window and the clicks count with it: all is taken to the window's.
const Z = () => 'currentCSSZoom' in Element.prototype ? 1 : parseFloat(getComputedStyle(root()).zoom) || 1;
const bare = el => { const r = el.getBoundingClientRect(), z = Z(); return {l: r.left * z, t: r.top * z, r: r.right * z, b: r.bottom * z, w: r.width * z, h: r.height * z}; };
/** Where it is. A link may measure nothing, or a line, while its picture is much bigger: it is what is in it. */
const box = el => {
  let r = bare(el);
  if (el.tagName !== 'A' || !el.firstElementChild || (r.w >= 8 && r.h >= 8 && css(el).display !== 'inline')) return r;
  let all = r.w >= 8 && r.h >= 8 ? r : null;
  for (const e of [...el.querySelectorAll('*')].slice(0, 14)) { const b = bare(e); if (b.w >= 8 && b.h >= 8 && css(e).visibility !== 'hidden') all = all ? join(all, b) : b; }
  return all && all.w * all.h < innerWidth * innerHeight * .5 ? all : r;
};
const join = (a, b) => { const l = Math.min(a.l, b.l), t = Math.min(a.t, b.t), r = Math.max(a.r, b.r), m = Math.max(a.b, b.b); return {l, t, r, b: m, w: r - l, h: m - t}; };
const cx = r => (r.l + r.r) / 2, cy = r => (r.t + r.b) / 2, area = r => r.w * r.h;
const apart = (a, b) => Math.max(0, Math.max(a.l, b.l) - Math.min(a.r, b.r)) + Math.max(0, Math.max(a.t, b.t) - Math.min(a.b, b.b));

// Some keep a piece of the page closed to scripts (cookie notices, above all). The plugin opens it for us alone.
const opened = new WeakMap(), asked_for = new WeakSet();
const shade = el => el.shadowRoot || opened.get(el) || null;
function sealed() {
  const out = new Set();
  for (let y = .06; y < 1; y += .11) for (let x = .06; x < 1; x += .11) {
    const e = at(innerWidth * x, innerHeight * y);
    if (e && !shade(e) && !asked_for.has(e) && !e.childElementCount && !e.textContent.trim() && (e.tagName.includes('-') || /^(DIV|SECTION|ASIDE|SPAN|MAIN|ARTICLE|HEADER|FOOTER|NAV)$/.test(e.tagName))) out.add(e);
  }
  const some = [...out].slice(0, 4); some.forEach(e => asked_for.add(e)); return some;
}
function open(el, inside) { opened.set(el, inside); return true; }
function at(x, y) {
  let el = D.elementFromPoint(x, y);
  while (el && shade(el)) { const deeper = shade(el).elementFromPoint(x, y); if (!deeper || deeper === el) break; el = deeper; }
  return el && el.id === 'steam-pip-pad' ? null : el;
}
/** The player around a video: the outermost box of about its size. */
function playerOf(video) {
  const r = box(video), best = closely(video, r), wide = banded(video, r, best);
  // With ways to other pages in it, it is a page around a video: that keeps its own things to choose.
  return wide && ![...wide.querySelectorAll('a[href]')].some(a => !inside(a, best) && goes(a) && new URL(a.href).pathname !== location.pathname && box(a).w > 8) ? wide : best;
}
function closely(video, r) {
  let best = video;
  for (let e = up(video); e && e !== D.body && e !== root(); e = up(e)) {
    const b = box(e);
    if (b.w > r.w * 1.25 + 8 || b.h > r.h * 1.35 + 8) break;
    if (b.w >= r.w * .9 && b.h >= r.h * .9) best = e;
  }
  return best;
}
/** One with bands at its sides (or above and below): what is pressed over it is wider than the picture, and centred on it. */
const bands = new WeakMap();
function banded(video, r, best) {
  const fits = e => { const b = box(e), near = (p, q) => Math.abs(p - q) < Math.max(p, q) * .05 + 4;
    return b.w <= innerWidth + 4 && b.h <= innerHeight * 1.1 && near(cx(b), cx(r)) && Math.abs(cy(b) - cy(r)) < r.h * .05 + 4 && (near(b.h, r.h) && b.w > r.w || near(b.w, r.w) && b.h > r.h); };
  const known = bands.get(video);
  if (known && known.isConnected && inside(video, known) && fits(known)) return known;
  const l = Math.max(0, r.l), t = Math.max(0, r.t), right = Math.min(innerWidth, r.r), b = Math.min(innerHeight, r.b);
  if (right - l < 40 || b - t < 40) return null;
  const top = at((l + right) / 2, (t + b) / 2);
  if (!top || inside(top, best)) return null;
  for (let e = up(video); e && e !== D.body && e !== root(); e = up(e)) if (inside(top, e)) { if (!fits(e)) return null; bands.set(video, e); return e; }
  return null;
}
/** A point where a click really reaches it, or null: covered, or out of sight. */
function reach(el, r = box(el)) {
  const l = Math.max(r.l, 0), t = Math.max(r.t, 0), right = Math.min(r.r, innerWidth), b = Math.min(r.b, innerHeight);
  if (right - l < 3 || b - t < 3) return null;
  const film = el.tagName === 'VIDEO', target = film ? closely(el, box(el)) : el, wide = film ? banded(el, box(el), target) : null;
  for (const [fx, fy] of [[.5, .5], [.25, .3], [.75, .7], [.12, .5], [.88, .5], [.5, .12], [.5, .88]]) {
    const x = l + (right - l) * fx, y = t + (b - t) * fy, top = at(x, y);
    if (top && (inside(top, target) || (wide && inside(top, wide) && !top.closest(STRONG)))) return {x, y};
  }
  return null;
}
// Styles are asked for once in each look at the page.
let styles = null;
const css = e => { if (!styles) return getComputedStyle(e); let s = styles.get(e); if (!s) styles.set(e, s = getComputedStyle(e)); return s; };
/** What is left of it once the boxes around it have cut it. One that can be scrolled does not cut. */
function clip(el, r = box(el)) {
  let {l, t, r: right, b} = r, place = css(el).position, freeX = false, freeY = false; // what scrolls comes out from under all that is around it
  for (let e = up(el); e && e !== D.body && e !== root() && place !== 'fixed'; e = up(e)) {
    const s = css(e);
    if (place === 'absolute' && s.position === 'static' && s.transform === 'none') continue;
    place = s.position;
    if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
    const c = box(e);
    if (/auto|scroll/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 4) freeX = true;
    if (/auto|scroll/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 4) freeY = true;
    if (s.overflowX !== 'visible' && !freeX) { l = Math.max(l, c.l); right = Math.min(right, c.r); }
    if (s.overflowY !== 'visible' && !freeY) { t = Math.max(t, c.t); b = Math.min(b, c.b); }
  }
  return {l, t, r: right, b, w: Math.max(0, right - l), h: Math.max(0, b - t)};
}
/** Seen only with the mouse over it, but laid on a picture of its size: it is that picture. */
function veil(el) {
  if (el.tagName !== 'A' || !el.checkVisibility({visibilityProperty: true})) return false;
  const r = box(el);
  if (r.w < 90 || r.h < 50) return false;
  if (cy(r) < 0 || cy(r) > innerHeight || cx(r) < 0 || cx(r) > innerWidth) return true; // to be seen when it comes
  if (!reach(el, r)) return false;
  return D.elementsFromPoint(cx(r), cy(r)).some(e => !inside(e, el) && (/^(IMG|VIDEO|CANVAS)$/.test(e.tagName) || css(e).backgroundImage !== 'none') && area(bare(e)) < area(r) * 2 && area(bare(e)) > area(r) * .4);
}
function shown(el) {
  if (!el.isConnected || el.disabled) return false;
  if (el.checkVisibility && !el.checkVisibility({opacityProperty: true, visibilityProperty: true}) && !veil(el)) return false;
  return !el.closest('[inert]');
}
/** The dialog that takes over the page, if there is anything to choose in it. */
function dialog() {
  const all = [...D.querySelectorAll('dialog[open],[aria-modal="true"],[role=dialog],[role=alertdialog]')].filter(e => {
    // Not every one says it takes over; one that has the page's focus does.
    if (!e.matches('dialog[open],[aria-modal="true"]') && !e.contains(D.activeElement)) return false; const r = box(e); return r.w > 80 && r.h > 60 && shown(e) && r.t < innerHeight && r.b > 0; });
  return all.reverse().find(e => [...e.querySelectorAll('iframe')].some(worthy) || everything(e).some(x => { const r = box(x); return r.w >= 8 && r.h >= 8 && shown(x) && reach(x, clip(x)); })) || null;
}
/** All that can be pressed: what says so, and what turns the mouse into a hand without saying it. */
function everything(from) {
  const out = [], walk = node => {
    for (const e of node.querySelectorAll('*')) {
      if (e.matches(SELECTOR) || (css(e).cursor === 'pointer' && !/^(IFRAME|OPTION|BR)$/.test(e.tagName) && e.parentElement && css(e.parentElement).cursor !== 'pointer')) out.push(e);
      if (shade(e)) walk(shade(e));
    }
  };
  walk(from);
  return out;
}
const framed = window.top !== window; // this page is itself within another

// Other websites within this one (many cookie notices are). What is in them comes from
// the plugin, which asks each: only where each thing is. The press is on the screen, the same for all.
const frames = new Map(), tokens = new Map(); // id -> {el, list, wide, down, up}
const worthy = el => { const r = clip(el); return r.w > 100 && r.h > 40 && r.t < innerHeight - 8 && r.b > 8 && r.l < innerWidth - 8 && r.r > 8 && shown(el) && !!reach(el, r); };
function wants() { let n = 0; const walk = node => { for (const e of node.querySelectorAll('*')) { if (e.tagName === 'IFRAME' && worthy(e)) n++; if (shade(e)) walk(shade(e)); } }; walk(D); if (!n) frames.clear(); return n; }
function own(el, id) { if (!worthy(el)) { frames.delete(id); return false; } frames.set(id, {list: [], ...frames.get(id), el}); return true; }
function guests(id, found) { const f = frames.get(id); if (f) Object.assign(f, found); }
const guestRect = s => { const f = frames.get(s.frame), g = s.id === 0 ? f?.whole : f?.list.find(g => g.id === s.id); if (!g || !f.el.isConnected) return null; const o = box(f.el), k = o.w / f.wide; return {l: o.l + g.l * k, t: o.t + g.t * k, r: o.l + g.r * k, b: o.t + g.b * k, w: g.w * k, h: g.h * k}; };
function visitors(within) {
  const out = [];
  for (const [frame, f] of frames) {
    if (!f.el.isConnected || !worthy(f.el) || (within && !inside(f.el, within))) continue;
    if (!f.list.length && f.wide) { // nothing said (a player still to start): the whole of it
      if (!tokens.has(frame)) tokens.set(frame, {key: frame});
      const r = clip(f.el); f.whole = {id: 0, l: 0, t: 0, r: f.wide, b: r.h * f.wide / r.w, w: f.wide, h: r.h * f.wide / r.w};
      const s = {el: f.el, frame, id: 0, name: 'IFRAME', all: [tokens.get(frame)]}; s.r = guestRect(s); out.push(s);
    }
    for (const g of f.list) {
      const key = frame + '/' + g.id; if (!tokens.has(key)) tokens.set(key, {key});
      const s = {el: f.el, frame, id: g.id, name: g.name, text: g.text, all: [tokens.get(key)]};
      s.r = guestRect(s); out.push(s);
    }
  }
  return out;
}
// The other side: what this page tells when it is the one within.
const ids = new WeakMap(); let count = 0;
function rects() {
  const page = D.scrollingElement || root(), room = page.scrollHeight - page.clientHeight;
  return {wide: innerWidth, video: inner(), up: page.scrollTop > 4, down: room > 4 && page.scrollTop < room - 4, list: stops().filter(s => s.r.t < innerHeight - 4 && s.r.b > 4 && s.r.l < innerWidth - 4 && s.r.r > 4).map(s => {
    if (!ids.has(s.el)) ids.set(s.el, ++count);
    const {l, t, r, b, w, h} = s.r; return {id: ids.get(s.el), l, t, r, b, w, h, name: called(s.el), text: !!writes(s.el)}; })};
}
const called = el => (el.innerText || el.ariaLabel || el.value || el.tagName || '').toString().trim().replace(/\s+/g, ' ').slice(0, 40);

/** What can be chosen now: one stop for each thing, however many links lead to it. */
function stops() {
  styles = new Map();
  try { return room && alive(room) ? contents(room) : survey(); } finally { styles = null; }
}
function survey() {
  const vh = innerHeight, vw = innerWidth, modal = dialog();
  let list = [];
  for (const el of everything(modal || D)) {
    let r = box(el);
    if (r.w < 8 || r.h < 8 || r.b < -vh * 1.2 || r.t > vh * 2.2) continue;
    const film = el.tagName === 'VIDEO', video = film && !sample(el), plain = !el.matches(SELECTOR);
    if (film ? r.w < 200 || r.h < 110 : !framed && r.w > vw * .9 && r.h > vh * .85 && (plain || !el.matches(STRONG) || el.querySelector(STRONG))) continue;
    if (plain && area(r) > vw * vh * .4) continue;
    if (!shown(el)) continue;
    r = clip(el, r);
    if (r.w < 8 || r.h < 8) continue;
    const far = !plain && stretched(el, r);
    if (far) list.push({el, r: clip(far), video, film, far}); else list.push({el, r, video, film});
  }
  const known = new Map(list.map(s => [s.el, s])), gone = new Set();
  for (const s of list) for (let e = up(s.el); e; e = up(e)) {
    const outer = known.get(e);
    if (!outer) continue;
    gone.add(outer.el.matches(STRONG) ? s : outer); // a thing inside another is the same thing; a wrapper is nothing
    break;
  }
  // A preview that plays over a picture is that picture.
  const huge = vw * vh * .2;
  for (const s of list) if (s.film && area(s.r) < huge && list.some(o => o.el.tagName === 'A' && shared(o.r, s.r) > area(s.r) * .6)) gone.add(s);
  // Nor are the little buttons of one that plays by itself: the thing is where it takes.
  const small = list.filter(s => s.film && area(s.r) < huge).map(s => playerOf(s.el));
  list = list.filter(s => !gone.has(s) && !(!s.film && !goes(s.el) && small.some(p => p !== s.el && inside(s.el, p))));
  const all = nest(boxes(list, huge).filter(there));
  // Mostly behind another as big: it is the next one of a carousel, not something to stop at.
  return all.filter(s => !(area(s.r) > vw * vh * .02 && all.some(o => o !== s && area(o.r) >= area(s.r) && !holds(o.r, s.r) && shared(o.r, s.r) > area(s.r) * .35 && covered(s, o)))).concat(visitors(modal));
}
function covered(s, by) {
  const x = Math.max(s.r.l, by.r.l) / 2 + Math.min(s.r.r, by.r.r) / 2, y = Math.max(s.r.t, by.r.t) / 2 + Math.min(s.r.b, by.r.b) / 2;
  if (x < 1 || y < 1 || x > innerWidth - 1 || y > innerHeight - 1) return false;
  const top = at(x, y); return !!top && !inside(top, s.card || s.el) && !s.all.some(e => e instanceof Element && inside(top, e));
}
/** A link whose press reaches further than itself: an invisible layer of it covers the whole card. */
function stretched(el, r) {
  if (!/^(A|BUTTON)$/.test(el.tagName)) return null;
  for (const part of ['::after', '::before']) {
    const s = getComputedStyle(el, part);
    if (s.content === 'none' || s.content === 'normal' || s.position !== 'absolute') continue;
    if (!(parseFloat(s.width) > r.w * 1.15 || parseFloat(s.height) > r.h * 1.3)) continue;
    for (let e = el; e && e !== D.body; e = up(e)) if (css(e).position !== 'static') {
      const b = box(e); return e !== el && parseFloat(s.width) * Z() > b.w * .75 && parseFloat(s.height) * Z() > b.h * .75 && area(b) > area(r) * 1.3 && area(b) < innerWidth * innerHeight * .5 ? e : null;
    }
  }
  return null;
}
/** It is where it says: seen and within reach, or it will be by scrolling. */
function there(s) {
  const vh = innerHeight, vw = innerWidth, small = tucked(s);
  if (small && !(chosen && inside(chosen.el, small))) return false;
  const seen = s.r.b > 4 && s.r.t < vh - 4 && s.r.r > 4 && s.r.l < vw - 4;
  if (!seen) return s.r.r > 4 && s.r.l < vw - 4 ? !stays(s) : scrolledOut(s);
  return parts(s).some(e => reach(e, clip(e))) || scrolledOut(s) || underBar(s);
}
/** A thing laid over a card, of the same piece of the page, is of that card. */
function nest(list) {
  const out = [], top = innerWidth * innerHeight * .35;
  for (const s of list.sort((a, b) => area(b.r) - area(a.r))) {
    const on = out.find(o => area(o.r) < top && area(o.r) > area(s.r) * 1.3 && shared(o.r, s.r) > area(s.r) * .8 && together(o, s));
    if (on) on.all.push(...s.all); else out.push(s);
  }
  return out;
}
function together(a, b) {
  for (let e = up(b.el); e && e !== D.body && e !== root(); e = up(e)) if (inside(a.el, e)) { const r = box(e); return r.w < a.r.w * 1.5 + 40 && r.h < a.r.h * 1.8 + 40; }
  return false;
}
// Into a card: each thing of it is a box then.
let room = null;
let front = null; // a menu over the page: what is in it is not part of the box behind
function contents(s) {
  const links = new Set(), out = [];
  for (const el of s.video ? everything(playerOf(s.el)) : new Set([s.el, ...s.all])) {
    if (!(el instanceof Element) || !shown(el) || el.tagName === 'VIDEO') continue;
    if (s.video && (el.getAttribute('role') === 'slider' || area(box(el)) > area(s.r) * .4 || out.some(o => inside(el, o.el)))) continue;
    const r = clip(el), to = goes(el);
    if (r.w < 8 || r.h < 8 || !reach(el, r) || (to && links.has(to))) continue;
    if (to) links.add(to);
    out.push({el, r, all: [el], within: s});
  }
  return out;
}
const more = s => !!s && !s.frame && !s.within && (!!s.video || s.all.length > 1 && contents(s).length > 1);
// "Skip" (an advert, the opening titles): offered with one press while it is there.
const SKIP = /^(saltar|omitir|skip|passer|ignorer|überspringen|salta|ignora|pular|ignorar|スキップ|跳过|跳過|건너뛰기|пропустить|pomiń)/i;
const skip = () => { const v = video(); return (v && box(v).w >= 200 && everything(playerOf(v)).find(e => e.matches(STRONG) && SKIP.test(called(e)) && shown(e) && reach(e, clip(e)))) || null; };
/** To the buttons of the player: the mouse goes over it first, for them to show. */
function player_buttons(v) {
  touched = true; room = {el: v, video: true, all: [v], card: playerOf(v), r: box(playerOf(v))}; chosen = room;
  const r = clip(room.card); return {...state(), hover: {x: cx(r), y: r.t + r.h * .6}};
}
function settle(end) {
  if (!room?.video) return {...state(), settled: true};
  const list = contents(room), wanted = skip();
  if (!list.length) { if (end) { leave(); tell('noVideoButtons'); } return state(); }
  choose(list.find(s => s.el === wanted) || list.sort((a, b) => (b.r.b - a.r.b) * 3 + a.r.l - b.r.l)[0], true); return {...state(), settled: true};
}
function enter() {
  if (handed()) return state();
  if (watched() && !room) { if (watched().tagName !== 'VIDEO') return state(); return player_buttons(watched()); }
  if (!pointer && alive(chosen) && chosen.video && !room) return player_buttons(chosen.el);
  if (pointer || watched() || !alive(chosen) || !more(chosen)) return press();
  const list = contents(chosen); touched = true; room = chosen;
  choose(list.find(s => s.el !== room.el) || list[0], true); return state();
}
function leave() { const s = room; room = null; if (s.bar) choose(alive(s.from) ? s.from : first(), true); else if (alive(s)) choose(s, true); wake(); return state(); }
const shared = (a, b) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
const goes = el => el.tagName === 'A' && !(el.getAttribute('href') || '#').startsWith('#') ? String(el.href) : '';
/** A picture that takes somewhere and all that comes with it (title, channel, labels) are one box,
 * the biggest one around with no other picture in it. What is left is each its own box. All count the same. */
function boxes(list, huge) {
  const mains = list.filter(s => s.far || s.r.w >= 90 && s.r.h >= 50 && (s.video || (goes(s.el) && s.r.h >= 110 && s.r.w >= 200) || s.el.querySelector('img,video,picture,canvas') || !s.el.innerText?.trim()) && !/^(INPUT|TEXTAREA|SELECT)$/.test(s.el.tagName));
  const cards = new Map(), taken = new Set();
  for (const m of mains) {
    let card = whole(m, huge) || m.far;
    if (!card) {
      card = m.el;
      for (let e = up(m.el); e && e !== D.body && e !== root(); e = up(e)) {
        const b = box(e);
        if (b.w > m.r.w * 4 + 40 || b.h > m.r.h * 2.6 + 40) break;
        if (mains.some(o => o !== m && (!goes(o.el) || goes(o.el) !== goes(m.el)) && inside(o.el, e))) break;
        if (e.querySelector('input:not([type=hidden]):not([type=range]),textarea,select')) break; // a volume bar is no form
        if (b.w > 0) card = e;
      }
    }
    card = repeated(m, mains) || card;
    const same = cards.get(card);
    if (same) { same.all.push(m.el); if (area(m.r) > area(same.r0)) { same.el = m.el; same.r0 = m.r; } }
    else cards.set(card, {el: m.el, r0: m.r, r: clip(card, join(box(card), m.r)), video: m.video, card, all: [m.el]});
    taken.add(m);
  }
  // Some pages play a preview floating over a box, outside of it. It goes from one to another, so it is
  // kept apart (`over`): it neither gives the box its size nor says which box it is.
  const out = [], all = [...cards.values()].map(c => ({...c, over: [], loose: floats(c.card)}));
  for (const c of all.sort((a, b) => a.loose - b.loose || area(b.r) - area(a.r))) {
    const on = out.find(o => (c.loose && Math.abs(o.r.l - c.r.l) < 30 && Math.abs(o.r.r - c.r.r) < 30 && shared(o.r, c.r) > Math.min(area(o.r), area(c.r)) * .6)
      || (shared(o.r, c.r) > area(c.r) * .8 && (goes(o.el) === goes(c.el) || c.video || !goes(c.el))));
    if (on) (inside(c.card, on.card) ? on.all : on.over).push(...c.all); else out.push(c);
  }
  const links = new Map();
  for (const s of list) {
    if (taken.has(s)) continue;
    const of = out.find(c => c.card && inside(s.el, c.card));
    if (of) { of.all.push(s.el); continue; }
    const under = out.find(c => c.card && shared(c.r, s.r) > area(s.r) * .8);
    if (under && !(front && inside(s.el, front))) { under.over.push(s.el); continue; }
    // Text and icon of the same link, one by the other.
    const href = goes(s.el), same = href && links.get(href)?.find(g => apart(g.r, s.r) < 40 && Math.min(g.r.r, s.r.r) - Math.max(g.r.l, s.r.l) > Math.min(g.r.w, s.r.w) * .5);
    if (same) { same.all.push(s.el); same.r = join(same.r, s.r); continue; }
    const own = {el: s.el, r: s.r, video: s.video, all: [s.el]};
    out.push(own); if (href) links.set(href, [...(links.get(href) || []), own]);
  }
  return out;
}
/** One of a list of things alike (a product, a post): all of it, however tall. */
function repeated(m, mains) {
  let found = null;
  for (let e = m.el; e && e !== D.body && e !== root(); e = up(e)) {
    const b = box(e), list = e.parentElement;
    if (!list || b.h > innerHeight * .95 || b.w > innerWidth * .6) break;
    if (mains.some(o => o !== m && (!goes(o.el) || goes(o.el) !== goes(m.el)) && inside(o.el, e))) break;
    if ([...e.querySelectorAll('input,textarea')].some(writes)) break;
    if (b.w < m.r.w * .9 || b.h < m.r.h * .9 || list.children.length < 3) continue;
    let alike = 0;
    for (const k of list.children) if (k.tagName === e.tagName) { const o = box(k); if (Math.abs(o.w - b.w) < b.w * .06 && o.h > b.h * .4 && o.h < b.h * 2.5 && k.querySelector('img,video,picture,canvas,a[href]') && ++alike > 2) break; }
    if (alike > 2) found = e;
  }
  return found;
}
/** Laid over the page instead of in its place in it. */
function floats(el) {
  for (let e = el; e && e !== D.body && e !== root(); e = up(e)) if (/absolute|fixed/.test(getComputedStyle(e).position)) return true;
  return false;
}
/** The player being watched, with its buttons. */
const whole = (m, huge) => m.video && area(m.r) >= huge ? playerOf(m.el) : area(m.r) >= huge * 1.8 ? m.el : null;
/** The small box with its own scroll that hides it, if any (the small print of a notice). */
function tucked(s) {
  for (let e = up(s.el); e && e !== D.body && e !== root(); e = up(e)) {
    if (e.scrollHeight <= e.clientHeight + 4 || !/auto|scroll/.test(getComputedStyle(e).overflowY)) continue;
    const b = box(e);
    if (b.h < innerHeight * .4 && (cy(s.r) < b.t || cy(s.r) > b.b)) return e;
  }
  return null;
}
/** Only a thin bar of the page covers it: scrolling brings it out, unlike what is under a notice. */
function underBar(s) {
  if (stays(s)) return false;
  const x = Math.min(innerWidth - 2, Math.max(1, cx(s.r)));
  for (const y of [Math.max(1, s.r.t + 2), cy(s.r), Math.min(innerHeight - 2, s.r.b - 2)]) {
    let bar = null;
    for (let e = at(x, y); e && e !== D.body && e !== root(); e = up(e)) if (/fixed|sticky/.test(getComputedStyle(e).position)) bar = e;
    const b = bar && box(bar);
    if (!b || !(b.h < innerHeight * .25 || (b.h < innerHeight * .5 && b.w > innerWidth * .6 && (b.t < 4 || b.b > innerHeight - 4)))) return false;
  }
  return true;
}
/** Hidden now by a box with its own scroll: it comes out by itself when chosen. */
function scrolledOut(s) {
  for (let e = up(s.el); e && e !== D.body && e !== root(); e = up(e)) {
    const b = box(e), c = css(e);
    if ((cx(s.r) < b.l || cx(s.r) > b.r) && /auto|scroll/.test(c.overflowX) && e.scrollWidth > e.clientWidth + 4) return true;
    if ((cy(s.r) < b.t || cy(s.r) > b.b) && /auto|scroll/.test(c.overflowY) && e.scrollHeight > e.clientHeight + 4) return true;
  }
  return false;
}

let touched = false, since = 0, lost = 0, on = false, chosen = null, last = null, column = null, address = '', pointer = null, asked = null;
const rectOf = s => {
  if (s.frame) return guestRect(s);
  let own = (s.card?.isConnected ? [s.card, s.el] : [s.el]).filter(e => e.isConnected);
  // Half loaded, what is around a player may have been taken for it: it is never much taller than its video.
  if (s.video && own.length > 1 && area(box(s.el)) > innerWidth * innerHeight * .2 && box(s.card).h > box(s.el).h * 1.5) own = [playerOf(s.el), s.el];
  const all = own.map(box).filter(r => r.w > 0);
  if (!s.card && !s.within) for (const e of s.all) if (e.isConnected && e !== s.el && goes(e) && goes(e) === goes(s.el)) all.push(box(e));
  return all.length ? clip(own[0], all.reduce((a, b) => join(a, b))) : null;
};
/** What can be pressed of it, with what floats over it now. */
const parts = s => { if (s.frame) return [s.el]; const r = rectOf(s); return [...s.all, ...(s.over || []).filter(e => r && e.isConnected && shared(box(e), r) > area(box(e)) * .6)]; };
const alive = s => {
  if (!s) return false;
  if (s.frame) return shown(s.el) && !!guestRect(s);
  if (!s.el.isConnected) { const other = s.all.find(e => e.isConnected && shown(e)); if (!other) return false; s.el = other; }
  return shown(s.el) && !!rectOf(s);
};
/** The page drew it again: the same link, near where it was. */
const again = s => s && !s.frame && last && stops().filter(o => !o.frame && o.el.tagName === s.el.tagName && apart(o.r, last) < 60 &&
  (s.el.href ? o.el.href === s.el.href : area(o.r) > area(last) * .6 && area(o.r) < area(last) * 1.7))[0];

function first(fresh) {
  let list = stops().filter(s => s.r.t < innerHeight - 10 && s.r.b > 10 && s.r.l < innerWidth && s.r.r > 0 && (s.frame || parts(s).some(e => reach(e, clip(e)))));
  // A small page within the page (an advert, nearly always) is no place to begin.
  const own_ones = list.filter(s => !(s.frame || parts(s).every(e => e.tagName === 'IFRAME')) || area(s.r) > innerWidth * innerHeight * .2);
  if ((!last || fresh) && own_ones.some(s => !stays(s))) list = own_ones;
  const bar = dialog() ? () => 0 : s => stays(s) && list.some(o => !stays(o)) ? 500 : 0;
  const video = list.filter(s => s.video).sort((a, b) => area(b.r) - area(a.r))[0];
  if (video && area(video.r) > innerWidth * innerHeight * .12) return video;
  const hidden = s => !s.frame && !stays(s) && s.r.t < innerHeight * .12 && s.r.h < innerHeight * .8 && !parts(s).some(e => { const r = clip(e), top = at(cx(r), Math.max(1, r.t + 6)); return top && r.t >= 0 && inside(top, e); }) ? 600 : 0;
  const near = last && !fresh ? s => apart(s.r, last) + bar(s) : s => s.r.t + s.r.l * .4 - Math.min(area(s.r), 60000) / 150 + bar(s) + hidden(s);
  const best = list.sort((a, b) => near(a) - near(b))[0] || null;
  if (best && (!last || fresh) && !dialog() && !(best.card && area(best.r) > 9000 && !stays(best))) {
    const cards = list.filter(s => s.card && area(s.r) > 9000 && !stays(s) && !hidden(s)), whole = cards.find(s => cy(s.r) < innerHeight) || cards.find(s => innerHeight - s.r.t > 60);
    if (whole) return whole;
    const title = [...D.querySelectorAll('h1')].find(e => shown(e) && box(e).h > 8 && box(e).t < innerHeight * .8);
    const body = list.filter(s => !stays(s) && !(s.el instanceof Element && s.el.closest('header,nav,[role=banner],[role=navigation]')));
    if (title && body.length) { const t = box(title), far = s => apart(s.r, t) + (s.r.b < t.t ? 300 : 0); return body.sort((a, b) => far(a) - far(b))[0]; }
    if (body.length && best.el instanceof Element && best.el.closest('header,nav,[role=banner],[role=navigation]')) return body[0];
  }
  return best;
}
/** The part of the window that no bar covers, from top to bottom. */
function open_space() {
  let t = 0, b = innerHeight;
  for (const fx of [.25, .5, .75]) for (const low of [false, true]) {
    let bar = null;
    for (let e = at(innerWidth * fx, low ? innerHeight - 5 : 5); e && e !== D.body && e !== root(); e = up(e)) if (/fixed|sticky/.test(getComputedStyle(e).position)) { const r = box(e); if (r.w > innerWidth * .55 && r.h < innerHeight * .45) bar = r; }
    if (bar && low && bar.b > innerHeight - 8) b = Math.min(b, bar.t);
    if (bar && !low && bar.t < 8) t = Math.max(t, bar.b);
  }
  return {t, b};
}
function choose(s, still) {
  chosen = s; pointer = null;
  if (!s) return;
  const r = s.r = rectOf(s) || s.r; last = r;
  if (!still && !s.frame && !s.within?.video && !stays(s)) {
    const free = open_space(), high = free.b - free.t, tall = r.h > high * .8, edge = innerHeight * .05;
    if (r.t < free.t + edge || r.b > free.b - edge) glide = {e: scrolls(s.el, 'Y'), stop: s, goal: (tall ? free.t + edge : free.t + high / 2) / innerHeight, tall, until: performance.now() + 900};
    const row = scrolls(s.el, 'X');
    if (row) { const b = row === root() ? {l: 0, r: innerWidth} : box(row); if (r.l < b.l || r.r > b.r) row.scrollBy({left: (cx(r) - (b.l + b.r) / 2) / Z(), behavior: 'smooth'}); }
  }
  wake();
}
/** What scrolls it, sideways (X) or up and down (Y). */
function scrolls(el, axis) {
  for (let e = up(el); e && e !== D.body && e !== root(); e = up(e)) {
    const s = getComputedStyle(e);
    if (/auto|scroll/.test(s['overflow' + axis]) && (axis === 'X' ? e.scrollWidth > e.clientWidth + 4 : e.scrollHeight > e.clientHeight + 4)) return e;
    if (s.position === 'fixed') return null;
  }
  return axis === 'Y' ? D.scrollingElement || root() : null;
}
// Which box a direction goes to: the browser's own rule for television remotes, ported from Chromium's
// spatial_navigation.cc (Copyright (C) 2009 Nokia Corporation, Antonio Gomes; BSD licence).
// Every box counts the same: only how near it is and how well it lines up.
const meets = (a, b) => a.l <= b.r && b.l <= a.r && a.t <= b.b && b.t <= a.b;
const holds = (a, b) => a.l <= b.l && a.r >= b.r && a.t <= b.t && a.b >= b.b;
const below = (a, b) => a.t >= b.b || (a.t > b.t && meets(a, b)), above = (a, b) => a.b <= b.t || (a.b < b.b && meets(a, b));
const rightOf = (a, b) => a.l >= b.r || (a.l > b.l && meets(a, b)), leftOf = (a, b) => a.r <= b.l || (a.r < b.r && meets(a, b));
const TOWARDS = {up: above, down: below, left: leftOf, right: rightOf};
function distance(dir, from, to) {
  if (holds(to, from) || !(holds(from, to) || TOWARDS[dir](to, from))) return Infinity;
  let total = 0;
  if (meets(from, to)) {
    // Two that overlap: only on, never back and forth between them.
    if (!holds(from, to) && (dir === 'down' ? cy(to) <= cy(from) + 2 : dir === 'up' ? cy(to) >= cy(from) - 2 : dir === 'right' ? cx(to) <= cx(from) + 2 : cx(to) >= cx(from) - 2)) return Infinity;
    // Sideways, one that only grazes it from below or above is not beside it.
    if (!holds(from, to) && (dir === 'left' || dir === 'right') && Math.min(from.b, to.b) - Math.max(from.t, to.t) < Math.min(from.h, to.h) * .5) return Infinity;
    total = -1e6;
    from = {...from};
    if (dir === 'down') from.b = from.t; else if (dir === 'up') from.t = from.b; else if (dir === 'right') from.r = from.l; else from.l = from.r;
  }
  const side = dir === 'left' || dir === 'right';
  const x = dir === 'left' ? Math.max(0, from.l - to.r) : dir === 'right' ? Math.max(0, to.l - from.r) : rightOf(from, to) ? Math.max(0, from.l - to.r) : rightOf(to, from) ? Math.max(0, to.l - from.r) : 0;
  const y = dir === 'up' ? Math.max(0, from.t - to.b) : dir === 'down' ? Math.max(0, to.t - from.b) : below(from, to) ? Math.max(0, from.t - to.b) : below(to, from) ? Math.max(0, to.t - from.b) : 0;
  const over = side ? Math.min(from.b, to.b) - Math.max(from.t, to.t) : Math.min(from.r, to.r) - Math.max(from.l, to.l), size = Math.max(1, side ? from.h : from.w);
  const off = ((side ? y : x) + (over > 0 ? 0 : size / 2)) * (side ? 30 : 2);
  return total + Math.hypot(x, y) + off + (side ? x : y) - 5 * Math.max(0, over) / size;
}
const inset = r => ({l: r.l + 1, t: r.t + 1, r: r.r - 1, b: r.b - 1, w: r.w - 2, h: r.h - 2}); // boxes that only touch do not overlap
const side_way = dir => dir === 'left' || dir === 'right';
// Used with a finger or the mouse, no frame is shown; the gamepad's first press brings it back.
const HAND = 'steampip-hand';
/** The page before this one was left by touching it. */
function touching() { try { const at = +sessionStorage.getItem(HAND) || 0; return Date.now() - at < 5000; } catch (_) { return false; } }
let hand = false, ours = 0; // until when a click on the page is one of our own
addEventListener('pointerdown', e => {
  if (!on || !e.isTrusted) return;
  if (performance.now() < ours) { ours = 0; return; }
  hand = true; pointer = null; room = null; touched = true; wake();
  try { sessionStorage.setItem(HAND, String(Date.now())); } catch (_) {}
}, {capture: true, passive: true});
function hands() { hand = true; wake(); return state(); }
/** Whether this press was only to bring the frame out. */
function handed() {
  if (!hand) return false;
  hand = false; try { sessionStorage.removeItem(HAND); } catch (_) {}
  if (watched()) return false;
  if (shy) reveal();
  const r = alive(chosen) && rectOf(chosen);
  if (!r || r.b < 10 || r.t > innerHeight - 10) choose(first(true), true);
  drawn = null; touched = true; wake(); return alive(chosen);
}
function move(dir) {
  if (handed()) return state();
  touched = true;
  const watching = !room && watched();
  if (watching) return dir === 'left' ? seek(-10) : dir === 'right' ? seek(10) : state();
  if (pointer) { last = {l: pointer.x, r: pointer.x, t: pointer.y, b: pointer.y, w: 0, h: 0}; choose(first()); return state(); }
  if (room?.video && !contents(room).length) return state();
  if (brought() && !(chosen.video && !side_way(dir) && shorts(scroller(rectOf(chosen))))) return state();
  if (!alive(chosen)) { choose(first()); return state(); }
  const from = rectOf(chosen), side = dir === 'left' || dir === 'right', forward = dir === 'right' || dir === 'down';
  if (from.b < 0 || from.t > innerHeight) { last = {...from, t: from.b < 0 ? 0 : innerHeight, b: from.b < 0 ? 0 : innerHeight, h: 0}; choose(first()); return state(); }
  if (column === null) column = cx(from);
  const start = inset(from), page = scroller(from);
  let list = stops().filter(s => !s.all.some(e => chosen.all.includes(e)));
  if (popup && inside(chosen.el, popup.el)) list = list.filter(s => inside(s.el, popup.el));
  if (side) list = list.filter(s => s.r.b > 4 && s.r.t < innerHeight - 4); // sideways nothing comes into sight
  const nearest = some => {
    let best = null, least = Infinity;
    for (const s of some) {
      // Of two just as near, the one in the column it came down by.
      const far = distance(dir, start, inset(s.r)) + (side ? 0 : Math.max(0, s.r.l - column, column - s.r.r) * .01);
      if (far < least) { least = far; best = s; }
    }
    return best;
  };
  // On the video itself, up and down pass to another; its buttons are at its side.
  if (!side && chosen.video && !dialog() && !popup && shorts(page)) return pass(page, forward);
  let best;
  if (!side && (!stays(chosen) || notice(chosen)) && !dialog()) {
    // The page goes on under its bars: they come when it ends.
    const room = forward ? page.scrollHeight - page.clientHeight - page.scrollTop : page.scrollTop;
    const inNotice = notice(chosen);
    best = nearest(list.filter(s => !stays(s) || (notice(s) && (inNotice || !passed))));
    if (best && !inNotice && notice(best)) best = nearest(list.filter(s => notice(s) && s.el.matches('button,[role=button],input'))) || best;
    if (inNotice && best && !notice(best)) passed = true;
    if (best && room > 4 && (forward ? best.r.t - from.b : from.t - best.r.b) > innerHeight * .9) best = null;
    if (room <= 4) best = nearest(list);
    // Half loaded, the next thing may be screens away: what goes between is still to come.
    if (best && !stays(best) && page.scrollHeight - page.clientHeight <= 4 && (forward ? best.r.t - from.b : from.t - best.r.b) > innerHeight * .9) best = null;
  } else best = nearest(list);
  if (best) { if (popup) popup.hits = 0; choose(best); if (side) column = null; return state(); }
  if (popup && inside(chosen.el, popup.el)) { if (++popup.hits > 1 && area(box(popup.el)) > innerWidth * innerHeight * .2) popup = front = null; bump = side ? {x: forward ? 5 : -5, y: 0} : {x: 0, y: forward ? 5 : -5}; wake(); return state(); }
  if (room?.bar && dir !== 'up') { bump = side ? {x: forward ? 5 : -5, y: 0} : {x: 0, y: 5}; wake(); return state(); }
  if (room) { if (!room.video || !side) leave(); return state(); } // past its last thing: back to the whole card
  const f = !side && chosen.frame && frames.get(chosen.frame);
  if (f && f[dir]) return {...state(), roll: [chosen.frame, forward ? 1 : -1]};
  if (!side && shorts(page)) return pass(page, forward);
  if (!side) glide = {e: page, left: innerHeight * (forward ? .6 : -.6), until: performance.now() + 900};
  bump = side ? {x: forward ? 5 : -5, y: 0} : {x: 0, y: forward ? 5 : -5}; wake();
  return state();
}
/** Stays in place while the page moves (a bar at the top, a menu at the side). */
function stays(s) {
  if (s.stays === undefined) {
    s.stays = false;
    for (let e = s.el; e; e = up(e)) if (/fixed|sticky/.test(getComputedStyle(e).position)) { s.stays = true; break; }
    // Pages that scroll in a box of their own: what is out of it is their bars.
    const page = s.stays ? root() : scroller({l: innerWidth / 2, r: innerWidth / 2, t: innerHeight * .6, b: innerHeight * .6});
    if (page !== root() && page !== D.body && !inside(s.el, page) && area(box(page)) > innerWidth * innerHeight * .4) s.stays = true;
  }
  return s.stays;
}
/** Laid over the page to be answered: neither a bar at the top nor a thin one. */
function notice(s) {
  let layer = null;
  for (let e = s.el; e && e !== D.body && e !== root(); e = up(e)) if (getComputedStyle(e).position === 'fixed') layer = e;
  if (!layer) return false;
  let b = box(layer);
  for (let e = s.el; e && e !== layer; e = up(e)) { const r = box(e); if (area(r) > area(b)) b = r; }
  // One in a corner is reached sideways: going down the page must not end in it.
  return b.t > innerHeight * .1 && b.w > innerWidth * .45 && b.h > innerHeight * .12 && b.h < innerHeight * .95;
}
function scroller(r) {
  for (let e = at(Math.min(innerWidth - 2, Math.max(1, cx(r))), Math.min(innerHeight - 2, Math.max(1, cy(r)))); e && e !== D.body && e !== root(); e = up(e))
    if (e.scrollHeight > e.clientHeight + 8 && /auto|scroll/.test(getComputedStyle(e).overflowY)) return e;
  return D.scrollingElement || root();
}

// Video
/** A sample that plays on a card: what is under the video, or around it, leads to another page. */
function sample(v) {
  const r = box(v); if (area(r) > innerWidth * innerHeight * .45) return false;
  const away = e => e instanceof Element && goes(e) && goes(e).split('#')[0] !== location.href.split('#')[0];
  for (let e = up(v); e && e !== D.body && e !== root(); e = up(e)) if (away(e)) return true;
  if (among(v)) return true;
  // The picture it plays over is right under it, with its same edges: another card further back is not it.
  const same = e => { const b = box(e); return Math.abs(b.l - r.l) < 30 && Math.abs(b.r - r.r) < 30 && Math.abs(b.t - r.t) < 30; };
  let hits = 0;
  for (const [fx, fy] of [[.5, .5], [.3, .3], [.7, .3], [.3, .65], [.7, .65]]) {
    const x = r.l + r.w * fx, y = r.t + r.h * fy;
    if (x > 0 && y > 0 && x < innerWidth && y < innerHeight && over(v, x, y).some(([e, above]) => { const a = e.closest?.('a') || e; return away(a) && (above || same(a) || same(e)); })) hits++;
  }
  return hits > 2;
}
/** What is at that point, and whether it is above the video. */
function over(v, x, y) { const all = v.getRootNode().elementsFromPoint(x, y), at = all.indexOf(v); return all.map((e, i) => [e, i < at]); }
/** One of a row or a list of cards alike, none of them near as tall as the window: a card with a video, not a player. */
function among(v) {
  const r = box(v);
  for (let e = v; e && e !== D.body && e !== root(); e = e.parentElement) {
    const b = box(e), list = e.parentElement;
    if (!list || b.h > innerHeight * .7 || area(b) > innerWidth * innerHeight * .45) return false;
    if (!e.classList.length || list.children.length < 3 || b.w < r.w * .9 || b.h < r.h * .9) continue;
    let alike = 0;
    for (const k of list.children) if (k !== e && k.tagName === e.tagName && [...e.classList].some(c => k.classList.contains(c))) { const o = box(k); if (o.w > b.w * .6 && o.w < b.w * 1.7 && o.h > b.h * .5 && o.h < b.h * 2 && k.querySelector('img,video,picture,canvas') && ++alike > 1) return true; }
  }
  return false;
}
/** The page and the closed boxes within it, looked for now and then: this is asked at every frame. */
let holes = [], holes_at = -1e9;
function within_all() {
  if (performance.now() - holes_at > 800) {
    holes_at = performance.now(); holes = [];
    const walk = node => { for (const e of node.querySelectorAll('*')) { const inner = shade(e); if (inner) { holes.push(inner); walk(inner); } } };
    walk(D);
  }
  return [D, ...holes];
}
const videos = () => within_all().flatMap(n => [...n.querySelectorAll('video')]).filter(v => v.readyState > 0 && box(v).w > 120 && !sample(v)).sort((a, b) => area(box(b)) - area(box(a)));
const video = () => videos().find(v => !v.paused) || videos()[0] || null;
/** One worth its buttons in the guide: playing, or seen. */
const shownVideo = () => { const v = video(); if (!v) return null; const r = box(v); return r.w >= 200 && r.h >= 110 && (!v.paused || (r.b > 40 && r.t < innerHeight - 40 && shown(v))) ? v : null; };
/** Watching: the video is all there is on screen. */
function watched() {
  const v = video();
  if (!v) return D.fullscreenElement?.tagName === 'IFRAME' ? D.fullscreenElement : null;
  return (D.fullscreenElement && !half(v)) || (root().hasAttribute('data-steampip-fills') && box(v).w > innerWidth * .85) ? v : null; // with the chat beside it, it is still a page
}
/** The whole page went to fullscreen and its video did not: it is still a page. */
function half(v) {
  const f = D.fullscreenElement;
  return !!f && (f === root() || f === D.body || !!f.querySelector('header,nav,[role=banner]')) && little(v);
}
/** All the way out: a page may have gone in twice, its box first and the video after. */
async function out_of_full() { for (let i = 0; i < 4 && D.fullscreenElement; i++) await D.exitFullscreen(); }
let halved = 0, silent = 0;
/** Neither state is one to stay in: the first is left, and so is a player that shows no buttons. */
function unstick(now) {
  const v = video();
  if (v && half(v)) { halved = halved || now; if (now - halved > 900) { halved = 0; if (room?.video) leave(); out_of_full().catch(() => {}); } } else halved = 0;
  if (room?.video && !contents(room).length) { silent = silent || now; if (now - silent > 2500) { silent = 0; leave(); } } else silent = 0;
}
const clock = s => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, p = n => String(n).padStart(2, '0'); return h ? `${h}:${p(m)}:${p(s % 60)}` : `${m}:${p(s % 60)}`; };
function seek(by) {
  const v = video(), f = far();
  if (f) return {...state(), far: [f.frame, `seek(${by})`]};
  if (v && Number.isFinite(v.duration)) {
    const to = Math.min(v.duration - .5, Math.max(0, v.currentTime + by));
    v.currentTime = to; say(`${by > 0 ? '+' : '−'}${Math.abs(by)} s   ${clock(to)} / ${clock(v.duration)}`);
  }
  return state();
}
/** The player as big as the screen, when its own button does not do it. */
async function grow() {
  if (watched()) return true;
  const f = far(); if (f) return [f.frame, 'grow()'];
  const v = video();
  if (!v) return false;
  try { await playerOf(v).requestFullscreen(); await new Promise(r => setTimeout(r, 250)); return little(v) ? 'video' : true; } catch (_) { return 'video'; }
}
/** The picture itself, not its box, leaves room on every side. */
function little(v) {
  const r = box(v), k = v.videoWidth ? Math.min(r.w / v.videoWidth, r.h / v.videoHeight) : 0;
  return (k ? v.videoWidth * k : r.w) < innerWidth * .85 && (k ? v.videoHeight * k : r.h) < innerHeight * .85;
}
/** The box around it grew and the video did not: the video by itself. A page grants one for each press, so it is asked apart. */
async function grow_video() { const v = video(); try { await v.requestFullscreen(); return true; } catch (_) { return false; } }
function toggle() {
  const v = video(), f = far();
  if (f) { say(f.paused ? '▶' : '❚❚'); return {...state(), far: [f.frame, 'toggle()']}; }
  if (v) { if (v.paused) { v.play().catch(() => {}); say('▶'); } else { v.pause(); say('❚❚'); } }
  return state();
}

/** A player in a website within this one: what is asked of it goes there. */
const far = () => { if (video()) return null; for (const [frame, f] of frames) if (f.video && f.el.isConnected && worthy(f.el)) return {frame, ...f.video}; return null; };
const inner = () => { const v = shownVideo(); return v ? {paused: v.paused, live: !Number.isFinite(v.duration)} : null; };
// The press
const TEXT = ['text', 'search', 'email', 'url', 'tel', 'password', 'number', ''];
const writes = el => el && (el.tagName === 'TEXTAREA' || el.isContentEditable || (el.tagName === 'INPUT' && TEXT.includes(el.type)) || /^(textbox|searchbox)$/.test(el.getAttribute?.('role') || ''));
/** Where this page is searched. */
function finder() {
  const all = [...D.querySelectorAll('input,textarea,[role=searchbox],[role=combobox]')].filter(e => writes(e) && e.type !== 'password' && e.type !== 'email' && shown(e) && box(e).w > 60);
  const says = e => /search|buscar|busca|query|suche|recherche|cerca|検索|搜索|поиск/i.test([e.type, e.name, e.id, e.placeholder, e.ariaLabel, e.getAttribute('role'), e.closest('form,[role=search]')?.getAttribute('role'), e.closest('form')?.action].join(' ')) || e.name === 'q';
  return all.filter(says).sort((a, b) => box(a).t - box(b).t)[0] || null;
}
function search() {
  hand = false;
  const el = finder(); if (!el) { tell('noSearch'); return state(); }
  room = null; touched = true;
  if (!reach(el, clip(el))) { (D.scrollingElement || root()).scrollTo({top: 0, behavior: 'instant'}); el.scrollIntoView({block: 'nearest', behavior: 'instant'}); }
  const s = stops().find(s => s.all.includes(el)) || {el, r: box(el), all: [el]};
  choose(s, true); return press();
}
/** What floats over the page now: menus and panels, said by where they are, not by what they call themselves. */
function floating() {
  const found = new Set(), spots = [[.08, .3], [.08, .7], [.5, .3], [.5, .6], [.92, .3], [.92, .7], [.5, .92]].map(([x, y]) => [innerWidth * x, innerHeight * y]);
  // A menu comes out next to what was pressed.
  const c = chosen && chosen.r;
  if (c) for (const far of [30, 90]) spots.push([cx(c), c.t - far], [cx(c), c.b + far], [c.l - far, cy(c)], [c.r + far, cy(c)], [c.l - far, c.b + far], [c.r + far, c.b + far], [c.l - far, c.t - far], [c.r + far, c.t - far]);
  const player = room?.video ? room.card : null; // its menus are told apart within it
  for (const [x, y] of spots.filter(([x, y]) => x > 0 && y > 0 && x < innerWidth && y < innerHeight))
    for (let e = at(x, y), top = null; ; e = up(e)) {
      if (player && e === player) { if (top) found.add(top); break; }
      // What also holds the thing pressed (a bar with its button and the menu below) is not the menu.
      if (!e || e === D.body || e === root() || (chosen && !chosen.frame && inside(chosen.el, e))) { if (top) found.add(top); break; }
      const s = getComputedStyle(e);
      if (s.position === 'fixed' || (s.position === 'absolute' && parseInt(s.zIndex) > 0)) top = e;
    }
  return found;
}
let under = null, pressed = null; // what floated already before the last press, and what was pressed
/** What was chosen when leaving a page, to be there again when coming back. */
const places = new Map(); let wanted = null;
const sign = s => ({href: s.all.map(goes).find(Boolean) || '', tag: s.el.tagName, name: called(s.el), t: s.r.t, r: s.r, y: (scrolls(s.el, 'Y') || root()).scrollTop});
function place() { if (alive(chosen) && !chosen.frame) places.set(location.href, sign(chosen)); const p = places.get(location.href); return p ? [location.href, p] : null; }
function recall(url, p) { places.set(url, p); if (url === location.href) returning(); }
function returning() { wanted = places.get(location.href) || null; if (wanted) wanted.until = performance.now() + 7000; }
/** The same address, though one of them has gained a tracking tail since. */
function alike(a, b) {
  if (a === b) return true;
  try { const x = new URL(a), y = new URL(b); return x.origin === y.origin && x.pathname === y.pathname && [...x.searchParams].every(([k, v]) => !y.searchParams.has(k) || y.searchParams.get(k) === v) && (![...x.searchParams].length || !([...y.searchParams].length) ? x.pathname.length > 8 : [...x.searchParams.keys()].some(k => y.searchParams.has(k))); } catch (_) { return false; }
}
let turns = 0, went = false; // by our own way back
function find_place() {
  if (!wanted) return false;
  if (touched || performance.now() > wanted.until) { wanted = null; return false; }
  const s = stops().filter(o => !o.frame && (wanted.href ? o.all.some(e => goes(e) && alike(goes(e), wanted.href)) : o.el.tagName === wanted.tag && called(o.el) === wanted.name)).sort((a, b) => Math.abs(a.r.t - wanted.t) - Math.abs(b.r.t - wanted.t))[0];
  if (!s) {
    // It may be further down, and the page has not gone back there by itself.
    const page = D.scrollingElement || root();
    if (shy && !wanted.helped && wanted.y > 60 && performance.now() - since > 700 && Math.abs(page.scrollTop - wanted.y) > 60) { wanted.helped = true; page.scrollTop = wanted.y; }
    return false;
  }
  if (!chosen || !s.all.some(e => chosen.all.includes(e))) choose(s, true);
  // The page finds its place again on its own, or is helped, while it finishes loading.
  const page = scrolls(s.el, 'Y'); s.r = rectOf(s) || s.r;
  if (page && !stays(s) && Math.abs(s.r.t - wanted.t) > 60) page.scrollTop = Math.abs(page.scrollTop - wanted.y) > 60 ? wanted.y : page.scrollTop + (s.r.t - wanted.t) / Z();
  return true;
}
let popup = null, opened_at = 0; // {el, by}: the menu that the last press opened
/** Into the menu that has just come out. */
function into() {
  if (popup && !(popup.el.isConnected && shown(popup.el) && box(popup.el).h > 20)) { const {by, from} = popup; popup = null; front = null; if (!alive(chosen) && alive(by)) { if (alive(from)) room = from; choose(by, true); } }
  if (popup || !under || pointer || !chosen || performance.now() - opened_at > 1600 || writes(chosen.el)) return;
  // What was pressed went away, or the frame went elsewhere meanwhile: nothing came out of it. (A YouTube Premium notice
  // closed with its own button, the frame jumped to the top, and the bar always up there was taken for a menu: Zaska, 2026-12-30.)
  if (!alive(chosen) || chosen.el !== pressed) { under = null; return; }
  for (const e of floating()) {
    if (under.has(e) || [...under].some(o => inside(o, e)) || inside(chosen.el, e) || area(box(e)) > innerWidth * innerHeight * .42) continue;
    // Opened from within a card, it often comes out elsewhere in the page: the whole of it is looked at.
    const from = room && !room.video && !inside(e, room.card || room.el) ? room : null, before = room;
    if (from) room = null;
    front = e;
    const list = stops().filter(o => !o.frame && inside(o.el, e)), s = list.filter(o => reach(o.el, clip(o.el))).sort((a, b) => a.r.t - b.r.t || a.r.l - b.r.l)[0];
    if (s && list.length > 1) {
      let el = e; // its wrapping may have no size of its own: then, what is around all its things
      if (!shown(e) || box(e).h <= 20) for (el = s.el; el !== e && !(box(el).h > 20 && list.every(o => inside(o.el, el)));) el = up(el) || e;
      popup = {el, by: chosen, from, hits: 0}; front = el; choose(s, true); return;
    }
    front = null; room = before;
  }
}
/** After Escape: if the menu does not mind it, the press that opened it closes it. */
function closed() {
  if (!popup) return null;
  const {el, by, from} = popup; popup = null; front = null;
  if (alive(from) && alive(by)) room = from;
  const open = el.isConnected && shown(el) && box(el).h > 20;
  if (alive(by)) { choose(by, true); if (open) return reach(by.el, clip(by.el)); }
  return null;
}
function press() {
  if (handed()) return state();
  if (!pointer && !watched() && !(chosen?.video && alive(chosen)) && brought()) return state();
  touched = true; under = floating(); pressed = chosen?.el ?? null; opened_at = performance.now();
  if (pointer) {
    let el = at(pointer.x, pointer.y);
    for (; el && !writes(el); el = up(el));
    pulse = 1; wake();
    return {click: {x: pointer.x, y: pointer.y}, writes: !!el};
  }
  if (!room && (watched() || (alive(chosen) && chosen.video))) {
    const el = skip(); if (el) return {click: reach(el, clip(el))};
    if (watched()) return toggle();
  }
  if (!alive(chosen)) { choose(first()); return state(); }
  if (chosen.video) return {fullscreen: true};
  if (chosen.frame) { const r = guestRect(chosen); pulse = 1; wake(); return {click: {x: cx(r), y: cy(r)}, writes: chosen.text}; }
  let el = chosen.el, point = reach(el, clip(el)) || null;
  if (!point) for (const other of parts(chosen)) if ((point = reach(other, clip(other)))) { el = other; break; }
  if (!point) { el.scrollIntoView({block: 'center', behavior: 'instant'}); point = reach(el); }
  pulse = 1; wake();
  if (!point) { el.click(); return {writes: writes(el)}; }
  return {click: point, writes: writes(el)};
}
function back() {
  if (popup && popup.el.isConnected && shown(popup.el)) return 'menu';
  if (room) { leave(); return 'done'; }
  if (D.fullscreenElement) { out_of_full().catch(() => {}); return 'done'; }
  const open = dialog();
  if (open && asked !== open) { asked = open; return 'escape'; }
  if (under && [...floating()].some(e => !under.has(e))) { under = null; return 'escape'; }
  went = true; return 'history';
}

// The pointer
let speed = {x: 0, y: 0, until: 0};
function stick(x, y) {
  if (x || y) hand = false;
  if (!pointer) {
    if (!x && !y) return null;
    const r = alive(chosen) && rectOf(chosen);
    pointer = r && cy(r) > 0 && cy(r) < innerHeight ? {x: cx(r), y: cy(r)} : {x: innerWidth / 2, y: innerHeight / 2};
  }
  speed = {x, y, until: performance.now() + 200}; glide = null;
  wake();
  return {x: pointer.x, y: pointer.y};
}

// What is drawn: the frame, the pointer and short notes.
let passed = false; // the notice of this page was already seen
let glide = null, host = null, frame, arrow, note, raf = 0, drawn = null, before = 0, bump = null, pulse = 0, quiet = 0, noteTimer = 0;
function build() {
  host = D.createElement('div'); host.id = 'steam-pip-pad'; host.popover = 'manual';
  const inner = host.attachShadow({mode: 'closed'});
  Object.assign(host.style, {all: 'initial', position: 'fixed', left: '0', top: '0', width: '0', height: '0', margin: '0', padding: '0', border: '0', overflow: 'visible', background: 'transparent', pointerEvents: 'none', display: 'block', zIndex: '2147483647'});
  const make = style => { const e = D.createElement('div'); Object.assign(e.style, {position: 'fixed', left: '0', top: '0', boxSizing: 'border-box', pointerEvents: 'none', ...style}); inner.append(e); return e; };
  // White needs something dark by it to be seen on a white page: within, so that nothing parts it from its glow.
  frame = make({border: '3px solid #fff', borderRadius: '12px', boxShadow: '0 0 13px 2px rgba(255,255,255,.36), 0 5px 24px rgba(0,0,0,.42), inset 0 0 0 2px rgba(0,0,0,.72)', opacity: '0', transition: 'opacity .15s', willChange: 'transform,width,height'});
  arrow = make({width: '26px', height: '26px', margin: '-13px 0 0 -13px', borderRadius: '50%', background: 'rgba(255,255,255,.35)', border: '3px solid #fff', boxShadow: '0 0 0 1.5px rgba(0,0,0,.6), 0 2px 10px rgba(0,0,0,.6)', opacity: '0', transition: 'opacity .15s'});
  note = make({left: '50%', top: 'auto', bottom: '9%', transform: 'translateX(-50%)', padding: '10px 20px', borderRadius: '14px', background: 'rgba(14,20,27,.88)', color: '#fff', font: '600 19px "Motiva Sans",system-ui,sans-serif', whiteSpace: 'pre', opacity: '0', transition: 'opacity .18s'});
}
function attach(again) {
  if (!host) build();
  if (!host.isConnected) { root().append(host); again = true; }
  if (again) { try { host.hidePopover(); } catch (_) {} try { host.showPopover(); } catch (_) {} }
  // The page may be zoomed by us; what is drawn here is not.
  host.style.zoom = String(1 / (parseFloat(getComputedStyle(root()).zoom) || 1));
}
function say(text) {
  attach(); note.textContent = text; note.style.opacity = '1';
  clearTimeout(noteTimer); noteTimer = setTimeout(() => { note.style.opacity = '0'; }, text.length > 25 ? 2400 : 1100);
}
/** In the interface's language, which sends the words. */
let words = {};
function tell(key) { if (words[key]) say(words[key]); }
function wake() { if (on) { quiet = 0; if (!raf) { before = performance.now(); raf = requestAnimationFrame(draw); } } }
/** Short videos, one after another: one fills the window, in a page that goes by pages or that does not scroll. */
function shorts(page) {
  const v = !dialog() && !popup && video();
  if (!v) return false;
  const r = box(v);
  if (paged(page)) return r.h > innerHeight * .8;
  // Any other page has nothing to scroll either while it loads: an upright video from edge to edge only.
  return page.scrollHeight - page.clientHeight <= 4 && r.h > r.w && r.t < 5 && r.b > innerHeight - 5;
}
function pass(page, on) {
  if (paged(page)) { turn(page, on ? 1 : -1); wake(); return state(); }
  // Without anything to scroll, the arrow key is what passes them.
  if (performance.now() - turned < 450) return state();
  turned = performance.now(); return {...state(), key: on ? 'ArrowDown' : 'ArrowUp'};
}
/** One that goes a page at a time (short videos): each little push would be a page more. */
const paged = e => [e, ...(e === root() ? [D.body] : [])].some(x => x && /(y|both|block)\s+mandatory/.test(getComputedStyle(x).scrollSnapType));
let turned = 0;
function turn(e, way) {
  if (performance.now() - turned < 450) return;
  turned = performance.now();
  e.scrollBy({top: e.clientHeight * way, behavior: 'smooth'});
  // What was chosen may have gone with its page.
  setTimeout(() => { if (on && !pointer && !room && (!alive(chosen) || cy(rectOf(chosen)) < 0 || cy(rectOf(chosen)) > innerHeight)) { last = null; choose(first(true), true); wake(); } }, 700);
}
function draw(now) {
  raf = 0;
  if (!on) return;
  const dt = Math.min(50, now - before) / 1000; before = now;
  attach();
  let busy = false, gliding = false;
  if (glide) {
    // Eased by us: the browser's own smooth scrolling is slow and stops when asked again.
    const r = glide.stop && rectOf(glide.stop), left = glide.stop ? (r ? (glide.tall ? r.t : cy(r)) - innerHeight * glide.goal : 0) : glide.left;
    const step = left * (1 - Math.exp(-dt * 13)), sure = Math.abs(step) < 1 ? Math.sign(left) * Math.min(1, Math.abs(left)) : step;
    if (!glide.e || Math.abs(left) < 1 || now > glide.until) glide = null;
    else if (paged(glide.e)) { if (Math.abs(left) > glide.e.clientHeight * Z() * .5) turn(glide.e, Math.sign(left)); glide = null; busy = true; }
    else {
      const was = glide.e.scrollTop;
      glide.e.scrollBy({top: sure / Z(), behavior: 'instant'});
      // The frame goes with the page: chasing a box that is on its way back, it went past it and bounced.
      if (drawn) drawn.y -= (glide.e.scrollTop - was) * Z();
      gliding = true;
      if (glide.e.scrollTop === was && Math.abs(sure) >= 1) glide = null; else if (!glide.stop) glide.left -= sure;
      busy = true;
    }
  }
  if (pointer) {
    if (now < speed.until && (speed.x || speed.y)) {
      const m = Math.hypot(speed.x, speed.y), k = Math.pow(Math.min(1, m), 1.35) / m * innerWidth * .7 * dt, y = pointer.y + speed.y * k;
      pointer.x = Math.min(innerWidth - 2, Math.max(1, pointer.x + speed.x * k));
      const edge = innerHeight * .07;
      if ((speed.y > .15 && y > innerHeight - edge) || (speed.y < -.15 && y < edge)) scroller({l: pointer.x, r: pointer.x, t: pointer.y, b: pointer.y}).scrollBy({top: speed.y * innerHeight * 1.5 * dt / Z(), behavior: 'instant'});
      pointer.y = Math.min(innerHeight - edge * .4, Math.max(edge * .4, y));
      busy = true;
    }
    pulse = Math.max(0, pulse - dt * 6); if (pulse) busy = true;
    arrow.style.transform = `translate(${pointer.x}px,${pointer.y}px) scale(${1 - pulse * .35})`;
  }
  const r = !shy && !hand && !pointer && (room || !watched()) && alive(chosen) ? rectOf(chosen) : null;
  arrow.style.opacity = pointer ? '1' : '0';
  frame.style.opacity = r ? '1' : '0';
  if (r) {
    last = r;
    const pad = 5, want = {x: r.l - pad, y: r.t - pad, w: r.w + pad * 2, h: r.h + pad * 2};
    if (!drawn) drawn = {...want};
    const k = 1 - Math.exp(-dt * (gliding ? 15 : 24)); // hardly faster than the page: what is left of the bounce
    for (const key of ['x', 'y', 'w', 'h']) { drawn[key] += (want[key] - drawn[key]) * k; if (Math.abs(want[key] - drawn[key]) > .4) busy = true; else drawn[key] = want[key]; }
    if (bump) { drawn.x += bump.x; drawn.y += bump.y; bump = null; busy = true; }
    pulse = Math.max(0, pulse - dt * 6); if (pulse) busy = true;
    Object.assign(frame.style, {transform: `translate(${drawn.x}px,${drawn.y}px) scale(${1 - pulse * .04})`, width: drawn.w + 'px', height: drawn.h + 'px'});
  } else if (!chosen || shy) drawn = null;
  quiet = busy ? 0 : quiet + 1;
  // It follows the page a little longer: things move on their own while loading.
  raf = quiet < 90 ? requestAnimationFrame(draw) : 0;
}
// While a page puts itself together what stands out changes: no frame is shown until it keeps still, and then it no longer moves on its own.
let shy = false, was_at = null;
function reveal() { shy = false; wanted = null; was_at = null; drawn = null; }
function hide() { shy = true; was_at = null; drawn = null; }
/** The first press finds no frame yet: it brings it out, where it would have come. */
function brought() {
  if (!shy) return false;
  if (!wanted || !alive(chosen)) { const best = first(true); if (best) choose(best, true); }
  reveal(); touched = true; wake(); return alive(chosen);
}
/** A big card with hardly anything to press in it yet: the place kept for what is still coming. */
const hollow = s => !!s.card && area(s.r) > innerWidth * innerHeight * .2 && parts(s).filter(e => e !== s.card && area(clip(e)) < area(s.r) * .8).reduce((sum, e) => sum + area(clip(e)), 0) < area(s.r) * .25;
/** Whether it can come out: the same thing in the same place for a while. A lone button waits longer: the cards often come after it. Bars alone wait longer, for what is under them. */
function settled_in(found) {
  if (touched || pointer || watched()) { reveal(); return; }
  const time = performance.now() - since;
  if (wanted?.r && !found && time > 2000) {
    // The page came back without it: what is now where it was.
    const near = stops().filter(s => !s.frame && !stays(s) && cy(s.r) > 0 && cy(s.r) < innerHeight && parts(s).some(e => reach(e, clip(e))))
      .sort((a, b) => Math.hypot(cx(a.r) - cx(wanted.r), cy(a.r) - cy(wanted.r)) - Math.hypot(cx(b.r) - cx(wanted.r), cy(b.r) - cy(wanted.r)))[0];
    if (near) { choose(near, true); reveal(); return; }
  }
  if (time > 3000) { if (!alive(chosen)) return; reveal(); return; }
  if (!alive(chosen)) { was_at = null; return; }
  const r = rectOf(chosen), same = was_at && was_at.s.all.some(e => chosen.all.includes(e)) && ['l', 't', 'w', 'h'].every(k => Math.abs(was_at.r[k] - r[k]) < 4);
  was_at = {s: chosen, r, since: same ? was_at.since : performance.now()};
  if ((wanted && !found) || r.h > innerHeight * 1.3 || hollow({...chosen, r})) return; // so tall, it is the page still without its parts
  if (performance.now() - was_at.since > (chosen.video || found ? 250 : chosen.card || dialog() || writes(chosen.el) ? 650 : 1700) && (dialog() || !stays(chosen))) reveal();
}
/** The bar with buttons that some pages keep at the bottom. */
function low_bar() {
  if (pointer || room || dialog() || watched()) return null;
  for (const fx of [.5, .2, .8]) {
    let bar = null;
    for (let e = at(innerWidth * fx, innerHeight - 6); e && e !== D.body && e !== root(); e = up(e)) if (/fixed|sticky/.test(getComputedStyle(e).position)) { const b = box(e); if (b.w > innerWidth * .55 && b.h < innerHeight * .25 && b.b > innerHeight - 8) bar = e; }
    if (bar) return bar;
  }
  return null;
}
/** Into it as into a card: each of its buttons is a box, and leaving it goes back to what was chosen before. */
function bar() {
  hand = false;
  if (room?.bar) return leave();
  const el = low_bar(), items = []; touched = true; if (shy) reveal();
  for (const e of el ? everything(el) : []) {
    if (!e.matches(STRONG) || !shown(e)) continue;
    const r = clip(e); if (r.w < 8 || r.h < 8 || !reach(e, r)) continue;
    const same = items.findIndex(o => shared(o.r, r) > Math.min(area(o.r), area(r)) * .7);
    if (same < 0) items.push({e, r}); else if (area(r) > area(items[same].r)) items[same] = {e, r};
  }
  if (!items.length) { tell('noBottomMenu'); return state(); }
  items.sort((a, b) => a.r.l - b.r.l);
  const NOW = '[aria-selected=true],[aria-current]:not([aria-current=false])', now = items.find(o => o.e.closest(NOW) || o.e.querySelector(NOW)) || items[0];
  const from = chosen; room = {el: items[0].e, all: items.map(o => o.e), r: items[0].r, bar: true, from};
  choose(contents(room).find(s => s.el === now.e) || contents(room)[0], true); return state();
}
/** Asked a few times a second: things appear, go away, or the page changes. */
function look() {
  if (!on) return state();
  // The address may change under one's feet, with nothing pressed (the next story, the next video): it is the same page.
  if (address !== location.href && !went && alive(chosen) && performance.now() - Math.max(opened_at, since) > 5000) address = location.href;
  if (address !== location.href) { if (!(chosen?.video && performance.now() - turned < 3000)) hide(); address = location.href; last = null; column = null; asked = null; under = null; chosen = null; room = null; passed = false; popup = front = null; frames.clear(); glide = null; touched = false; since = performance.now(); wanted = null; if (went) returning(); went = false; }
  unstick(performance.now());
  into();
  if (find_place()) { if (shy) settled_in(true); wake(); return state(); }
  if (room && !alive(room)) room = null;
  // What was chosen may have been half loaded: seen again now and then.
  if (++turns % 3 === 0 && !room && !pointer && !glide && !watched() && alive(chosen) && !chosen.frame) {
    const all = stops(), now = all.find(s => !s.frame && s.all.includes(chosen.el));
    // It was the place kept for several, which have come: on to the first of them.
    const born = chosen.card && !chosen.video ? all.filter(s => s.card && s.card !== chosen.card && inside(s.card, chosen.card) && !s.all.includes(chosen.el)) : [];
    if (born.length > 1 && now && now.card !== chosen.card) choose(born[0], true);
    else if (now && now.all.length >= chosen.all.length) { const el = chosen.el; Object.assign(chosen, {all: now.all, over: now.over, card: now.card, video: now.video}); if (now.el !== el && now.card) chosen.el = now.el; chosen.r = rectOf(chosen) || chosen.r; }
    // Something came over it (a carousel that turned): on to what is there now.
    if (!now && !chosen.within && cy(chosen.r) > 0 && cy(chosen.r) < innerHeight && !parts(chosen).some(e => reach(e, clip(e)))) {
      const over = stops().filter(s => !s.frame && shared(s.r, chosen.r) > Math.min(area(s.r), area(chosen.r)) * .5).sort((a, b) => shared(b.r, chosen.r) - shared(a.r, chosen.r))[0];
      if (over) choose(over, true);
    }
  }
  const open = dialog();
  if (!open) asked = null;
  if (room?.video && !contents(room).length) { wake(); return state(); }
  // One that comes out of what was just pressed, and does not take over the page, is a menu.
  if (open && !popup && under && !pointer && alive(chosen) && !chosen.frame && !inside(chosen.el, open) && !room?.video && performance.now() - opened_at < 1600
    && !open.matches('dialog[open],[aria-modal="true"]') && area(box(open)) < innerWidth * innerHeight * .42) { popup = {el: open, by: chosen, from: room, hits: 0}; front = open; room = null; }
  if (!pointer && (room || !watched()) && (!alive(chosen) || (open && !inside(chosen.el, open)))) {
    if (lost++ > 1 || !chosen || open) choose(again(chosen) || first(), true); else { const same = again(chosen); if (same) choose(same, true); }
  } else {
    lost = 0;
    // Until something is pressed, what stands out may still be loading.
    if (shy && !touched && !pointer && !watched()) { const better = first(true); if (better && !better.all.some(e => chosen?.all.includes(e))) choose(better, true); }
  }
  if (shy) settled_in(false);
  wake();
  return state();
}
function state() {
  const v = shownVideo(), f = v ? null : far(), full = !!watched() && !room, jump = !room && !pointer && (full || chosen?.video) ? skip() : null;
  return {watching: full, elsewhere: !!f, pointer: !!pointer, video: !!v || !!f, live: v ? !Number.isFinite(v.duration) : !!f?.live, paused: v ? v.paused : f ? f.paused : null,
    trace: chosen ? `${chosen.frame ? 'MARCO ' + chosen.name : called(chosen.el)} [${[chosen.r.l, chosen.r.t, chosen.r.w, chosen.r.h].map(Math.round)}]${chosen.card ? ' caja' + chosen.all.length : ''}${glide ? ' g' : ''}` : '-',
    chosen: chosen && !shy ? (chosen.video ? 'video' : (chosen.frame ? chosen.text : writes(chosen.el)) ? 'text' : 'thing') : null, more: !pointer && !full && !shy && more(chosen), menu: !!popup, within: !!room, player: !!room?.video, skip: jump ? called(jump).slice(0, 18) : null, search: !full && !room && !!finder(),
    bar: !!low_bar(), barred: !!room?.bar, shy, hand, keep: room?.video && alive(room) ? {x: cx((chosen || room).r), y: cy((chosen || room).r)} : null};
}
D.addEventListener('fullscreenchange', () => { if (on) { attach(true); wake(); } });
addEventListener('scroll', wake, {capture: true, passive: true});
// At each press of the gamepad Steam tells the page the mouse left it, though it did not move: players then hid their
// buttons and showed them again at once (YouTube's bar flickered at each move, Zaska 2026-12-30). With the gamepad in use, the page is not told.
for (const type of ['mouseleave', 'mouseout', 'pointerleave', 'pointerout']) addEventListener(type, e => { if (on && !e.relatedTarget) e.stopImmediatePropagation(); }, {capture: true});
addEventListener('resize', () => { if (on && alive(chosen) && !chosen.frame && writes(chosen.el)) choose(chosen); wake(); });
globalThis.pad = {
  grow, grow_video, sealed, open, move, press, search, bar, settle, closed, place, recall, enter, back, stick, seek, toggle, look, say, tell, stops, wants, own, guests, rects,
  hands, mine() { ours = performance.now() + 1500; return true; },
  begin(by_hand = false, said = {}) { on = true; words = said; hand = by_hand || touching(); if (performance.now() < 6000) hide(); touched = false; since = performance.now(); address = location.href; attach(true); if (!alive(chosen)) choose(first(), true); wake(); return state(); },
  end() { on = false; pointer = null; cancelAnimationFrame(raf); raf = 0; host?.remove(); return true; },
};
})()"""

_NUMBERS = (int, float)


class Gamepad:
    """``page`` is the PipPage whose connection is used."""

    def __init__(self, page):
        self.page = page
        self.world = None   # (connection, context id)
        self.lock = asyncio.Lock()
        self.debugger = DEBUGGER
        self.frames = {}    # frame id -> (connection, context id), of the websites within the page
        self.guests = {}    # frame id -> connection of its own, for those Steam runs apart
        self.targets = (0.0, [])
        self.places = {}    # address -> what was chosen there
        self.went_back = False
        self.leaving = 0.0
        self.nudge = False
        self.words = {}     # what may be said on the page, in the interface's language
        self.hand = False   # used with a finger or the mouse, not the gamepad

    async def _run(self, code, gesture=False):
        """Runs in our own world of the page; put again after the page changes."""
        connection = self.page.connection
        for attempt in (1, 2):
            fresh = self.world is None or self.world[0] is not connection
            if fresh:
                frame = (await connection.call("Page.getFrameTree"))["frameTree"]["frame"]["id"]
                world = await connection.call("Page.createIsolatedWorld", {"frameId": frame, "worldName": WORLD})
                self.world = (connection, world["executionContextId"])
            start = ""
            if fresh:
                start = PAGE + f";pad.begin({json.dumps(self.hand)},{json.dumps(self.words)});"
                if self.went_back:
                    start += "".join(f"pad.recall({json.dumps(url)},{json.dumps(place)});" for url, place in self.places.items())
            expression = start + code
            try:
                result = await connection.call("Runtime.evaluate", {
                    "expression": expression, "contextId": self.world[1], "returnByValue": True, "userGesture": gesture}, timeout=3)
            except CdpError:
                self.world = None
                if attempt == 2:
                    raise
                continue
            if result.get("exceptionDetails"):
                detail = result["exceptionDetails"].get("exception", {}).get("description", "")
                # A page still loading may have thrown ours away: put again.
                if fresh or "pad is not defined" in detail:
                    self.world = None
                    if attempt == 1:
                        continue
                raise CdpError("gamepad script: " + detail[:300])
            value = result.get("result", {}).get("value")
            if isinstance(value, dict) and "hand" in value:
                self.hand = bool(value["hand"])
            return value

    async def _sealed(self):
        """Opens to our world the pieces of the page closed to scripts."""
        call = self.page.connection.call
        await self._run("1")
        found = await call("Runtime.evaluate", {"expression": "pad.sealed()", "contextId": self.world[1]})
        ident = found.get("result", {}).get("objectId")
        if not ident:
            return
        items = (await call("Runtime.getProperties", {"objectId": ident, "ownProperties": True}))["result"]
        for item in items:
            host = item.get("value", {}).get("objectId") if item["name"].isdigit() else None
            if not host:
                continue
            for root in (await call("DOM.describeNode", {"objectId": host}))["node"].get("shadowRoots", []):
                if root.get("shadowRootType") == "closed":
                    inner = await call("DOM.resolveNode", {"backendNodeId": root["backendNodeId"], "executionContextId": self.world[1]})
                    await call("Runtime.callFunctionOn", {
                        "objectId": host, "functionDeclaration": "function (root) { return pad.open(this, root); }",
                        "arguments": [{"objectId": inner["object"]["objectId"]}], "returnByValue": True})
        await call("Runtime.releaseObject", {"objectId": ident})

    async def _frames(self):
        """Tells the page what there is to press in the websites it has within."""
        if not await self._run("pad.wants()"):
            return
        main = self.page.connection
        tree = (await main.call("Page.getFrameTree"))["frameTree"]
        here = {child["frame"]["id"]: main for child in tree.get("childFrames", [])}
        if time.monotonic() - self.targets[0] > 1.5:
            pages = await list_pages(main.session, self.debugger)
            self.targets = (time.monotonic(), [p for p in pages if p.get("type") == "iframe" and p.get("webSocketDebuggerUrl")])
        apart = {page["id"]: page for page in self.targets[1]}
        for frame in [*here, *(f for f in apart if f not in here)][:24]:
            try:
                await self._frame(frame, here.get(frame), apart.get(frame))
            except (CdpError, asyncio.TimeoutError, KeyError, OSError):
                self.frames.pop(frame, None)

    async def _frame(self, frame, connection, target):
        main = self.page.connection
        owner = await main.call("DOM.getFrameOwner", {"frameId": frame})
        node = await main.call("DOM.resolveNode", {"backendNodeId": owner["backendNodeId"], "executionContextId": self.world[1]})
        seen = await main.call("Runtime.callFunctionOn", {
            "objectId": node["object"]["objectId"], "functionDeclaration": "function (id) { return pad.own(this, id); }",
            "arguments": [{"value": frame}], "returnByValue": True})
        if not seen.get("result", {}).get("value"):
            return
        if connection is None:
            connection = self.guests.get(frame)
            if connection is None or not connection.open:
                connection = self.guests[frame] = await CdpConnection(main.session, target).connect()
        found = await self._ask(frame, connection, "pad.rects()")
        await self._run(f"pad.guests({json.dumps(frame)},{json.dumps(found)})")

    async def _ask(self, frame, connection, code, gesture=False):
        for attempt in (1, 2):
            known = self.frames.get(frame)
            fresh = known is None or known[0] is not connection
            if fresh:
                world = await connection.call("Page.createIsolatedWorld", {"frameId": frame, "worldName": WORLD})
                known = self.frames[frame] = (connection, world["executionContextId"])
            try:
                result = await connection.call("Runtime.evaluate", {
                    "expression": (PAGE + ";" if fresh else "") + code, "contextId": known[1], "returnByValue": True,
                    "userGesture": gesture, "awaitPromise": gesture}, timeout=2)
            except CdpError:
                self.frames.pop(frame, None)
                if attempt == 2:
                    raise
                continue
            if result.get("exceptionDetails"):
                self.frames.pop(frame, None)
                raise CdpError("gamepad script in a frame")
            return result.get("result", {}).get("value")

    async def _forget(self):
        self.world = None
        self.frames.clear()
        guests, self.guests = self.guests, {}
        for connection in guests.values():
            await connection.close()

    async def _look(self):
        for extra in (self._sealed, self._frames):
            try:
                await extra()
            except (CdpError, asyncio.TimeoutError, KeyError, OSError) as error:
                self.page.logger.debug("gamepad: %s", error)
        state = await self._run("pad.look()")
        keep = state.pop("keep", None)
        if keep:  # players hide their buttons when the mouse is still
            self.nudge = not self.nudge
            await self._hover(keep["x"] + 5 * self.nudge, keep["y"])
        return state

    async def _hover(self, x, y):
        await self.page.connection.call("Input.dispatchMouseEvent", {"type": "mouseMoved", "x": x, "y": y})

    async def _click(self, x, y):
        await self._run("pad.mine()")
        call = self.page.connection.call
        at = {"x": x, "y": y}
        await call("Input.dispatchMouseEvent", {"type": "mouseMoved", **at})
        await call("Input.dispatchMouseEvent", {"type": "mousePressed", "button": "left", "buttons": 1, "clickCount": 1, **at})
        await call("Input.dispatchMouseEvent", {"type": "mouseReleased", "button": "left", "clickCount": 1, **at})

    async def do(self, token, action, *args):
        if not self.page._current(token):
            return {"ok": False}
        try:
            async with self.lock:
                return {"ok": True, **(await self._do(action, *args) or {})}
        except (CdpError, asyncio.TimeoutError, KeyError, ValueError) as error:
            self.page.logger.warning("gamepad %s: %s", action, error)
            return {"ok": False}

    async def _do(self, action, *args):
        answer = await self._act(action, *args)
        there = answer.pop("far", None) if answer else None
        if there:
            await self._far(*there)
        return answer

    async def _far(self, frame, code):
        """To the player of a website within the page."""
        known = self.frames.get(frame)
        if known:
            await self._ask(frame, known[0], "pad." + code, gesture=True)

    async def _act(self, action, *args):
        if action == "key" and args:
            # A TV version gets keys, as from its remote or a console: the code for each action is its tvKeys.
            await tv_remote.press(self.page.connection, getattr(self.page, "tv_keys", None), args[0])
            return {}
        if action in ("begin", "look"):
            if action == "begin":
                self.hand = bool(args and args[0])
                said = args[1] if len(args) > 1 and isinstance(args[1], dict) else {}
                self.words = {str(key)[:30]: str(text)[:80] for key, text in list(said.items())[:10]}
                await self._run(f"pad.begin({json.dumps(self.hand)},{json.dumps(self.words)})")
            return await self._look()
        if action == "end":
            try:
                await self._run("pad.end()")
            finally:
                await self._forget()
            return {}
        if action == "move" and args[0] in ("up", "down", "left", "right"):
            state = await self._run(f"pad.move('{args[0]}')")
            if state.get("keep"):
                await self._hover(**state.pop("keep"))
            key = state.pop("key", None)
            if key in ("ArrowDown", "ArrowUp"):
                code = {"key": key, "code": key, "windowsVirtualKeyCode": 40 if key == "ArrowDown" else 38}
                for kind in ("keyDown", "keyUp"):
                    await self.page.connection.call("Input.dispatchKeyEvent", {"type": kind, **code})
            roll = state.pop("roll", None)
            if roll and roll[0] in self.frames:
                connection = self.frames[roll[0]][0]
                await self._ask(roll[0], connection, f"scrollBy({{top: innerHeight * {.6 * roll[1]}, behavior: 'instant'}})")
                state = await self._look()
            return state
        if action == "seek" and isinstance(args[0], _NUMBERS):
            return await self._run(f"pad.seek({float(args[0])!r})")
        if action in ("bar", "hands"):
            return await self._run(f"pad.{action}()")
        if action == "toggle":
            return await self._run("pad.toggle()", gesture=True)
        if action == "say":
            await self._run(f"pad.say({json.dumps(str(args[0])[:60])})")
            return {}
        if action == "stick" and all(isinstance(value, _NUMBERS) for value in args):
            x, y = (max(-1.0, min(1.0, float(value))) for value in args)
            at = await self._run(f"pad.stick({x!r},{y!r})")
            if at:
                await self.page.connection.call("Input.dispatchMouseEvent", {"type": "mouseMoved", **at})
            return {}
        if action in ("press", "enter", "search"):
            place = await self._run("pad.place()")
            if place:
                self.places.pop(place[0], None)
                self.places[place[0]] = place[1]
                while len(self.places) > 30:
                    self.places.pop(next(iter(self.places)))
            self.went_back = False
            answer = await self._run(f"pad.{action}()", gesture=True)
            if answer.get("hover"):
                at = answer["hover"]
                for turn in range(7):  # they take a moment to come out, and want to see the mouse move
                    await self._hover(at["x"] + turn * 6, at["y"] + turn * 3)
                    await asyncio.sleep(.12)
                    state = await self._run(f"pad.settle({json.dumps(turn == 6)})")
                    if state.get("settled"):
                        break
                state.pop("keep", None)
                return state
            if answer.get("fullscreen"):
                await self._grow()
                return await self._run("pad.look()")
            if answer.get("click"):
                await self._click(**answer["click"])
            return {"writes": bool(answer.get("writes"))} if "watching" not in answer else answer
        if action == "fullscreen":
            now = await self._run("pad.look()")
            if now.get("watching"):
                await self._run("pad.back()")
            elif now.get("video"):  # a sample on a card is none
                await self._grow()
            return await self._run("pad.look()")
        if action == "back":
            return {"exit": await self._back()}
        raise ValueError("unknown action")

    async def _grow(self):
        # At once: waiting for the player to be ready takes seconds during an advert.
        try:
            if await self.page.connection.evaluate(player._FULLSCREEN, timeout=5, await_promise=True, user_gesture=True) is True:
                return
        except (CdpError, asyncio.TimeoutError):
            pass
        done = await self.page.connection.call("Runtime.evaluate", {
            "expression": "pad.grow()", "contextId": self.world[1], "awaitPromise": True, "returnByValue": True, "userGesture": True})
        there = done.get("result", {}).get("value")
        if isinstance(there, list):
            await self._far(*there)
        elif there == "video":
            await self.page.connection.call("Runtime.evaluate", {
                "expression": "pad.grow_video()", "contextId": self.world[1], "awaitPromise": True, "returnByValue": True, "userGesture": True})

    async def _back(self):
        """One step back; True when there was none left and the control should end."""
        what = await self._run("pad.back()", gesture=True)
        call = self.page.connection.call
        if what == "done":
            return False
        if what in ("escape", "menu"):
            key = {"key": "Escape", "code": "Escape", "windowsVirtualKeyCode": 27}
            await call("Input.dispatchKeyEvent", {"type": "rawKeyDown", **key})
            await call("Input.dispatchKeyEvent", {"type": "keyUp", **key})
            if what == "menu":
                await asyncio.sleep(.3)
                point = await self._run("pad.closed()")
                if point:
                    await self._click(**point)
            return False
        history = await call("Page.getNavigationHistory")
        index = history["currentIndex"]
        if index < 1 or not history["entries"][index - 1]["url"].startswith("http"):
            # Easily pressed once too many: it asks first.
            if time.monotonic() - self.leaving < 2.5:
                return True
            self.leaving = time.monotonic()
            await self._run("pad.tell('backAgain')")
            return False
        await self._run("setTimeout(() => history.back())")
        self.went_back = True
        return False
