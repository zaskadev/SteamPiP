// Spotify: the plugin's backend asks Spotify for the catalogue, and the sound comes from
// Spotify's own player in a hidden Google Chrome, open while it plays (backend/spotify.py).
import { backendCatalog, backendService, registerBackendEngine } from "./backendService.ts";

export const spotify = backendService("spotify");

export const spotifyCatalog = backendCatalog(spotify);

registerBackendEngine("spotify", spotify, "spotify_event");
