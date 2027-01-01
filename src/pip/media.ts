// What is playing in the open PiP (backend/media.py), asked only while the panel is on screen.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { call } from "../api.ts";
import type { PipController } from "./controller.ts";
import { isPanelVisible, subscribePanelVisibility } from "./panelVisibility.ts";

export interface Media {
  title: string;
  artist: string;
  paused: boolean;
  /** Seconds; none in a live broadcast or an advert. */
  time: number | null;
  length: number | null;
  live: boolean;
  ad: boolean;
}

const EVERY = 1000;
/** The panel is drawn again each time the menu opens: what was there shows at once. */
let seen: { token: string; media: Media | null } | null = null;

export function useMedia(pip: PipController): { media: Media | null; toggle: () => void; seek: (by: number) => void } {
  const visible = useSyncExternalStore(subscribePanelVisibility, isPanelVisible);
  const token = useSyncExternalStore(pip.subscribe, pip.token);
  const [media, setMedia] = useState<Media | null>(() => (seen && seen.token === token ? seen.media : null));
  // Only the last thing asked counts: an answer from before a press would undo it for a moment.
  const turn = useRef(0);
  const misses = useRef(0);
  const ask = async (action: "look" | "toggle" | "seek", by = 0) => {
    if (!token) return;
    const mine = ++turn.current;
    const answer = await call<[string, string, number], { ok?: boolean; media?: Media | null }>("pip_media", token, action, by).catch(() => null);
    if (mine !== turn.current) return;
    // Between two videos, or on its way to another page, there is nothing for a moment.
    if (!answer?.media && seen?.token === token && seen.media && ++misses.current < 3) return;
    misses.current = 0;
    seen = { token, media: answer?.media ?? null };
    setMedia(seen.media);
  };
  useEffect(() => {
    setMedia(seen && seen.token === token ? seen.media : null);
    if (!visible || !token) return undefined;
    let timer: ReturnType<typeof setTimeout>, on = true;
    const again = () => void ask("look").finally(() => { if (on) timer = setTimeout(again, EVERY); });
    again();
    return () => { on = false; turn.current += 1; clearTimeout(timer); };
  }, [visible, token]);
  return {
    media,
    toggle: () => { if (media) { setMedia({ ...media, paused: !media.paused }); void ask("toggle"); } },
    seek: (by) => {
      if (media?.time == null || media.length == null) return;
      setMedia({ ...media, time: Math.min(media.length, Math.max(0, media.time + by)) });
      void ask("seek", by);
    },
  };
}

/** 0:22, 10:34, 1:02:03. */
export function clock(seconds: number): string {
  const all = Math.max(0, Math.floor(seconds)), h = Math.floor(all / 3600), m = Math.floor(all / 60) % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${two(m)}:${two(all % 60)}` : `${m}:${two(all % 60)}`;
}
