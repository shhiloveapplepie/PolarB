# PolarB

A hybrid Android music player built with HTML, CSS, JavaScript, Capacitor, and Kotlin.

## Project direction

- Web UI: `www/`
- Android native layer: `android/` (generated with Capacitor)
- App ID: `app.polarb.music`
- App name: `PolarB`
- Build system: GitHub Actions

## Local development

Requires Node.js 22 and Java 21.

```bash
npm install
npx cap add android
npx cap sync android
cd android
./gradlew assembleDebug
```

## Android build

The GitHub Actions workflow builds a debug APK and uploads it as an artifact.

## Planned native capabilities

- Android media session and media notification
- Background audio service using AndroidX Media3
- Local audio access
- Native back handling and system bar styling

The web player and native Android playback engine will be integrated incrementally. Embedded YouTube playback is separate from native background playback.
