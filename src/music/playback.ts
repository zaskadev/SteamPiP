// The one music player shared by every service. It keeps what is playing, the
// queue and the controls; each service only provides an engine that makes the
// sound. Nothing here asks the player for its state on a timer: the engines
// report changes (play, pause, seek, end) and the screen projects the clock.

export type MusicServiceId = "spotify" | "youtube" | "apple";
export interface Track {
  id: string; name: string; artist: string; cover: string; duration: number;
  /** The service still lists it, in grey, but nobody can play it. */
  gone?: boolean;
}
export interface Collection { id: string; name: string; description: string; cover: string; kind: "album" | "playlist" | "liked" }

export interface Playback {
  service: MusicServiceId | null;
  track: Track | null;
  queue: Track[];
  playing: boolean;
  loading: boolean;
  buffering: boolean;
  /** Seconds played at ``at`` (Date.now()); the screen adds the time since while playing. */
  position: number;
  at: number;
  duration: number;
  volume: number;
  shuffle: boolean;
  repeat: boolean;
  /** An advert of the service is playing before the song: position and duration are the advert's. */
  advert: boolean;
  error: string;
  closing: boolean;
}

/** What a service must do to make the sound. Each method reports back through ``report``. */
export interface Engine {
  play(track: Track, fresh?: boolean): Promise<void>;
  resume(): Promise<void>;
  pause(): void;
  seek(seconds: number): void;
  volume(value: number): void;
  stop(): void;
  /** Optional: get the next song ready so that it starts at once. */
  prepare?(track: Track): void;
}

const VOLUME_KEY = "pip_music_volume";
const savedVolume = () => {
  const value = Number(globalThis.localStorage?.getItem(VOLUME_KEY));
  return Number.isFinite(value) && value >= 0 && value <= 100 && globalThis.localStorage?.getItem(VOLUME_KEY) !== null ? value : 50;
};

let state: Playback = {
  service: null, track: null, queue: [], playing: false, loading: false, buffering: false,
  position: 0, at: 0, duration: 0, volume: savedVolume(), shuffle: false, repeat: false, advert: false, error: "", closing: false,
};
const listeners = new Set<() => void>();
const engines = new Map<MusicServiceId, Engine>();
let request = 0;

export const player = {
  get: () => state,
  subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
};

function set(patch: Partial<Playback>) {
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}

export function registerEngine(service: MusicServiceId, engine: Engine) { engines.set(service, engine); }

/** Where the song is now, projecting the clock while it plays. */
export function positionNow(value: Playback = state, now = Date.now()): number {
  const moved = value.playing && !value.loading && !value.buffering && value.at ? (now - value.at) / 1000 : 0;
  const position = Math.max(0, value.position + moved);
  return value.duration > 0 ? Math.min(value.duration, position) : position;
}

/** Engines call this when the sound changes. Reports for an old request are ignored. */
export function report(service: MusicServiceId, ticket: number, patch: Partial<Playback>) {
  if (ticket !== request || state.service !== service || !state.track) return;
  const next = { ...patch };
  if ("position" in next) next.at = Date.now();
  set(next);
}
export const currentTicket = () => request;

/** The song that comes after (or before) the current one, as the old player chose it. */
export function neighbour(direction: 1 | -1, ended = false, random = Math.random): Track | "restart" | null {
  const { queue, track, repeat, shuffle } = state;
  if (!ended && direction < 0 && positionNow() > 3) return "restart";
  const index = queue.findIndex((song) => song.id === track?.id);
  if (index < 0) return null;
  if (ended && repeat) return queue[index];
  if (shuffle && queue.length > 1) {
    const offset = Math.min(queue.length - 2, Math.floor(random() * (queue.length - 1)));
    return queue[offset >= index ? offset + 1 : offset];
  }
  return queue[(index + direction + queue.length) % queue.length];
}

export async function playTrack(service: MusicServiceId, track: Track, queue: Track[] = [], fresh = false) {
  const engine = engines.get(service);
  if (!engine || track.gone) return;
  const ticket = ++request;
  for (const [id, other] of engines) if (id !== service) other.stop();
  // As in the service itself, the songs that are gone stay in the list but never enter the queue.
  const list = queue.length ? queue.filter((song) => !song.gone) : state.service === service && state.queue.some((song) => song.id === track.id) ? state.queue : [track];
  set({ service, track, queue: list, playing: false, loading: true, buffering: false, position: 0, at: 0,
    duration: track.duration, advert: false, error: "", closing: false });
  try {
    await engine.play(track, fresh);
    if (ticket !== request) return;
    const following = neighbour(1);
    if (following && following !== "restart" && following.id !== track.id) engine.prepare?.(following);
  } catch (error) {
    if (ticket === request) set({ loading: false, playing: false, error: error instanceof Error ? error.message : "music.playFailed" });
  }
}

export async function togglePlay() {
  const engine = state.service ? engines.get(state.service) : null;
  if (!engine || !state.track || state.loading) return;
  if (state.playing) { engine.pause(); return; }
  for (const [id, other] of engines) if (id !== state.service) other.stop();
  try { await engine.resume(); } catch (error) { set({ playing: false, error: error instanceof Error ? error.message : "music.playFailed" }); }
}

/** ``tries``: songs that are gone are passed over, at most once round the queue. */
export function skip(direction: 1 | -1, ended = false, tries = state.queue.length) {
  const service = state.service;
  const target = neighbour(direction, ended);
  if (!service) return;
  if (target === "restart") { seek(0); return; }
  if (target) {
    void playTrack(service, target, state.queue).then(() => {
      if (state.error === "unavailable" && state.track === target && tries > 1) skip(direction, false, tries - 1);
    });
  }
  else if (ended) set({ playing: false, position: state.duration, at: Date.now() });
}

export function seek(seconds: number) {
  const engine = state.service ? engines.get(state.service) : null;
  if (!engine || !state.track || state.advert) return;
  const target = Math.max(0, state.duration > 0 ? Math.min(state.duration, seconds) : seconds);
  engine.seek(target);
  set({ position: target, at: Date.now() });
}

export function setVolume(value: number) {
  const volume = Math.max(0, Math.min(100, Math.round(value)));
  for (const engine of engines.values()) engine.volume(volume);
  try { globalThis.localStorage?.setItem(VOLUME_KEY, String(volume)); } catch { /* private storage */ }
  set({ volume });
}

export const toggleShuffle = () => set({ shuffle: !state.shuffle });
export const toggleRepeat = () => set({ repeat: !state.repeat });

/** Stops the music and, after the card's closing animation, forgets the song. */
export async function closePlayer(animation: number) {
  if (!state.track || state.closing) return;
  const ticket = ++request;
  if (state.service) engines.get(state.service)?.stop();
  set({ closing: true, playing: false, loading: false });
  await new Promise((resolve) => setTimeout(resolve, animation));
  if (ticket !== request) return;
  set({ service: null, track: null, queue: [], position: 0, at: 0, duration: 0, advert: false, error: "", closing: false });
}

/** For the plugin's unload. */
export function stopAll() {
  ++request;
  for (const engine of engines.values()) engine.stop();
}
