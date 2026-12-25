# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""The script that runs inside music.apple.com, in the hidden Chrome. It uses the
page's own MusicKit for the sound and Apple's API for the catalogue, and tells
the plugin what the player does through a binding: nobody asks on a timer."""

BINDING = "__steamPipApple"
TOKEN_COOKIE = "media-user-token"

PAGE_SCRIPT = r"""
(() => {
  if (window.__pip || location.hostname !== 'music.apple.com') return;
  const API = 'https://amp-api.music.apple.com';
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const kit = () => { try { return window.MusicKit?.getInstance() || null; } catch { return null; } };
  const tell = (note) => { try { window.__steamPipApple(JSON.stringify(note)); } catch { /* the plugin left */ } };

  async function ready(user = true) {
    for (let i = 0; i < 200; i++) {
      const mk = kit();
      if (mk?.developerToken) {
        // The session is read from its cookie a moment after the player exists.
        for (let j = 0; user && !mk.musicUserToken && j < 50; j++) await wait(100);
        if (user && !mk.musicUserToken) throw new Error('signed_out');
        return mk;
      }
      await wait(100);
    }
    throw new Error('not_ready');
  }

  async function api(path, user = true) {
    const mk = await ready(user);
    const headers = { Authorization: 'Bearer ' + mk.developerToken };
    if (user) headers['Music-User-Token'] = mk.musicUserToken;
    for (let attempt = 0; ; attempt++) {
      let response = null;
      try { response = await fetch(API + path, { headers }); } catch { /* retried below */ }
      if (response?.ok) return response.json();
      const passing = !response || response.status === 429 || response.status >= 500;
      if (passing && attempt < 1) { await wait(350); continue; }
      if (user && response?.status === 401) throw new Error('signed_out');
      throw new Error(response ? 'http_' + response.status : 'network');
    }
  }

  /** Every page of a list, up to ``most`` entries. */
  async function pages(path, user, most) {
    const items = [], seen = new Set();
    for (let next = path; next && items.length < most && !seen.has(next);) {
      seen.add(next);
      const page = await api(next, user);
      items.push(...(page.data || []));
      next = page.data?.length ? page.next : null;
      if (next && !/[?&]limit=/.test(next)) next += (next.includes('?') ? '&' : '?') + 'limit=100';
    }
    return items.slice(0, most);
  }

  // The account's name is only on the page itself, and appears late.
  async function profile() {
    const read = () => document.querySelector('.user__name, [class*="user__name"], [data-testid="user-display-name"], [data-testid="account-menu-trigger"] [class*="name"]')?.textContent?.trim();
    const name = await new Promise((resolve) => {
      const finish = (value) => { observer.disconnect(); clearTimeout(limit); resolve(value); };
      const look = () => { const value = read(); if (value) finish(value); };
      const observer = new MutationObserver(look);
      const limit = setTimeout(() => finish(''), 5000);
      observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
      look();
    });
    return { name, avatar: document.querySelector('[data-testid="account-menu-trigger"] img')?.src || '' };
  }

  async function account() {
    const mk = await ready();
    const shop = (await api('/v1/me/storefront')).data?.[0];
    let subscribed = true;
    try { subscribed = typeof mk.hasMusicSubscription !== 'function' || (await mk.hasMusicSubscription()) !== false; } catch { /* unknown */ }
    return { store: shop?.id || 'us', languages: shop?.attributes?.supportedLanguageTags || [], subscribed };
  }

  // Player ---------------------------------------------------------------------
  let turn = 0;
  let queue = Promise.resolve();
  let song = null;
  let watched = null;

  const stateName = (mk) => {
    const S = window.MusicKit.PlaybackStates, state = mk.playbackState;
    if (state === S.playing) return 'playing';
    if (state === S.paused) return 'paused';
    if (state === S.ended || state === S.completed) return 'ended';
    if (state === S.stopped || state === S.none) return 'stopped';
    return 'loading';
  };
  const note = (kind) => {
    const mk = kit();
    tell({ kind, uri: song.id, position: Number(mk.currentPlaybackTime) || 0, duration: Number(mk.currentPlaybackDuration) || 0 });
  };
  const changed = () => {
    const mk = kit();
    if (!song?.started || !mk) return;
    const kind = stateName(mk);
    if (kind === song.kind) return;
    song.kind = kind;
    note(kind);
    if (kind === 'ended') song = null;
  };
  function watch(mk) {
    if (watched === mk) return;
    watched?.removeEventListener('playbackStateDidChange', changed);
    watched = mk;
    mk.addEventListener('playbackStateDidChange', changed);
  }

  // Apple's player starts again by itself when a jump ends, undoing a pause that
  // came in between: pausing waits for the jump, unless something newer is asked.
  let order = 0;
  let landed = Promise.resolve();
  function jump(mk, seconds) {
    const jumping = (async () => {
      await mk.seekToTime(seconds);
      await new Promise((resolve) => {
        const finish = () => { clearTimeout(limit); mk.removeEventListener('playbackStateDidChange', look); resolve(); };
        const look = () => { if (['playing', 'paused', 'ended'].includes(stateName(mk))) finish(); };
        const limit = setTimeout(finish, 300);
        mk.addEventListener('playbackStateDidChange', look);
      });
      await wait(50);
    })();
    landed = jumping.catch(() => {});
  }
  async function pause() {
    const mine = ++order, mk = kit();
    if (!mk) return;
    await landed;
    if (mine === order) await mk.pause();
  }

  async function play(id, volume, position) {
    const mine = ++turn;
    order++;
    const replaced = () => mine !== turn;
    song = null;
    const mk = await ready();
    watch(mk);
    const item = id.startsWith('i.') ? { items: [{ id, kind: 'song', isLibrary: true }] } : { song: id };
    // One change of song at a time: an older one may finish late.
    const before = queue;
    const change = (async () => {
      await before.catch(() => {});
      if (replaced()) return;
      mk.volume = volume / 100;
      if (mk.isPlaying) await mk.pause();
      await mk.setQueue({ ...item, startPlaying: false });
    })();
    queue = change;
    await change;
    if (replaced()) return { replaced: true };
    const mineSong = song = { id, started: false, kind: '' };
    let refused = false;
    Promise.resolve(mk.play()).catch(() => { refused = true; });
    // "Playing" comes before the sound: wait until the time really moves.
    let first = null;
    for (let i = 0; ; i++) {
      if (replaced()) return { replaced: true };
      if (refused || i > 500) break;
      const now = Number(mk.currentPlaybackTime) || 0;
      if (mk.isPlaying && first === null) first = now;
      if (mk.isPlaying && now > first) break;
      await wait(40);
    }
    const whole = (mk.nowPlayingItem?.attributes?.durationInMillis || 0) / 1000;
    const real = Number(mk.currentPlaybackDuration) || 0;
    const sample = mk.previewOnly === true || (whole > 40 && real > 0 && real < whole * 0.8);
    if (refused || !mk.isPlaying || sample) {
      song = null;
      try { await mk.pause(); } catch { /* nothing sounding */ }
      throw new Error(sample ? 'subscription' : 'failed');
    }
    if (position > 1) { jump(mk, position); await landed; }
    if (replaced()) return { replaced: true };
    mineSong.started = true;
    changed();
    return { ok: true };
  }

  const actions = {
    api, pages, profile, account, play,
    async resume(id, volume, position) {
      const mk = kit();
      if (!mk || song?.id !== id || !song.started || !mk.nowPlayingItem) return play(id, volume, position);
      const mine = ++order;
      mk.volume = volume / 100;
      await landed;
      if (mine === order) await mk.play();
      return { ok: true };
    },
    pause,
    async stop() { turn++; song = null; await pause(); },
    async seek(seconds) {
      const mk = kit();
      if (!mk || !song?.started) return;
      jump(mk, seconds);
      await landed;
      if (song) note('seek');
    },
    volume(value) { const mk = kit(); if (mk) mk.volume = value / 100; },
  };
  window.__pip = async (name, ...args) => {
    try { return { value: (await actions[name](...args)) ?? null }; }
    catch (error) { return { error: String(error?.message || error) }; }
  };
})()
"""

# In Steam's browser while signing in: hides what does not work there and says
# when Apple leaves the session's cookie.
SIGN_IN_SCRIPT = r"""
(() => {
  // Steam's browser cannot reach a phone to sign in with a passkey or its QR code.
  // Without this, Apple does not offer "Sign in with iPhone" (the form is in a frame).
  if (/(^|\.)apple\.com$/.test(location.hostname)) delete window.PublicKeyCredential;
  if (window.top !== window || location.hostname !== 'music.apple.com' || !window.cookieStore) return;
  cookieStore.addEventListener('change', (event) => {
    if (event.changed.some((cookie) => cookie.name === 'media-user-token')) window.__steamPipSignIn?.('signed_in');
  });
})()
"""
