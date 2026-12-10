# JH MediaCore – QA checklist

This checklist distinguishes implemented browser behavior from hardware features that are not yet present.

## Browser/PWA checks
- [ ] Open the app over HTTPS (GitHub Pages or another static HTTPS host).
- [ ] Confirm the service worker installs and the app shell loads after a reload.
- [ ] On iPad Safari, add the app to the Home Screen and launch the installed icon.
- [ ] Confirm the storage indicator changes to LOCAL STORAGE.
- [ ] Export a JSON backup and verify the downloaded file exists.
- [ ] Import the backup into a clean test profile and verify media count and playback.
- [ ] Keep backup files outside the browser storage and test large media sets in advance.

## Media library
- [ ] Import one MP4/H.264 file and one supported audio file.
- [ ] Confirm both appear in the playlist.
- [ ] Select each item and confirm title and media metadata update.
- [ ] Reload the page and confirm the imported items remain in IndexedDB.
- [ ] Drag items into a new order, reload, and confirm the order remains.
- [ ] Remove one item and confirm the other entries remain.
- [ ] Clear the library and confirm only the app's local copies are removed.

## Playback and recovery
- [ ] Play, pause, seek, previous, next, and fullscreen on the target device.
- [ ] Play a media file, wait for the position to advance, then reload the app.
- [ ] Confirm the last selected item and approximate position are restored.
- [ ] Confirm playback does not start automatically after reload; tap Play.
- [ ] Test unsupported codecs and confirm an error message appears.

## Storage and resilience
- [ ] Test with representative media sizes on the actual iPad.
- [ ] Check browser storage quota and available device space before a show.
- [ ] Test low-storage behavior and import failure messaging.
- [ ] Keep original media files backed up outside browser storage.

## Not implemented / not certified
- NDI ingest or NDI decoding
- DXV3 decoding
- Independent multi-output HDMI routing
- Hardware genlock, frame-accurate playback, or guaranteed power-loss recovery
- Background playback guarantees on iPadOS

Do not use this baseline for a live show until the checks above have been completed on the exact target device, codecs, and output chain.
