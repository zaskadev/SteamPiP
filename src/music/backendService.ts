// What the services whose sound comes from the plugin's backend (Spotify and
// Apple Music) have in common: how they are asked, their catalogue, and the
// player's engine. The backend passes on what its player does (starts, pauses,
// ends a song) as an event.
import { addEventListener, call } from "../api.ts";
import { currentTicket, player, positionNow, registerEngine, report, skip, type Collection, type Engine, type MusicServiceId, type Track } from "./playback.ts";

type Answer<T> = T & { error?: string };
export type Request = <T>(action: string, ...args: unknown[]) => Promise<Answer<T>>;

export const backendService = (method: string): Request => <T>(action: string, ...args: unknown[]) =>
  call<unknown[], Answer<T>>(method, action, ...args).then((answer) => {
    if (!answer || answer.error) throw new Error(answer?.error ?? "failed");
    return answer;
  });

export const backendCatalog = (request: Request) => ({
  status: () => request<{ signed_in: boolean; name?: string; avatar?: string }>("status"),
  search: (query: string) => request<{ tracks: Track[]; more: string | null; albums: Collection[]; playlists: Collection[] }>("search", query),
  more: (token: string) => request<{ tracks: Track[]; more: string | null }>("more", token),
  library: () => request<{ collections: Collection[] }>("library"),
  featured: () => request<{ collections: Collection[] }>("featured"),
  collection: (id: string) => request<{ tracks: Track[] }>("collection", id),
});

interface Note { kind: "loading" | "playing" | "paused" | "advert" | "seek" | "ended" | "stopped" | "error"; uri?: string; position?: number; duration?: number; paused?: boolean; reason?: string }

export function registerBackendEngine(service: MusicServiceId, request: Request, event: string) {
  // Whether the backend's player holds the current song (so stop and volume go to it).
  let active = false;
  let ticket = 0;

  addEventListener<[Note]>(event, (note) => {
    const state = player.get();
    if (!active || state.service !== service || !state.track || ticket !== currentTicket()) return;
    if (note.uri && note.uri !== state.track.id) return;
    const mine = (patch: Parameters<typeof report>[2]) => report(service, ticket, patch);
    switch (note.kind) {
      case "loading":
        if (!state.loading && !state.error) mine({ buffering: true });
        break;
      case "playing":
        mine({ playing: true, loading: false, buffering: false, advert: false, error: "", position: note.position ?? positionNow(),
          ...(note.duration ? { duration: Math.round(note.duration) } : {}) });
        break;
      case "advert":
        mine({ advert: true, playing: !note.paused, loading: false, buffering: false, error: "", position: note.position ?? 0, duration: note.duration ?? 0 });
        break;
      case "paused":
        // The song starts paused while its volume is set: that pause is not the user's.
        if (!state.loading) mine({ playing: false, buffering: false, position: note.position ?? positionNow() });
        break;
      case "seek":
        if (!state.loading && note.position !== undefined) mine({ position: note.position });
        break;
      case "ended":
        if (!state.loading) skip(1, true);
        break;
      case "stopped":
        if (!state.loading) mine({ playing: false, buffering: false, position: positionNow() });
        break;
      case "error":
        mine({ playing: false, loading: false, buffering: false, advert: false, error: note.reason || "music.playFailed" });
        break;
    }
  });

  // The volume slider moves in many small steps: send only the latest one.
  let volumeBusy = false;
  let volumeNext: number | null = null;
  function sendVolume(value: number) {
    volumeNext = value;
    if (volumeBusy) return;
    volumeBusy = true;
    const send = (): Promise<void> => {
      const next = volumeNext;
      volumeNext = null;
      if (next === null) { volumeBusy = false; return Promise.resolve(); }
      return request("volume", next).catch(() => {}).then(send);
    };
    void send();
  }

  const engine: Engine = {
    async play(track) {
      active = true;
      ticket = currentTicket();
      await request("play", track.id, player.get().volume);
    },
    async resume() {
      const { track, volume, advert } = player.get();
      if (!track) return;
      active = true;
      ticket = currentTicket();
      await request("resume", track.id, volume, advert ? 0 : positionNow());
    },
    pause() { if (active) void request("pause").catch(() => {}); },
    seek(seconds) { if (active) void request("seek", seconds).catch(() => {}); },
    volume(value) { if (active) sendVolume(value); },
    stop() {
      if (!active) return;
      active = false;
      void request("stop").catch(() => {});
    },
  };

  registerEngine(service, engine);
}
