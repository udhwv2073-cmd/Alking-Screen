<p align="center">
  <img src="assets/logo-source.png" alt="Alking Screen — Record · Edit · Create" width="420" />
</p>

<p align="center">
  <a href="#16-branding--app-icon"><img src="https://img.shields.io/badge/version-1.4.0-E5A93C?style=for-the-badge&labelColor=06070B" alt="Version 1.4.0" /></a>
  <img src="https://img.shields.io/badge/platform-Android%20%C2%B7%20Web-06070B?style=for-the-badge&labelColor=06070B" alt="Platform: Android and Web" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-E5A93C?style=for-the-badge&labelColor=06070B" alt="License: MIT" /></a>
</p>

<p align="center">
  <strong>Consent-based screen recorder for Android and the desktop web.</strong><br />
  Record your screen on-device, keep every file local, and share or delete it on your terms.
</p>

> **Version `1.4.0` (`versionCode 5`)**: lighter and steadier recording for heavy games, with automatic fallback to what the phone can encode. Download builds from [Releases](https://github.com/udhwv2073-cmd/Alking-Screen/releases).

---

## Contents

| | |
| :--- | :--- |
| [1. Project Overview](#1-project-overview) | [10. Permissions](#10-permissions) |
| [2. Features](#2-features) | [11. Audio Capabilities](#11-audio-capabilities) |
| [3. Tech Stack](#3-tech-stack) | [12. Security & Privacy](#12-security--privacy) |
| [4. Architecture Overview](#4-architecture-overview) | [13. Strict No-Music Policy](#13-strict-no-music-policy) |
| [5. Requirements](#5-requirements) | [14. Known Limitations](#14-known-limitations) |
| [6. Installation](#6-installation) | [15. Roadmap](#15-roadmap) |
| [7. Development Server](#7-development-server) | [16. Branding & App Icon](#16-branding--app-icon) |
| [8. Testing](#8-testing) | [17. Project Notes & Licensing](#17-project-notes--licensing) |
| [9. Android Build & Run](#9-android-build--run) | |

---

## 1. Project Overview

Consent-based mobile and desktop screen recorder by **Rashid** at **Alkinggame STUDIO** (`com.alking.cameraai`), built with React 19, TypeScript, Vite 8, Tailwind CSS v4, Capacitor 7 Android integration, and a hardened Express backend foundation.

| | |
| :--- | :--- |
| **App** | Alking Screen |
| **Developer** | Rashid |
| **Studio** | Alkinggame STUDIO |
| **Package** | `com.alking.cameraai` |
| **Current version** | `1.4.0` (`versionCode 5`) |
| **Platforms** | Android 6.0+ (API 23–35) · Desktop web |
| **License** | MIT |

**Alking Screen** captures screen video locally after explicit operating-system consent, manages recordings directly on the device, and enforces strict security, truthfulness, and privacy guarantees:

- **Native Android Capture (`android/`, `native/android/`)**: Uses Android `MediaProjection` + `ScreenRecordForegroundService` with foreground notification controls (`Pause`, `Resume`, `Stop`), temporary `.part` -> atomic `.mp4` finalization, `MediaMetadataRetriever` thumbnails, and `FileProvider` sharing.
- **Desktop Web Capture (`src/recorder/webScreenRecorderEngine.ts`)**: Uses standard `navigator.mediaDevices.getDisplayMedia`, `MediaRecorder`, optional Web Audio microphone mixing, and local IndexedDB (`alking_camera_recordings_db`) persistence.
- **Truthful Capability Reporting**: Never fakes native capture inside mobile browsers and reports device audio only when it is really being captured.
- **Brand Identity (`assets/`, `scripts/generate-icons.py`)**: Official emblem-style logo (record screen, film strip, play button, scissors), adaptive + legacy Android launcher icons, brand splash screens, and web favicons generated from one source file.
- **Stage Status**: Recording, library, and on-device editing are implemented. The AI Studio workflows (`src/studio`, `server/ai`) are not available in the app yet.

---

## 2. Features

- **Consent-First Recording Lifecycle**: Optional pre-roll countdown (`Off`, `3s`, `5s`, `10s`), explicit OS screen-sharing / MediaProjection consent, live elapsed timer (`tabular-nums`), live encoded byte counter, `Pause` / `Resume` / `Stop`, and safe finalization.
- **Configurable Capture Presets**:
  - Resolution: `720p`, `1080p`, `1440p`, `Auto`
  - Frame rate: `24 fps`, `30 fps`, `60 fps`
  - Bitrate quality preset: `Standard`, `High`, `Ultra`
  - Microphone toggle + truthful Internal Audio capability status
- **Local Recordings Library**:
  - Automatic frame thumbnails, duration, formatted capture date/time, resolution, file size, orientation, and active audio indicators
  - Local playback modal (`RecordingsPlaybackModal`), native/Web Share (`Share`), local browser download (`Download`), and 2-step deletion confirmation into a 30-day trash
  - Explicit loading skeleton, empty-library CTA, error alert with retry, and storage-usage totals
  - Rename, search, and sort recordings; lossless trimming on Android (saved as a new clip)
- **Android Gallery Copies**: Recordings are copied automatically to `Movies/Alking Screen`, where they survive uninstalling. The automatic copy can be turned off, and an option keeps only the gallery copy to save space.
- **Crash-Safe Recording (Android 10+)**: Every frame is noted in a small journal while recording. If the app is killed or the battery dies, the next look at the library repairs the file up to that moment.
- **Heavy Games (Android)**: The recorder checks what the phone's encoder supports and falls back to a lighter size instead of failing, writes to storage on its own thread, and lowers the bitrate when the phone overheats or cannot keep up. The notification says when quality was lowered or when a game's voice chat took the microphone.
- **Quick Setup**: One tap selects settings for heavy games, gaming, tutorials, or small files. The video shape can be fixed to portrait or landscape before recording.
- **Sound Levels**: Separate levels (0–200%) for the microphone and device audio, plus noise reduction where the device offers it.
- **Quick Settings Tile**: Start or stop a recording from the Android notification shade with the last app settings (system consent is still requested every time).
- **Floating Control Panel (Android, off by default)**: Keeps the Alking Screen icon above other apps, before, during, and after a recording. Drag it anywhere; tap it to open a panel with a timer and start / pause / resume / draw / stop. Android's consent dialog still opens for every recording. The icon and panel disappear while recording, so they are not in the video: tap the screen edge where the icon was (or Pause in the notification) to pause and bring them back.
- **Quick Stop (Android, off by default)**: Shake to stop, or stop on screen lock.
- **Editing (Android)**: Compress to 720p or 480p, crop (9:16, 1:1, 16:9, or free), change the speed, remove a part from the middle, add text and arrows, add a voice-over, hide an area with a mosaic, merge clips, and save up to 10 seconds as a GIF. Every edit creates a new file; the original stays. Editing goes on in the background with progress and a cancel button.
- **Multi-Select**: Share, merge, or delete several recordings at once.
- **Clear Errors**: Every error says in the chosen language what went wrong and what to do.
- **Captions (Android)**: Turns speech into text on the phone in Arabic, German, or English, using Whisper base through sherpa-onnx. The text can be corrected, added to the video, or shared as an SRT file. The first use downloads the speech model (about 160 MB) from Hugging Face and GitHub; the sound itself is never uploaded.
- **Camera Bubble (Android, off by default)**: Shows the front camera on screen, so it appears in the recording.
- **In-App Updates (Android)**: On start, the app asks GitHub for the latest release and offers *Update now* or *Later* (reminds again after a day). Downloads are checked against the release's SHA-256, and Android asks before installing. Only the version request goes to GitHub; no recordings or settings are sent.
- **Trash**: Deleted recordings stay restorable for 30 days.
- **Library Lock (Android)**: Asks for the device fingerprint, PIN, or pattern before showing recordings. It guards the app screen only; files are not encrypted and gallery copies stay visible.
- **Recording Limits**: Optional maximum duration (5 / 15 / 30 / 60 minutes) and an estimate of the recording time left.
- **Internationalization & RTL**: Complete **English (`en`)**, **German (`de`)**, and **Arabic (`ar`)** UI translations with automatic document `dir="rtl"` and `lang` synchronization.
- **Session Diagnostics & Privacy Guarantees**: Live recorder lifecycle log, capability matrix, low-storage warnings (`< 150 MB`), and zero silent uploads.

---

## 3. Tech Stack

<p>
  <img src="https://img.shields.io/badge/React-19.0.1-61DAFB?style=for-the-badge&logo=react&logoColor=06070B" alt="React 19.0.1" />
  <img src="https://img.shields.io/badge/TypeScript-7.0.2-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript 7.0.2" />
  <img src="https://img.shields.io/badge/Vite-8.3.0-646CFF?style=for-the-badge&logo=vite&logoColor=white" alt="Vite 8.3.0" />
  <img src="https://img.shields.io/badge/Tailwind%20CSS-4.3.3-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4.3.3" />
</p>
<p>
  <img src="https://img.shields.io/badge/Capacitor-7.6.11-119EFF?style=for-the-badge&logo=capacitor&logoColor=white" alt="Capacitor 7.6.11" />
  <img src="https://img.shields.io/badge/Android-API%2023%E2%80%9335-3DDC84?style=for-the-badge&logo=android&logoColor=white" alt="Android API 23-35" />
  <img src="https://img.shields.io/badge/Kotlin-1.9.25-7F52FF?style=for-the-badge&logo=kotlin&logoColor=white" alt="Kotlin 1.9.25" />
  <img src="https://img.shields.io/badge/Express-4.21.2-000000?style=for-the-badge&logo=express&logoColor=white" alt="Express 4.21.2" />
</p>

| Layer | Technology / Version |
| :--- | :--- |
| **Frontend UI** | React `19.0.1`, TypeScript `7.0.2`, Vite `8.3.0`, Tailwind CSS `4.3.3` (`@tailwindcss/vite`), Lucide React `0.546.0` |
| **Backend & Dev Server** | Node.js, Express `4.21.2`, `tsx` `4.21.0`, `dotenv` `17.2.3` |
| **Native Bridge** | Capacitor `7.6.11` (`@capacitor/core`, `@capacitor/cli`, `@capacitor/android`) |
| **Android Native** | Kotlin `1.9.25`, Android `compileSdk 35`, `targetSdk 35`, `minSdk 23`, Java `21`, `androidx.core 1.15.0` |
| **Testing** | Node.js built-in test runner (`node:test`) via `tsx` + `scripts/run-tests.mjs`, JUnit `4.13.2` (`RecordingPathValidatorTest.kt`) |

---

## 4. Architecture Overview

```mermaid
flowchart TB
  UI["React UI (EN / DE / AR RTL)<br/>Record · Recordings · Settings · Playback Modal"]
  Hook["useScreenRecorder Hook & Pure State Machine<br/>(stateMachine.ts · config.ts · validation.ts)"]
  UI --> Hook

  Hook -->|"Desktop Web"| WebEngine["WebScreenRecorderEngine<br/>(getDisplayMedia + MediaRecorder + WebAudio)"]
  WebEngine --> IDB[("IndexedDB<br/>alking_camera_recordings_db")]

  Hook -->|"Native Capacitor"| Bridge["AlkingScreenRecorder Native Bridge<br/>(nativeBridge.ts · resolveNativePlaybackUri)"]
  Bridge --> AndroidPlugin["AlkingScreenRecorderPlugin.kt<br/>(RecordingPathValidator + FileProvider)"]
  AndroidPlugin --> AndroidService["ScreenRecordForegroundService.kt<br/>(MediaProjection + .part -> .mp4)"]

  DevServer["server.ts (Express API + Vite Middleware)<br/>/api/health · /api/capabilities · /api/jobs"]
  Policy["Strict No-Music Policy<br/>(src/policy/audioPolicy.ts)"]
  DevServer --> Policy
```

Key directories:

- `src/recorder/`: State machine, capability evaluator, configuration presets, Web recorder engine, IndexedDB store, metadata & WebM duration validators, and Capacitor bridge wrapper.
- `src/components/`: `TopBar`, `BottomNav`, `RecorderHomeScreen`, `RecordingsScreen`, `RecordingsPlaybackModal`, `SettingsScreen`, and `PhaseNotice`.
- `src/i18n/`: `translations.ts` (`en`, `de`, `ar`) and key-parity unit tests.
- `android/`: Full Capacitor 7 Android project with Gradle configuration and synced native Kotlin sources.
- `native/android/`: Canonical Android plugin, foreground service, manifest snippet, and `file_paths.xml`.
- `native/ios/`: Preserved ReplayKit / Broadcast Extension reference sources (out of scope for Phase 2.1.2).
- `server/` & `server.ts`: Hardened Express API server, background single-node job queue, and Vite middleware host.
- `assets/`: Source brand logo (`logo-source.png`) and master icon (`icon-master-1024.png`).
- `public/`: Web favicons and app icons linked from `index.html`.
- `scripts/generate-icons.py`: Regenerates Android icons, splash screens, and web icons from the source logo.
- `docs/`: Architecture notes (`SCREEN_RECORDER_ARCHITECTURE.md`).

---

## 5. Requirements

- **Node.js**: v20 LTS or v22+
- **npm**: v10+ (`--legacy-peer-deps` recommended when reinstalling due to `vite@8` / `esbuild@0.25` peer ranges in `package-lock.json`)
- **Android Builds (Optional for web dev; required for APK builds)**:
  - JDK `21`
  - Android Studio / Android SDK Platform `35` (`minSdk 23`, `targetSdk 35`)
  - Physical Android device (Android 6.0+ / recommended Android 10+) for full `MediaProjection` capture and hardware encoder validation
- **Icon Regeneration (Optional)**: Python 3 with Pillow and NumPy (`python scripts/generate-icons.py`)

---

## 6. Installation

```bash
git clone https://github.com/udhwv2073-cmd/Alking-Screen.git
cd Alking-Screen
cp .env.example .env
npm ci --legacy-peer-deps
```

> **Note on `bun.lock`**: If a local environment contains an untracked `bun.lock` file, prefer standard `npm` commands (`npm run dev`, `npm test`, `npm run build`) matching `package-lock.json`.

---

## 7. Development Server

Start the unified Express + Vite development server on port `3000`:

```bash
npm run dev
```

Available environment variables (`.env.example`):

- `PORT`: Listening port (defaults to `3000`)
- `HOST`: Bind host (defaults to `0.0.0.0`)
- `DISABLE_HMR`: Set to `true` to disable Vite WebSocket HMR cleanly without opening stray ports
- `ALKING_JOB_CONCURRENCY`, `ALKING_JOB_TIMEOUT_MS`: Optional backend job queue limits

Run a production-built server locally:

```bash
npm run build
NODE_ENV=production npm start
```

### Dev Server Troubleshooting

- **Port already in use (`EADDRINUSE`)**: Run on an alternate port with `PORT=3100 npm run dev` or stop the conflicting process occupying port `3000`.
- **HMR WebSocket port conflicts**: Vite middleware shares the Express HTTP server (`server.ts`) and disables WebSocket upgrade handling cleanly when `DISABLE_HMR=true`.

---

## 8. Testing

Run all automated TypeScript / Node unit tests (`src/` and `server/`):

```bash
npm test
```

Run TypeScript static type checking and production bundle checks:

```bash
npx tsc --noEmit
npm run build
```

Run Android JVM unit tests (verifies `RecordingPathValidator` traversal, URL-encoded path, canonical containment, and symlink checks on a workstation with JDK 21 + Android Gradle configured):

```bash
cd android
./gradlew testDebugUnitTest
```

---

## 9. Android Build & Run

1. Build the web bundle and synchronize Capacitor Android assets:

```bash
npm run build
npx cap sync android
```

2. Build the debug APK using Gradle (current version: `versionName "1.4.0"`, `versionCode 5` in `android/app/build.gradle`):

```bash
cd android
./gradlew assembleDebug
```

Expected debug APK output path:

```text
android/app/build/outputs/apk/debug/app-debug.apk
```

3. Install on a connected physical Android device:

```bash
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

Or open the Android project in Android Studio via:

```bash
npx cap open android
```

---

### Signed release build

Release signing reads environment variables, so keys never enter the repository. Create a keystore once, keep a backup outside the project, and set:

- `ALKING_KEYSTORE_FILE`: absolute path to the keystore
- `ALKING_KEYSTORE_PASSWORD`, `ALKING_KEY_ALIAS`, `ALKING_KEY_PASSWORD`

Then run `./gradlew bundleRelease` for Google Play or `./gradlew assembleRelease` for an APK. Without these variables the release build is unsigned.

> **Updates need the same signing key.** Android refuses an update signed with another key, so build every GitHub release on the machine (or with the keystore) that signed the first one, and raise `versionCode` and `versionName` each time.

Every pull request runs type checks, tests, and an Android debug build through `.github/workflows/ci.yml`.

---

## 10. Permissions

Declared in `android/app/src/main/AndroidManifest.xml` (and `native/android/AndroidManifest.permissions.xml`):

| Permission | Purpose |
| :--- | :--- |
| `FOREGROUND_SERVICE` & `FOREGROUND_SERVICE_MEDIA_PROJECTION` | Required by Android to keep screen projection alive reliably in a visible foreground service |
| `FOREGROUND_SERVICE_MICROPHONE` & `RECORD_AUDIO` | Requested explicitly when microphone or device-audio recording is enabled; gracefully falls back to video-only capture if denied |
| `WRITE_EXTERNAL_STORAGE` (Android 9 and older only) | Saves gallery copies; newer versions need no storage permission |
| `REQUEST_INSTALL_PACKAGES` | Installs updates the user accepts. Google Play does not allow self-updating apps, so remove it and the updater for a Play build |
| `CAMERA` & `FOREGROUND_SERVICE_CAMERA` | Shows the camera bubble; requested only when the user turns it on |
| `FOREGROUND_SERVICE_SPECIAL_USE` | Keeps the floating icon available while the user has it turned on, and finishes video edits in the background |
| `WAKE_LOCK` | Keeps the processor on while a video is processed with the screen off |
| `SYSTEM_ALERT_WINDOW` | Shows the floating control panel and the camera bubble; requested only when the user turns them on |
| `POST_NOTIFICATIONS` | Displays active recording status and Pause / Resume / Stop actions in Android's notification shade (Android 13+) |
| `INTERNET` | Standard Capacitor WebView local-host bridge allowance |

---

## 11. Audio Capabilities

| Platform / Engine | Microphone | Internal System Audio | Notes |
| :--- | :--- | :--- | :--- |
| **Android (`MediaProjection`)** | Supported (with explicit runtime permission + fallback) | Supported on Android 10+ (`ScreenCaptureEncoder`) | Can be mixed with the microphone. Apps that block playback capture stay silent |
| **Desktop Web (`getDisplayMedia`)** | Supported (mixed via `AudioContext`) | Browser / OS dependent | Requires user selection of tab/system audio in the browser consent dialog |
| **Mobile Browser** | Unsupported for screen recording | Unsupported | Mobile browsers block cross-app screen capture; native Capacitor APK is required |
| **iOS (`native/ios/`)** | Reference source only | Reference source only | Out of scope for Phase 2.1.2 verification |

---

## 12. Security & Privacy

- **Explicit Consent Only**: Every capture requires an active system consent dialog (`MediaProjection` on Android, `getDisplayMedia` on Web). No hidden or silent capture is possible.
- **Strict Recording Path Validation (`RecordingPathValidator`)**: Android native file lookup, playback resolution, sharing, and deletion reject traversal (`..`), URL-encoded separators/dots, symlinks (`Os.lstat` / `OsConstants.S_ISLNK`), and paths outside canonical recordings storage — compatible down to Android API 23 (`minSdk 23`) without `java.nio.file.Files` (`API 26+`).
- **Safe Playback & Sharing**: Native recordings use Android `FileProvider` URIs for sharing and `Capacitor.convertFileSrc` (via `resolveNativePlaybackUri`) for WebView playback while blocking unsafe URI schemes (`javascript:`, `vbscript:`, `data:text/html`).
- **Sanitized Error Reporting**: `mapRecorderError()` strips stack traces and internal filesystem paths before surfacing messages to UI or logs.
- **Local-First Storage**: Recordings are stored strictly on-device (`AlkingRecordings/` on Android, IndexedDB on Web) with zero automatic cloud uploads by the app, and Android backup is disabled. Gallery copies (`Movies/Alking Screen`) are visible to other apps, so a backup app such as Google Photos may upload them if the user enabled that.

---

## 13. Strict No-Music Policy

`src/policy/audioPolicy.ts` enforces a fail-closed No-Music Policy across schemas, API validation, and backend queues (`EN`, `DE`, and `AR` normalization plus depth/circularity guards):

- **Excluded**: Music generation, background songs, tracks, beat-sync, instrumental backing, and music-editing workflows.
- **Allowed**: Voice narration, microphone recording, dubbing, speech transcription, subtitles, silence trimming, and non-musical sound effects.

---

## 14. Known Limitations

- **Android Internal Audio**: Needs Android 10+, and apps can opt out of playback capture (calls and protected media stay silent).
- **Editing**: Android only. All edits except trimming re-encode the video. Recording is not possible while a video is processed. A hidden area stays fixed for the whole clip.
- **Rotation**: One video has one shape. With the automatic shape on Android 10+, a recording that began upright continues in a second, sideways video the first time the screen turns; later turns add black bars. On older versions choose the shape first, or crop afterwards.
- **Heavy Games**: While a recording runs only its bitrate can be lowered, not its size or frame rate. If a phone has no power left beside the game, the game will still slow down.
- **Crash Safety**: Android 10 and newer only; older versions use `MediaRecorder`, whose unfinished files cannot be repaired.
- **Captions**: Slower on older phones, and less accurate for Arabic dialects and noisy sound. Always check the text.
- **Overlays**: Drawings and the camera bubble are drawn on the screen, so they appear in the recording. On Android 6, which cannot pause, the floating icon stays visible too.
- **Not Yet Verified on a Phone**: Crash recovery, pausing with the new encoder, sound levels, noise reduction, the camera bubble, captions, and in-app updates have been built and unit-tested, but still need checks on real devices.
- **Trimming**: Android only. Cuts start at the nearest earlier key frame (about one second).
- **Physical Device & Toolchain Dependency**: Compiling `./gradlew assembleDebug` and testing hardware `MediaCodec` / `MediaProjection` behavior require a workstation with JDK 21, Android SDK 35, and a physical Android device.
- **Mobile Browsers**: Safari/Chrome on Android and iOS cannot record other apps via Web APIs.
- **Backend Job Queue**: `server/jobs/queue.ts` persists state to a single-node local JSON snapshot and is not a distributed worker queue; cloud Gemini execution remains inactive (`available: false`).
- **iOS Target**: Native iOS sources (`native/ios/*`) are preserved untouched and out of scope for this phase.

---

## 15. Roadmap

- **Phase 1.2 (Complete)**: Architecture stabilization, strict No-Music Policy, IndexedDB v2 schema, hardened Express queue, and native safety hardening.
- **Phase 2 / 2.1 / 2.1.2 (Complete)**: Android `MediaProjection` hardening, Capacitor Android integration, API 23–25 path validation compatibility, dev server stabilization, refreshed dark-first UI/UX, and updated documentation.
- **v1.1.0 (Complete)**: Brand logo and icons, gallery copies, device audio, trimming, Quick Settings tile, and a round of recording fixes.
- **v1.2.0 (Complete)**: Floating controls, drawing, shake or lock to stop, camera bubble, compress / merge / hide / GIF, trash, library lock, in-app updates, on-device captions, and CI.
- **v1.4.0 (Current version)**: Heavy-games setup, encoder check with fallback sizes, storage writing on its own thread, lower bitrate under load or heat, automatic sideways second video, and notices for a taken microphone and battery limits.
- **v1.3.0**: Crash-safe recording, translated error messages, background editing, quick setup, sound levels, multi-select, speed, cut-out, crop, text and arrows, voice-over, and a welcome screen.
- **Upcoming**: Validation on physical Android devices across API 23–35.

---

## 16. Branding & App Icon

The Alking Screen brand logo is stored in `assets/logo-source.png` (1254×1254: emblem + wordmark "Alking Screen · Record · Edit · Create"). The launcher icon uses the emblem from that logo (record screen + film strip + play button + scissors on a deep navy background).

<p align="center">
  <img src="assets/logo-source.png" alt="Alking Screen full logo" width="340" />
  &nbsp;&nbsp;
  <img src="assets/icon-master-1024.png" alt="Alking Screen master icon" width="150" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Obsidian-%2306070B-06070B?style=for-the-badge&labelColor=06070B" alt="Obsidian #06070B" />
  <img src="https://img.shields.io/badge/Amber-%23E5A93C-E5A93C?style=for-the-badge&labelColor=06070B" alt="Amber #E5A93C" />
  <img src="https://img.shields.io/badge/Record%20Red-%23E5484D-E5484D?style=for-the-badge&labelColor=06070B" alt="Record Red #E5484D" />
  <img src="https://img.shields.io/badge/Icon%20Background-%2302050F-02050F?style=for-the-badge&labelColor=06070B" alt="Icon background #02050F" />
</p>

- **Master icon**: `assets/icon-master-1024.png` (1024×1024)
- **Android launcher icons**: `android/app/src/main/res/mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}/`
  - `ic_launcher.png` — 48 / 72 / 96 / 144 / 192 px (legacy square)
  - `ic_launcher_round.png` — 48 / 72 / 96 / 144 / 192 px (legacy round)
  - `ic_launcher_foreground.png` — 108 / 162 / 216 / 324 / 432 px (adaptive foreground; the emblem stays inside the 66dp safe zone, background `#02050F` from `res/values/ic_launcher_background.xml`)
  - Adaptive descriptors: `mipmap-anydpi-v26/ic_launcher.xml` and `ic_launcher_round.xml` (Android 8+)
- **Splash screens**: `res/drawable*/splash.png` (portrait and landscape) show the full logo on a dark gradient derived from the logo.
- **Web icons / favicons**: `public/favicon.ico`, `favicon.png`, `favicon-32.png`, `apple-touch-icon.png`, `icon-192.png`, `icon-512.png` (linked from `index.html`).

To regenerate every size after editing `assets/logo-source.png`:

```bash
python scripts/generate-icons.py
```

This requires Python 3 with Pillow and NumPy. Then rebuild the web bundle and the Android app (`npm run build`, `npx cap sync android`, `./gradlew assembleDebug`).

---

## 17. Project Notes & Licensing

- **Repository License**: Released under the MIT License. See the `LICENSE` file in the repository root. All source code and assets belong to **Alkinggame STUDIO**.
- **Commit / Branch Hygiene**: Keep `.env`, `node_modules/`, `dist/`, `.alking-data/`, `.alking-tmp/`, and Android build artifacts untracked via `.gitignore`.

---

<p align="center">
  <sub>Alking Screen · Developed by <strong>Rashid</strong> · <strong>Alkinggame STUDIO</strong><br />Record · Edit · Create · Released under the MIT License</sub>
</p>
