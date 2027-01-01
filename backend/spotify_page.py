# Steam PiP. SPDX-License-Identifier: GPL-3.0-only
"""What runs inside the hidden Chrome for Spotify: its own embeddable player
(https://developer.spotify.com/documentation/embeds/references/iframe-api),
driven by ``window.__pip(action, ...)``, which tells the plugin what it does."""

BINDING = "__steamPipSpotify"
# A page of Spotify's with nothing in it: the player goes inside.
PAGE = "https://open.spotify.com/robots.txt"

PAGE_SCRIPT = r"""
(() => {
  if (location.hostname !== 'open.spotify.com' || window.__pipVolume) return;
  // In every frame: the player has no volume of its own, so it is set where the sound is.
  let level = 0;
  const sounds = new Set();
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () { sounds.add(this); this.volume = level; return play.call(this); };
  window.__pipVolume = (value) => { level = value; for (const sound of sounds) sound.volume = value; return sounds.size; };
  if (window.top !== window) {
    level = window.top.__pipLevel ?? 0;
    // Spotify orders this player to stop when the account plays elsewhere, and says which device is
    // the active one. Only its kind and the moment are kept, to explain a pause in the log.
    window.WebSocket = new Proxy(window.WebSocket, { construct(Socket, args) {
      const socket = new Socket(...args);
      socket.addEventListener('message', ({ data }) => {
        try {
          const { uri, payloads: [{ cluster }] } = JSON.parse(data);
          const news = window.top.__pipNews ??= { order: 0, device: '' };
          if (uri.startsWith('hm://track-playback/')) news.order = Date.now();
          if (cluster?.active_device_id) news.device = cluster.devices?.[cluster.active_device_id]?.device_type || '';
        } catch { /* another kind of message */ }
      });
      return socket;
    } });
    return;
  }

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const tell = (note) => { try { window.__steamPipSpotify(JSON.stringify(note)); } catch { /* the plugin left */ } };
  const shorts = new Set();
  let controller = null, opening = null, song = null, turn = 0, before = '';

  const volume = (value) => {
    window.__pipLevel = value / 100;
    for (const frame of document.querySelectorAll('iframe')) { try { frame.contentWindow.__pipVolume?.(value / 100); } catch { /* not ready */ } }
  };
  const note = (kind, more) => tell({ kind, uri: song.id, position: song.position / 1000, duration: song.duration / 1000, ...more });
  // A pause nobody asked for here: whether Spotify ordered it, and the account's active device.
  const reason = () => ({ alone: true, ordered: Date.now() - (window.__pipNews?.order ?? 0) < 1500, device: window.__pipNews?.device ?? '' });

  // Two jumps at once and the player only makes the first: one at a time, and the last one wins.
  async function jump(own) {
    if (own.jumping) return;
    own.jumping = true;
    while (own === song && own.started && own.target !== null) {
      const to = own.target;
      own.target = null;
      controller.seek(to);
      await wait(250);
    }
    own.jumping = false;
  }

  function updated({ data }) {
    if (!song) return;
    // Just after changing song, the previous one still reports.
    if (!song.seen && data.playingURI && data.playingURI !== song.id && data.playingURI === before) return;
    // Without Premium Spotify may put an advert in between: it is not the song, so its clock does not count.
    song.advert = String(data.playingURI).startsWith('spotify:ad:');
    if (song.advert) {
      if (song.started && song.kind !== 'loading') { song.kind = 'loading'; note('loading'); }
      return;
    }
    song.seen = true;
    song.uri = data.playingURI || song.id;
    const last = song.position;
    song.position = data.position; song.duration = data.duration; song.paused = data.isPaused; song.buffering = data.isBuffering;
    if (!song.started) return;
    const over = data.duration > 0 && data.isPaused && (last >= data.duration - 1500) && (data.position === 0 || data.position >= data.duration - 1500);
    const kind = over ? 'ended' : data.isBuffering ? 'loading' : data.isPaused ? 'paused' : 'playing';
    if (kind === song.kind) return;
    song.kind = kind;
    if (song.target !== null) song.position = song.target * 1000;
    note(kind, kind === 'paused' && !song.asked ? reason() : {});
    if (kind === 'playing') song.asked = false;
    if (over) { before = song.uri; song = null; }
  }

  const drawn = async () => { while (document.readyState === 'loading' || !document.documentElement) await wait(20); };
  function open(uri) {
    opening ??= drawn().then(() => new Promise((resolve, reject) => {
      const limit = setTimeout(() => reject(new Error('not_ready')), 15000);
      window.onSpotifyIframeApiReady = (api) => {
        const place = document.createElement('div');
        document.documentElement.appendChild(place);
        api.createController(place, { uri, width: 300, height: 152 }, (made) => {
          made.addListener('ready', () => { clearTimeout(limit); controller = made; resolve(); });
          made.addListener('playback_update', updated);
        });
      };
      const script = document.createElement('script');
      script.src = 'https://open.spotify.com/embed/iframe-api/v1';
      script.onerror = () => reject(new Error('network'));
      document.documentElement.appendChild(script);
    }));
    return opening;
  }

  const actions = {
    async play(id, level, position) {
      const mine = ++turn;
      const first = !opening;
      if (song) before = song.uri;
      const own = song = { id, uri: id, position: 0, duration: 0, paused: true, buffering: false, started: false, seen: false, kind: '',
        target: position > 1 ? position : null, asked: false, jumping: false, advert: false };
      volume(level);
      try { await open(id); } catch (error) { opening = null; throw error; }
      if (mine !== turn) return { replaced: true };
      if (!first) { controller.pause(); controller.loadUri(id); await wait(150); }
      volume(level);
      controller.play();
      for (let i = 0; ; i += own.advert ? 0 : 1) {
        await wait(50);
        if (mine !== turn) return { replaced: true };
        if (own.seen && !own.paused && !own.buffering && own.position > 0) break;
        if (i % 40 === 39 && own.seen && own.paused) controller.play();
        if (i > 300) { song = null; throw new Error('failed'); }
      }
      // To whoever it does not accept, Spotify gives half a minute of the song. A few songs are that short.
      if (own.duration > 0 && own.duration <= 30500 && !shorts.has(id)) { controller.pause(); song = null; throw new Error('short'); }
      if (own.target !== null) own.position = own.target * 1000;
      own.started = true;
      void jump(own);
      own.kind = 'playing';
      note('playing');
      return { ok: true };
    },
    async resume(id, level, position) {
      if (!controller || song?.id !== id || !song.started) return actions.play(id, level, position);
      volume(level);
      controller.resume();
      return { ok: true };
    },
    pause() { if (song) song.asked = true; controller?.pause(); },
    stop() { turn++; if (song) before = song.uri; song = null; controller?.pause(); },
    seek(seconds) {
      if (!song) return;
      song.target = seconds; // while the song opens, it is kept for when it starts
      if (!song.started) return;
      song.position = seconds * 1000;
      note('seek');
      void jump(song);
    },
    volume,
    short(id) { shorts.add(id); },
  };
  window.__pip = async (name, ...args) => {
    try { return { value: (await actions[name](...args)) ?? null }; }
    catch (error) { return { error: String(error?.message || error) }; }
  };
})()
"""
