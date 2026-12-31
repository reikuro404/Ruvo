# Ruvo — Personal Music Player (Android + iPhone)

> **Made By [Reikuro404](https://github.com/reikuro404)**  
> GitHub: [https://github.com/reikuro404](https://github.com/reikuro404)

[![Made By Reikuro404](https://img.shields.io/badge/Made%20By-Reikuro404-blue?style=for-the-badge&logo=github)](https://github.com/reikuro404)
[![GitHub](https://img.shields.io/badge/GitHub-reikuro404-181717?style=for-the-badge&logo=github)](https://github.com/reikuro404)

Ruvo is a React Native (Expo SDK 54, TypeScript) music player built for personal sideloading.
Its headline feature is **true shuffle**: every song plays exactly once, in a cryptographically random order, before anything repeats, and a new round never starts with the song that just finished.

## Download & Install
- **Android (APK):** Download the latest `.apk` from [GitHub Releases](https://github.com/reikuro404/Ruvo/releases/latest), open it on your Android phone, and allow "Install unknown apps" if prompted.
- **iPhone (iOS — Windows or Mac):**
  1. Download **`Ruvo-v*-unsigned.ipa`** from [GitHub Releases](https://github.com/reikuro404/Ruvo/releases/latest) onto your Windows laptop (or Mac).
  2. Install **[Sideloadly](https://sideloadly.io/)** (or AltStore) and connect your iPhone with a USB cable.
  3. Drag the `.ipa` into Sideloadly, enter your Apple ID, and click **Start**.
  4. On your iPhone: **Settings → General → VPN & Device Management → Trust** your Apple ID. *(Free Apple IDs require re-signing every 7 days.)*

## Features
- Player: play/pause, next/previous, seek, repeat all / one / off, background playback, lock-screen + notification controls, headphone & Bluetooth buttons (react-native-track-player).
- True shuffle (`src/player/shuffle.ts`, tests in `__tests__/shuffle.test.ts`): Fisher–Yates with OS secure randomness; per-round no-repeat; no back-to-back across rounds; songs added mid-round are inserted at random into the unplayed part; removing songs never causes a repeat; turning shuffle on mid-song keeps the current song as "played".
- Library: scans the phone (Android MediaStore), Songs / Albums / Artists / Folders, fast search, playlists (create / rename / delete / reorder / remove), favourites, recently played, most played.
- In-app download: search by song name, results with thumbnail/title/duration, download straight into the library with title, artist and square cover art.
- Equalizer + bass boost (Android), sleep timer (fades out), crossfade (0–12 s; 0 = gapless), mini player + full-screen player with colours from the album art, dark and AMOLED themes, Android home-screen widget.
- Lyrics: fetched at runtime from lrclib.net (synced when available, tap a line to seek). No lyrics are bundled.

## Setup
```bash
npm install            # also applies patches/ (react-native-track-player fixes) via patch-package
npm test               # unit tests (shuffle, tags, lyrics parsing)
npx tsc --noEmit       # type check
```

## Build — Android (APK)
Needs JDK 17 and the Android SDK (platform 36, build-tools 36, NDK 27.1).
```bash
npx expo prebuild -p android
cd android && ./gradlew assembleRelease
# -> android/app/build/outputs/apk/release/app-release.apk
```
Signing: create your own key once and put the four values in `~/.gradle/gradle.properties`:
```bash
keytool -genkeypair -v -keystore ruvo-release.keystore -alias ruvo -keyalg RSA -keysize 2048 -validity 10000
# ~/.gradle/gradle.properties
RUVO_STORE_FILE=/full/path/ruvo-release.keystore
RUVO_STORE_PASSWORD=...
RUVO_KEY_ALIAS=ruvo
RUVO_KEY_PASSWORD=...
```
(`plugins/withReleaseSigning.js` wires this in; without it the release build uses the debug key.)
Keep the same key for future builds or Android will refuse to update the app (you would have to uninstall first).
The APK I built for you was signed with a key made on my build machine; your own builds will use your key, so uninstall that first-time APK before installing one you build yourself.

## Build — iPhone
Apple only lets you install apps signed with an Apple ID, and a free Apple ID's signature expires after 7 days (re-sign weekly with AltStore/Sideloadly; a paid developer account, $99/yr, lasts a year).
The project is iOS-ready (background audio, Files-app sharing, local-network HTTP for your server are set in `app.json`).

Option A: EAS cloud build (no Mac needed)
```bash
npm i -g eas-cli && eas login
eas build:configure
eas build -p ios --profile preview   # paid Apple developer account: EAS signs it, install via the link
```
Without a paid account: build an unsigned simulator/device archive on a Mac instead (Option B), then sideload.

Option B: a Mac (yours or a friend's) with Xcode
```bash
npx expo prebuild -p ios && cd ios && pod install
open Ruvo.xcworkspace   # set your Team (Apple ID) under Signing, pick your iPhone, press Run
```
Or Product > Archive > export the .ipa, then on Windows install it with **Sideloadly** (or **AltStore**) using your Apple ID.

iPhone differences: Apple does not let apps play your Apple Music library, so on iPhone Ruvo's library is its own folder: songs you download in the app, songs you import with Settings > "Import songs from Files", and anything you copy into Files > On My iPhone > Ruvo. The equalizer, bass boost and home-screen widget are Android-only (iOS's audio player doesn't allow app equalizers; an iOS widget would need a separate Swift extension).

## The download feature — which path is used
Settings > Downloads has three modes. **Default: "Phone, server backup"**. On the phone, the app tries these routes in order and stops at the first one that delivers a real audio file:
1. **yt-dlp on the phone (Android):** the APK bundles `youtubedl-android` (Python 3.12 + yt-dlp + QuickJS). yt-dlp updates itself from its GitHub releases at app start, at most once a day, and once before the first download. So when YouTube changes something, the fix arrives without a new APK. It saves best-quality M4A audio, and no ffmpeg is bundled.
2. **YouTube directly via `youtubei.js`:** the client that hands out plain stream URLs is used. Since October 2026 YouTube answers 403 to a plain whole-file download, so the audio is fetched in 1 MB byte ranges (`&range=a-b`). Clients are tried in order: VISIONOS first (tested 2026-10-23: full song, no PO token needed), then ANDROID_VR and IOS (both currently stop at ~1 MB without a PO token; kept in case that changes).
3. **Public Piped and Invidious instances:** up to 6 of each, in random order. The Invidious list is refreshed from api.invidious.io. On 2026-10-23 most public instances were themselves blocked by YouTube, so this is a best-effort fallback.
4. **Your own server (MP3):** `server/` is a tiny Python + yt-dlp + ffmpeg service that returns a 192 kbps **MP3** with ID3 tags and a square cover. If every phone route fails and a server URL is set, the app falls back to it automatically. Choose "My server (MP3)" to always use it.

When everything fails, the error lists each route that was tried and why it failed.
Files from the phone routes are saved as **M4A (AAC)** with title/artist/cover tags written by `src/library/mp4.ts`.
Not used: public cobalt instances now require a Cloudflare Turnstile token (`error.api.auth.jwt.missing`), so an app can't call them.

Build note: `android/app/build.gradle` keeps only `arm64-v8a` (`ndk { abiFilters }`), and `expo.useLegacyPackaging=true` is required so the bundled Python can run from the extracted native-libs folder.

## Seek bar and sliders
The seek bar, the mini player's progress line, and the Equalizer and Settings sliders use Ruvo's own slider (`src/components/JsSlider.tsx`, plain React Native, no native code). `@react-native-community/slider` 5.x supports only the New Architecture: 5.0.0 removed its old-architecture view manager, including the shadow node that measured the native SeekBar. This app runs the old architecture (`newArchEnabled: false`), so on Android that slider was laid out 0 dp tall and couldn't be touched (fixed in 1.0.2).
- Full player: drag anywhere on the bar or tap to jump; 44 dp touch area. The finger owns the thumb while dragging, and the position is set on release. The bar holds the target until the player catches up, so it doesn't jump back.
- Mini player: tap or drag on the thin line at the bottom (16 dp strip) to seek.
- If the player reports 0 duration, the library's duration is used (`effectiveDuration` in `src/player/seek.ts`); if nobody knows the length, the bar is disabled instead of seeking to random places.
- Tests: `__tests__/seek.test.ts`, `__tests__/jsslider.test.ts`.

### Run the server (one command)
With Docker:
```bash
cd server && docker compose up -d --build        # http://<your-pc-ip>:8787
```
Without Docker: `server/run.bat` (Windows) or `server/run.sh` (Linux/macOS); needs Python 3.9+ and ffmpeg.
Then in the app: Settings > Downloads > Server URL `http://<your-pc-ip>:8787` > Test server.
Optional env vars: `RUVO_TOKEN` (password, enter the same in the app), `YTDLP_COOKIES` (cookies.txt if YouTube asks "are you a bot"), `PORT`.
Your phone and PC must be on the same Wi-Fi, or put the server on a VPS. Datacenter IPs are often blocked by YouTube; a home connection works best.

Downloaded files go to `Music/Ruvo` on Android (visible to other apps, kept if Ruvo is uninstalled) and to Ruvo's Documents/Music on iPhone.

## Rename / rebrand
- App name, package ids, version: `app.json` (`expo.name`, `android.package`, `ios.bundleIdentifier`). Changing the package id makes it a different app on the phone.
- Icon/splash: `assets/icon.png` (1024x1024), `assets/adaptive-icon.png` + `assets/adaptive-bg.png` (Android), `assets/splash-icon.png`. Re-run `npx expo prebuild --clean` after changing them.
- In-app text "Ruvo": `src/screens/HomeScreen.tsx` (title), `src/screens/SettingsScreen.tsx` (About), widget label in `modules/ruvo-native/android/src/main/AndroidManifest.xml` and `.../res/layout/ruvo_widget.xml`.
- Colours: `src/theme.ts`.
- Download folder name "Ruvo": `modules/ruvo-native/android/.../RuvoNativeModule.kt` (`Music/Ruvo`), album name in `src/download/manager.ts`.

## Code map
- `src/player/shuffle.ts`: the shuffle engine (pure TS, unit-tested). `random.ts`: secure random + Fisher–Yates.
- `src/player/controller.ts`: queue brain (mirrors shuffle rounds into the audio queue, repeat modes, play next / add to queue, session restore).
- `src/player/service.ts`: background service (remote buttons, widget buttons, stats, sleep timer, crossfade).
- `modules/ruvo-native`: Android Kotlin module (MediaStore scan, album art, save to Music/Ruvo, Equalizer/BassBoost, widget).
- `patches/react-native-track-player+4.1.2.patch`: Kotlin build fix for RN 0.81 and exposes the audio session id for the equalizer.
- `src/download/*`: on-device YouTube + server client + download queue. `src/lyrics/*`: LRCLIB + LRC parser.
- `server/`: the optional download server.

---

## 👨‍💻 Author & Credits

**Made By [Reikuro404](https://github.com/reikuro404)**
- **GitHub**: [https://github.com/reikuro404](https://github.com/reikuro404)
- **Profile**: [@reikuro404](https://github.com/reikuro404)
