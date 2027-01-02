# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""What runs inside the hidden page of YouTube Music: its own player, driven by
``window.__pip(action, ...)``, which tells the plugin what it does."""

BINDING = "__steamPipYouTube"

PAGE_SCRIPT = r"""
(() => {
  if (location.hostname !== 'music.youtube.com' || window !== window.top || window.__pip) return;
  // Changing song must not ask "leave this page?" in a page nobody sees.
  addEventListener('beforeunload', (event) => event.stopImmediatePropagation(), true);

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const tell = (note) => { try { window.__steamPipYouTube(JSON.stringify(note)); } catch { /* the plugin left */ } };
  const box = () => document.querySelector('#movie_player');

  // The volume is the plugin's: what the page asks for (its own slider, kept with the account's browser) does not count.
  let level = 0, song = null, turn = 0, watched = null, opened = false, refused = '';
  const sounds = new Set();
  const own = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'volume');
  const quiet = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'muted');
  const asked = new WeakMap();
  // With no song asked for, not a sound.
  const apply = (sound) => { own.set.call(sound, song ? level : 0); quiet.set.call(sound, false); };
  Object.defineProperty(HTMLMediaElement.prototype, 'volume', { ...own,
    get() { return asked.get(this) ?? 1; }, set(value) { asked.set(this, value); apply(this); } });
  Object.defineProperty(HTMLMediaElement.prototype, 'muted', { ...quiet, get() { return false; }, set() { apply(this); } });
  const start = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () { sounds.add(this); apply(this); return start.call(this); };

  const video = () => box()?.querySelector('video');
  const advert = () => !!box()?.classList.contains('ad-showing');
  const loaded = () => box()?.getVideoData?.()?.video_id;

  const note = (kind, more) => tell({ kind, uri: song.id, ...more });
  /** Says what the player does now, if it is not what was said last. */
  function look(moved) {
    const sound = video();
    if (!song || !sound) return;
    if (advert()) {
      const length = Number.isFinite(sound.duration) ? sound.duration : 0;
      // An advert and the next one are told apart by how long they are.
      const state = `advert ${sound.paused} ${Math.round(length)}`;
      if (!length || (state === song.state && !moved)) return;
      song.state = state;
      note('advert', { position: sound.currentTime, duration: length, paused: sound.paused });
      return;
    }
    if (loaded() !== song.id) {
      // Once over, the page goes on with a song of its own choosing: the plugin is the one who chooses.
      if (song.started) { box().pauseVideo(); over(); }
      return;
    }
    if (!Number.isFinite(sound.duration)) return;
    if (song.target !== null && !sound.paused) {
      const to = song.target;
      song.target = null;
      box().seekTo(to, true);
      moved = true;
    }
    if (sound.ended) return; // it is about to say so
    const kind = sound.paused ? 'paused' : sound.readyState < 3 ? 'loading' : 'playing';
    if (kind !== 'playing' && !song.started) return;
    song.started = true;
    if (kind === song.state && !moved) return;
    song.state = kind;
    note(kind, { position: box().getCurrentTime(), duration: box().getDuration() });
  }
  function over() { const last = song; hush(); tell({ kind: 'ended', uri: last.id }); }
  const hush = () => { song = null; for (const sound of sounds) apply(sound); };

  const mine = (event) => song && event.target === video();
  for (const name of ['playing', 'pause', 'waiting', 'durationchange', 'canplay']) addEventListener(name, (event) => { if (mine(event)) look(); }, true);
  // Once a song is over, or cannot be played, the page goes on with others of its own choosing: not here.
  for (const name of ['playing', 'timeupdate']) addEventListener(name, (event) => {
    if (!song && opened && event.target === video() && !event.target.paused) box().pauseVideo();
  }, true);
  addEventListener('seeked', (event) => { if (mine(event)) look(true); }, true);
  addEventListener('ended', (event) => {
    if (!mine(event) || advert() || !song.started) return;
    event.stopImmediatePropagation(); // the page does not hear it, so it does not go on by itself
    over();
  }, true);

  const problem = () => {
    const status = box()?.getPlayerResponse?.()?.playabilityStatus;
    return status && status.status !== 'OK' ? `${status.status}: ${status.reason || ''}`.slice(0, 200) : '';
  };

  const actions = {
    async play(id, volume, position) {
      const turnOf = ++turn;
      song = null;
      refused = '';
      level = volume / 100;
      for (let i = 0; !box()?.loadVideoById; i++) {
        if (i > 300) throw new Error('the player did not open');
        await wait(50);
        if (turnOf !== turn) return { replaced: true };
      }
      const player = box();
      if (watched !== player) {
        watched = player;
        player.addEventListener?.('onError', (event) => { refused = [100, 101, 150].includes(event?.data ?? event) ? 'unavailable' : `error ${event?.data ?? event}`; });
        new MutationObserver(() => look()).observe(player, { attributes: true, attributeFilter: ['class'] });
      }
      song = { id, state: '', started: false, target: position > 1 ? position : null };
      actions.volume(volume);
      // The first song comes with the page's address: the page loads it by itself.
      for (let i = 0; !opened && loaded() !== id && i < 60; i++) await wait(50);
      if (turnOf !== turn) return { replaced: true };
      if (opened || loaded() !== id) player.loadVideoById(id);
      opened = true;
      player.setPlaybackQualityRange?.('tiny', 'tiny');
      for (let i = 0; ; i++) {
        look();
        if (turnOf !== turn) return { replaced: true };
        if (!song || song.state) break; // it plays, or the advert before it does
        if (refused) { hush(); throw new Error(refused); }
        if (i > 20 && i % 20 === 0) {
          const reason = loaded() === id && problem();
          if (reason) { hush(); throw new Error(reason); }
          if (video()?.paused) player.playVideo();
        }
        if (i > 400) { hush(); player.pauseVideo(); throw new Error(problem() || 'it did not start'); }
        await wait(50);
      }
      return { ok: true };
    },
    async resume(id, volume, position) {
      if (song?.id !== id || !song.state) return actions.play(id, volume, position);
      actions.volume(volume);
      box().playVideo();
      return { ok: true };
    },
    pause() { box()?.pauseVideo?.(); },
    stop() { turn++; hush(); box()?.pauseVideo?.(); },
    seek(seconds) {
      if (!song || advert()) return; // an advert cannot be skipped this way
      if (song.started) box().seekTo(seconds, true); else song.target = seconds;
    },
    volume(value) { level = value / 100; for (const sound of sounds) apply(sound); },
  };
  window.__pip = async (name, ...args) => {
    try { return { value: (await actions[name](...args)) ?? null }; }
    catch (error) { return { error: String(error?.message || error) }; }
  };
})()
"""
