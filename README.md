<p align="center">
  <img src="assets/logo-source.png" alt="Alking Screen — Record · Edit · Create" width="420" />
</p>

# Alking Screen

Consent-based mobile and desktop screen recorder by **Alking.ai** (`com.alking.cameraai`), built with React 19, TypeScript, Vite 8, Tailwind CSS v4, Capacitor 7 Android integration, and a hardened Express backend foundation.

**Current release:** `v1.1.0` (`versionCode 2`) — new brand logo, launcher icons, splash screens, and web favicons. See [Branding & App Icon](#16-branding--app-icon).

---

## 1. Project Overview

**Alking Screen** captures screen video locally after explicit operating-system consent, manages recordings directly on the device, and enforces strict security, truthfulness, and privacy guarantees:

- **Native Android Capture (`android/`, `native/android/`)**: Uses Android `MediaProjection` + `ScreenRecordForegroundService` with foreground notification controls (`Pause`, `Resume`, `Stop`), temporary `.part` -> atomic `.mp4` finalization, `MediaMetadataRetriever` thumbnails, and `FileProvider` sharing.
- **Desktop Web Capture (`src/recorder/webScreenRecorderEngine.ts`)**: Uses standard `navigator.mediaDevices.getDisplayMedia`, `MediaRecorder`, optional Web Audio microphone mixing, and local IndexedDB (`alking_camera_recordings_db`) persistence.
- **Truthful Capability Reporting**: Never fakes native capture inside mobile browsers and never advertises Android internal device audio while disabled.
- **Brand Identity (`assets/`, `scripts/generate-icons.py`)**: Official emblem-style logo (record screen, film strip, play button, scissors), adaptive + legacy Android launcher icons, brand splash screens, and web favicons generated from one source file.
- **Stage Status**: Phase 2.1.2 plus `v1.1.0` brand refresh (Android API 23–25 path-validation compatibility, dev server stabilization, UI/UX refresh, new app icon, and documentation). Video editing / AI Studio workflows (Phase 3) are intentionally deferred.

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
  - Local playback modal (`RecordingsPlaybackModal`), native/Web Share (`Share`), local browser download (`Download`), and 2-step deletion confirmation
  - Explicit loading skeleton, empty-library CTA, error alert with retry, and storage-usage totals
- **Internationalization & RTL**: Complete **English (`en`)**, **German (`de`)**, and **Arabic (`ar`)** UI translations with automatic document `dir="rtl"` and `lang` synchronization.
- **Session Diagnostics & Privacy Guarantees**: Live recorder lifecycle log, capability matrix, low-storage warnings (`< 150 MB`), and zero silent uploads.

---

## 3. Tech Stack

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

2. Build the debug APK using Gradle (current version: `versionName "1.1.0"`, `versionCode 2` in `android/app/build.gradle`):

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

## 10. Permissions

Declared in `android/app/src/main/AndroidManifest.xml` (and `native/android/AndroidManifest.permissions.xml`):

| Permission | Purpose |
| :--- | :--- |
| `FOREGROUND_SERVICE` & `FOREGROUND_SERVICE_MEDIA_PROJECTION` | Required by Android to keep screen projection alive reliably in a visible foreground service |
| `FOREGROUND_SERVICE_MICROPHONE` & `RECORD_AUDIO` | Requested explicitly when microphone recording is enabled; gracefully falls back to video-only capture if denied |
| `POST_NOTIFICATIONS` | Displays active recording status and Pause / Resume / Stop actions in Android's notification shade (Android 13+) |
| `INTERNET` | Standard Capacitor WebView local-host bridge allowance |

---

## 11. Audio Capabilities

| Platform / Engine | Microphone | Internal System Audio | Notes |
| :--- | :--- | :--- | :--- |
| **Android (`MediaProjection`)** | Supported (with explicit runtime permission + fallback) | **Unavailable / Disabled** | Truthfully reported as unsupported in `getCapabilities()` (`supportsInternalAudio: false`) and disabled in Settings |
| **Desktop Web (`getDisplayMedia`)** | Supported (mixed via `AudioContext`) | Browser / OS dependent | Requires user selection of tab/system audio in the browser consent dialog |
| **Mobile Browser** | Unsupported for screen recording | Unsupported | Mobile browsers block cross-app screen capture; native Capacitor APK is required |
| **iOS (`native/ios/`)** | Reference source only | Reference source only | Out of scope for Phase 2.1.2 verification |

---

## 12. Security & Privacy

- **Explicit Consent Only**: Every capture requires an active system consent dialog (`MediaProjection` on Android, `getDisplayMedia` on Web). No hidden or silent capture is possible.
- **Strict Recording Path Validation (`RecordingPathValidator`)**: Android native file lookup, playback resolution, sharing, and deletion reject traversal (`..`), URL-encoded separators/dots, symlinks (`Os.lstat` / `OsConstants.S_ISLNK`), and paths outside canonical recordings storage — compatible down to Android API 23 (`minSdk 23`) without `java.nio.file.Files` (`API 26+`).
- **Safe Playback & Sharing**: Native recordings use Android `FileProvider` URIs for sharing and `Capacitor.convertFileSrc` (via `resolveNativePlaybackUri`) for WebView playback while blocking unsafe URI schemes (`javascript:`, `vbscript:`, `data:text/html`).
- **Sanitized Error Reporting**: `mapRecorderError()` strips stack traces and internal filesystem paths before surfacing messages to UI or logs.
- **Local-First Storage**: Recordings are stored strictly on-device (`AlkingRecordings/` on Android, IndexedDB on Web) with zero automatic cloud uploads.

---

## 13. Strict No-Music Policy

`src/policy/audioPolicy.ts` enforces a fail-closed No-Music Policy across schemas, API validation, and backend queues (`EN`, `DE`, and `AR` normalization plus depth/circularity guards):

- **Excluded**: Music generation, background songs, tracks, beat-sync, instrumental backing, and music-editing workflows.
- **Allowed**: Voice narration, microphone recording, dubbing, speech transcription, subtitles, silence trimming, and non-musical sound effects.

---

## 14. Known Limitations

- **Android Internal Audio**: Not implemented in `ScreenRecordForegroundService.kt` (`AudioPlaybackCaptureConfiguration` is deferred); truthfully disabled in the UI.
- **Physical Device & Toolchain Dependency**: Compiling `./gradlew assembleDebug` and testing hardware `MediaCodec` / `MediaProjection` behavior require a workstation with JDK 21, Android SDK 35, and a physical Android device.
- **Mobile Browsers**: Safari/Chrome on Android and iOS cannot record other apps via Web APIs.
- **Backend Job Queue**: `server/jobs/queue.ts` persists state to a single-node local JSON snapshot and is not a distributed worker queue; cloud Gemini execution remains inactive (`available: false`).
- **iOS Target**: Native iOS sources (`native/ios/*`) are preserved untouched and out of scope for this phase.

---

## 15. Roadmap

- **Phase 1.2 (Complete)**: Architecture stabilization, strict No-Music Policy, IndexedDB v2 schema, hardened Express queue, and native safety hardening.
- **Phase 2 / 2.1 / 2.1.2 (Complete)**: Android `MediaProjection` hardening, Capacitor Android integration, API 23–25 path validation compatibility, dev server stabilization, refreshed dark-first UI/UX, and updated documentation.
- **v1.1.0 (Current release)**: New brand logo, adaptive + legacy Android launcher icons in all densities, brand splash screens, web favicons, and rebuilt debug APK.
- **Upcoming**: Physical Android device validation across API 23–35, optional Android API 29+ internal audio evaluation, and subsequent Phase 3 speech/caption workflow exploration under the No-Music Policy.

---

## 16. Branding & App Icon

The Alking Screen brand logo is stored in `assets/logo-source.png` (1254×1254: emblem + wordmark "Alking Screen · Record · Edit · Create"). The launcher icon uses the emblem from that logo (record screen + film strip + play button + scissors on a deep navy background).

<img src="assets/logo-source.png" alt="Alking Screen logo" width="360" />

![Alking Screen icon](assets/icon-master-1024.png)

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

- **Repository License**: Released under the MIT License. See the `LICENSE` file in the repository root. All source code and assets belong to **Alking.ai**.
- **Commit / Branch Hygiene**: Keep `.env`, `node_modules/`, `dist/`, `.alking-data/`, `.alking-tmp/`, and Android build artifacts untracked via `.gitignore`.
