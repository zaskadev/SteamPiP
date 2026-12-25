// Spotify: catalogue and sound from go-librespot, which the plugin's backend
// starts while Spotify is in use (backend/spotify.py).
import { backendCatalog, backendService, registerBackendEngine } from "./backendService.ts";

export const spotify = backendService("spotify");

export const spotifyCatalog = backendCatalog(spotify);

registerBackendEngine("spotify", spotify, "spotify_event");
