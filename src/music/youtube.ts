// YouTube Music: catalogue from the plugin's backend (backend/ytmusic.py) and
// the sound in one Audio element of Steam's own page, which keeps playing while
// the menu is closed.
import { call } from "@decky/api";
import { currentTicket, player, registerEngine, report, skip, type Collection, type Engine, type Track } from "./playback.ts";

type Answer<T> = T & { error?: string };
export const ytmusic = <T>(action: string, ...args: unknown[]) =>
  call<unknown[], Answer<T>>("ytmusic", action, ...args).then((answer) => {
    if (!answer || answer.error) throw new Error(answer?.error ?? "failed");
    return answer;
  });

export const youtubeCatalog = {
  status: () => ytmusic<{ signed_in: boolean; name?: string; avatar?: string }>("status"),
  search: (query: string) => ytmusic<{ tracks: Track[]; more: string | null; albums: Collection[]; playlists: Collection[] }>("search", query),
  more: (token: string) => ytmusic<{ tracks: Track[]; more: string | null }>("more", token),
  library: () => ytmusic<{ collections: Collection[] }>("library"),
  featured: () => ytmusic<{ collections: Collection[] }>("featured"),
  collection: (id: string) => ytmusic<{ tracks: Track[] }>("collection", id),
};

let audio: HTMLAudioElement | null = null;
let ticket = 0;
let retried = false;

function element(): HTMLAudioElement {
  if (audio) return audio;
  const sound = new Audio();
  sound.preload = "auto";
  sound.volume = player.get().volume / 100;
  // While a song is being loaded, the old one's events say nothing about it.
  const tell = (patch: Parameters<typeof report>[2]) => {
    if (player.get().loading && !("loading" in patch) && !("error" in patch)) return;
    report("youtube", ticket, patch);
  };
  sound.addEventListener("playing", () => tell({ playing: true, loading: false, buffering: false, position: sound.currentTime }));
  sound.addEventListener("pause", () => { if (!sound.ended) tell({ playing: false, buffering: false, position: sound.currentTime }); });
  sound.addEventListener("waiting", () => tell({ buffering: true, position: sound.currentTime }));
  sound.addEventListener("seeked", () => tell({ position: sound.currentTime }));
  sound.addEventListener("durationchange", () => { if (Number.isFinite(sound.duration) && sound.duration > 0) tell({ duration: Math.round(sound.duration) }); });
  sound.addEventListener("ended", () => { if (ticket === currentTicket()) skip(1, true); });
  sound.addEventListener("error", () => {
    // Google's address may have expired: ask once for a fresh one.
    const { track, loading } = player.get();
    if (ticket !== currentTicket() || !track || loading || !sound.getAttribute("src")) return;
    if (retried) { tell({ playing: false, error: "music.playFailed" }); return; }
    retried = true;
    void engine.play(track, true).catch(() => tell({ playing: false, error: "music.playFailed" }));
  });
  audio = sound;
  return sound;
}

const engine: Engine = {
  async play(track, fresh = false) {
    const sound = element();
    ticket = currentTicket();
    const mine = ticket;
    if (!fresh) retried = false;
    sound.pause();
    const { url } = await ytmusic<{ url: string }>("stream", track.id, fresh);
    if (mine !== currentTicket()) return;
    sound.src = url;
    sound.volume = player.get().volume / 100;
    try {
      await sound.play();
    } catch (error) {
      if (mine !== currentTicket()) return;
      if (!fresh) { retried = true; return engine.play(track, true); }
      throw error;
    }
  },
  async resume() { ticket = currentTicket(); await element().play(); },
  pause() { audio?.pause(); },
  seek(seconds) { if (audio) audio.currentTime = seconds; },
  volume(value) { if (audio) audio.volume = value / 100; },
  stop() {
    if (!audio) return;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
  },
  prepare(track) { void ytmusic("stream", track.id).catch(() => {}); },
};

registerEngine("youtube", engine);
