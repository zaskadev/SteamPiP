import type { Settings } from "../settings/schema.ts";

/** What the card on top of the panel announces, once. `video`: its id on YouTube; without one there is no card. */
export const NEWS = { version: "1.1", video: "VHcDZaNpMr0" };

export const newsPending = (settings: Pick<Settings, "newsSeen">, news = NEWS): boolean => !!news.video && settings.newsSeen !== news.version;
export const newsAddress = (news = NEWS): string => `https://www.youtube.com/watch?v=${news.video}`;
export const newsPicture = (news = NEWS): string => `https://i.ytimg.com/vi/${news.video}/mqdefault.jpg`;
