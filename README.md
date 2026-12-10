# JH MediaCore

Offline-first media-player PWA foundation for iPad and desktop.

**Rebuild status:** clean baseline. The former 0.3.0 archive was not present in the repository and was not recoverable from the connected GitHub account. This is a new, documented foundation, not a restoration of that missing build.

## Features in this baseline
- Responsive dark operator interface
- Import local media through the browser file picker
- Local playlist with reorder, remove and selection
- Browser-native playback for formats supported by the device
- Playback position and playlist metadata persistence in IndexedDB/local storage
- Best-effort restore after reload
- Installable PWA shell and service-worker app-shell caching

## Important platform limits
- A web app cannot browse arbitrary iPad storage without the user selecting files.
- Browser storage can be evicted; export/backup is required for important show media.
- Autoplay, background playback and exact frame recovery are not guaranteed by iPadOS.
- NDI ingest, DXV3 decoding, multi-output HDMI routing and hardware output control are NOT implemented in this baseline. They require a compatible native runtime, decoder and/or external hardware integration.
- Test media codecs and playback on the actual iPad and show hardware before live use.

## Run
Serve this directory over HTTPS or localhost. Open `index.html` through a static server; service workers do not run from `file://`. On iPad Safari use Share → Add to Home Screen.

## Project structure
- `index.html` app shell
- `styles.css` operator UI
- `app.js` media library, playlist and transport
- `manifest.webmanifest` install metadata
- `sw.js` offline app-shell cache

## Version
Rebuild baseline 0.1.0.
