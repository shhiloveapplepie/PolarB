# PolarB

PolarB is a hybrid Android music player. Its current web player is built with HTML, CSS, and JavaScript, and the Android shell is generated with Capacitor.

## Project layout

- `www/index.html` — app UI and page structure
- `www/css/part-*.css` — design system, player, responsive styles
- `www/js/part-*.js` — InnerTube search/browse, parsing, player, queue, library, and settings logic
- `www/js/native-bridge.js` — Android back-button bridge (bundled to `native-bridge.bundle.js`)
- `android/` — generated Capacitor Android project (created during the cloud build)
- `.github/workflows/build-android.yml` — GitHub Actions APK build

## App identity

- App name: `PolarB`
- Application ID: `app.polarb.music`
- Version: `1.0.0`
- Build target: Android debug APK

## Build from GitHub

Push to `main` or manually run **PolarB Android Build** from the Actions tab. The workflow installs Node.js and Java, bundles the native bridge, generates the Capacitor Android project, syncs `www/`, builds the debug APK, and uploads it as an artifact.

## Local development

Requires Node.js 22 and Java 21.

```bash
npm install
npx cap add android
npm run android:build
```

## Current player capabilities

- Direct YouTube Music search, artist pages, and related queues through the InnerTube API
- Embedded YouTube IFrame playback
- Song/video result filtering and ranking
- Mini-player and expanded player
- Queue, liked songs, listening history, and playlists
- Light, dark, and system themes

Requests go straight from the device to `music.youtube.com` through Capacitor HTTP. The browser preview cannot call YouTube Music because of CORS; use the Android build to search. PolarB migrates the old `fuckit_*` local-storage keys when reading saved likes, history, playlists, and theme preference.

## Native roadmap

The current embedded YouTube player is not native background playback. Android media notifications, a Media3 playback service for permitted local/direct audio sources, and local media access are planned as separate native integrations. Do not route YouTube IFrame playback through an extracted audio stream.
