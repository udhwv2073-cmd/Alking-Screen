# Alking Screen Recorder + Alking AI Studio (Phase 1.2 Foundation)

Dedicated screen recording application with a hardened backend, non-destructive project storage foundation, and native Android/iOS integration sources by **Alking.ai**.

## Core Capabilities

- **Dedicated Screen Recorder UI**: `Record`, `Recordings`, and `Settings` tabs with consent-based local recording, playback modal, download, share, and delete.
- **Localization & RTL**: Full **English (`en`)**, **German (`de`)**, and **Arabic (`ar`)** translations with automatic `dir="rtl"` for Arabic.
- **Express Backend Foundation (`server.ts`, `server/`)**:
  - `GET /api/health`
  - `GET /api/capabilities`
  - `GET /api/jobs`
  - `POST /api/jobs`
  - `GET /api/jobs/:id`
  - `POST /api/jobs/:id/cancel`
  - `POST /api/jobs/:id/retry`
- **Strict No-Music Policy (`src/policy/audioPolicy.ts`)**: Excludes music, song, and beat-sync capabilities across schemas, API validation, job queue, and AI gateway (English, German, Arabic, encoded/escaped strings, fail-closed depth/circularity). Speech, voice recording, narration, dubbing, transcription, subtitles, silence detection, and non-musical SFX remain allowed.
- **Non-Destructive Studio Foundation (`src/studio/`)**:
  - Strict runtime schema validation (plain-object prototype checks, recursive param validation, finite/positive transforms, track-to-asset compatibility, recomputed duration consistency).
  - IndexedDB v2 schema preserving legacy recording stores (`alking_camera_recordings_db`: `recordings_meta`, `recordings_blobs`) alongside new studio stores.
  - Per-project serialized debounced autosave with stale-version protection and flush-on-unmount.
  - Pure testable background job polling controller (`src/studio/jobPolling.ts`).

## Job Queue Retry Policy

`server/jobs/queue.ts` implements a single-process background queue with explicit retry semantics:

- `maxRetries` (clamped `0..3`) is the maximum number of **additional** automatic execution attempts after the initial attempt (total automatic attempts = `1 + maxRetries`).
- `attempts` tracks the exact number of execution attempts started.
- Failed jobs (handler errors or timeouts) auto-retry only while `attempts <= maxRetries` and the server is not shutting down.
- Cancelled jobs **never** retry automatically.
- Per-job execution locking (`activeJobIds`) prevents overlapping executions of the same job ID during automatic or manual retries.
- Temporary directory creation and cleanup execute inside protected `try/catch/finally` guards so failures cannot leak `activeCount` or locks.

> Note: The job queue uses a local JSON snapshot for single-node development and is not a distributed queue (Redis/BullMQ/Cloud Tasks). Live Gemini cloud execution remains deferred in Phase 1 (`available: false`).

## Development & Verification

```bash
npm ci --legacy-peer-deps  # reproducible install matching current vite@8 / esbuild@0.25 lockfile
npm run dev                # Express + Vite middleware dev server on http://localhost:3000
npm test                   # recursive *.test.ts discovery via scripts/run-tests.mjs
npx tsc --noEmit           # TypeScript type check
npm run build              # production Vite bundle into dist/
```

Copy `.env.example` to `.env` for local configuration. Never commit secrets.

## Native Platform Sources (`native/`)

- **Android (`native/android/`)**: `MediaProjection` + `ScreenRecordForegroundService`, strict canonical recording path validation, bounded `stopRecording()` finalization, and `FileProvider` configuration (`AndroidManifest.permissions.xml` + `file_paths.xml`).
- **iOS (`native/ios/`)**: `ReplayKit` + `BroadcastUploadExtension/SampleHandler.swift` with serial `writerQueue`, bounded 5-second `finishWriting` timeout, disk-full/writer failure cleanup, and connected resolution/FPS settings.

See [`docs/SCREEN_RECORDER_ARCHITECTURE.md`](docs/SCREEN_RECORDER_ARCHITECTURE.md) for Capacitor setup and physical-device verification procedures. Android and iOS builds require Android Studio / Xcode on a native workstation.

## Repository Hygiene

Temporary/runtime artifacts are excluded via `.gitignore`:
- `node_modules/`, `dist/`, `build/`, `coverage/`
- `.playwright-cli/`, `.aistudio/`, `.alking-tmp/`, `.alking-data/`
- `.env*` (except `.env.example`), `*.log`
