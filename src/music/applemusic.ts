// Apple Music: catalogue and sound from Apple's own web player in a hidden
// Google Chrome, which the plugin's backend opens while Apple Music is in use
// (backend/applemusic.py).
import { backendCatalog, backendService, registerBackendEngine } from "./backendService.ts";

export const applemusic = backendService("applemusic");
export const applemusicCatalog = backendCatalog(applemusic);

registerBackendEngine("apple", applemusic, "applemusic_event");
