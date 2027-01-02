# Changelog

## 1.1.1

### Improved

- **New playback system for YouTube Music.** yt-dlp and QuickJS are gone: Steam's own browser is now the internal player. YouTube Music no longer depends on other programs, which could stop working when YouTube changed something. The aim is for it to work for more people, and it is also faster and more stable.
- With a free account, or without one, YouTube Music may play ads: the player shows "Ad" and its time. Your session and your settings are kept.
- **Google's cookie notice, in the panel.** If YouTube Music needs it, you answer right there and the song goes on.
- Steam PiP looks for a new version every time the console, Steam or Decky restarts, not only once a day.
- What's new is shown in the language you have selected.

### Fixed

- Songs that YouTube Music has removed looked like the others and gave an error. Now they are dimmed, as on its website, and the queue skips them.

## 1.1.0

### New

- Your own websites in the panel, each with its name, color and logo, or the one you have open with the star. Show, hide, edit or delete them from the settings.
- Controller support (beta): move from one thing to the next, open, search, go back and control the video, with the buttons shown on the screen. The right stick is a mouse. Netflix, Disney+ and other paid platforms do not play in the window.
- TV tab: YouTube TV and Twitch TV, driven with the controller like on a console, or with a finger.
- Ad blocker (experimental), on by default: for the window and the big window. Turn it off in Settings > General.
- Version without Decky: Steam PiP as its own app, with its own installer.
- Enlarge the window to almost the whole screen, for the controller, a finger or a mouse.
- See what is playing in the panel, with its time, and pause it or jump ten seconds back or forward.
- Choose the order of the buttons in the panel, from Settings > Services.
- A card in the panel with the video of what's new. Close it and it does not come back.

### Improved

- Spotify no longer needs Premium: free accounts can play too, though Spotify may add ads or limits. It now plays through Google Chrome, hidden, like Apple Music: Spotify had stopped letting some accounts play the way it was done before. If you don't have Chrome, install it from Steam PiP itself. Your session and your settings are kept.
- Closing the player with the X also closes that Chrome and frees its memory, in Spotify and Apple Music.
- Your photo shows next to your name in Spotify and Apple Music too, if your profile there has one.
- Music accounts say "Connecting…" from the moment the browser closes until they are ready.
- When a song cannot play, the reason shows right under the player.
- Security: your music sessions are never sent on to another address, and a website's logo cannot lead to your home network.

### Fixed

- Some YouTube Music songs stayed at 0:00.
- After signing in with another music account, the library was still the last one's.
- Music did not work on some updated Fedora systems, and others that keep their security certificates in another place.
- When signing in to a music account failed, the music screen said nothing.
- "Opening in full screen…" could stay on the screen forever when YouTube reloaded its page.
- Kick and Kick mobile were taken as the same one in the panel.
- Hiding a service while its window was open left no way to close it from the panel.
- After updating with the panel open, its buttons did nothing until it was opened again.
- The panel's buttons shrank while Steam's keyboard was open.

## 1.0.0

First public release.

- Floating video window for YouTube, Twitch, Kick, Google and any web address.
- Full screen in Steam's browser and back to the window, at the same second.
- Music players for Spotify (Premium), YouTube Music and Apple Music.
- Optional shortcut to the panel in the quick access menu.
- Sign in to and out of each service from the plugin's settings.
- New versions are announced in the plugin and installed from its settings.
- Interface in English, Spanish, German, French and Brazilian Portuguese. It follows the language and country of the console.
