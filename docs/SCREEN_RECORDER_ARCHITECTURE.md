# Alking Screen Recorder — Architecture & Run Guide

Developed by **Rashid** · **Alkinggame STUDIO**

The project has been converted into a **dedicated mobile screen recorder** with all camera screens, photo capture controls, and AI camera features removed.

## 1. Current Platform & Bridge Strategy
- **Web App Layer**: React 19 + TypeScript + Vite 8 + Tailwind CSS v4.
- **Native Wrapper**: Capacitor (`capacitor.config.ts`) wrapping the compiled `dist/` bundle.
- **Real Engines**:
  - **Android (`native/android/`)**: `MediaProjection` + `ScreenRecordForegroundService` (foreground service notification with Pause/Resume/Stop actions, rotation listener, resolution scaling, low-storage guard, `MediaMetadataRetriever` thumbnails, `FileProvider` sharing). Supporting files:
    - `ScreenCaptureEncoder.kt`: H.264 + AAC encoder for every session on Android 10+ (device audio, microphone, both, or none); `MediaRecorder` handles older versions and is the fallback. `switchTo()` continues in a second file when the screen turns sideways.
    - `CapturePlan.kt`: reads the H.264 encoder's limits, lists the sizes to try from the chosen one down to 960 px, and decides when a running recording is overloaded.
    - `QueuedMp4Writer.kt`: writes samples on its own thread, so slow storage does not hold up the encoders. It waits when full and never drops samples.
    - `CrashSafeMp4.kt`: MP4 writer that notes each sample in a `.mp4.idx` journal. `recoverInterruptedRecordings()` finishes `.mp4.part` files from that journal when the library is listed.
    - `EditWork.kt`: runs one long edit or transcription at a time in a foreground service, with progress and cancel; also records voice-overs.
    - `EditOverlays.kt`: draws text and arrows into the video.
    - `FloatingPanel.kt`, `OverlayWindows.kt`: `FloatingPanelService` owns the floating icon, control panel, and drawing layer. It only sends commands to `ScreenRecordForegroundService` and mirrors its state.
    - `SessionControls.kt`, `CameraBubble.kt`: shake or lock to stop, and the camera preview.
    - `QuickRecord.kt`: Quick Settings tile, and the consent screen shared with the floating panel.
    - `RecordingGallery.kt`, `RecorderStore.kt`: public gallery copies, titles, audio source, and trash dates.
    - `RecordingTrimmer.kt`, `RecordingEditor.kt`, `GifEncoder.kt`: lossless trim; Media3 compress, merge, and hide; GIF export.
    - `SpeechCaptions.kt`, `CaptionOverlay.kt`: on-device speech recognition (Silero VAD + Whisper base) and captions drawn into the video.
    - `VerifiedDownload.kt`: the only downloader; every file must match a known SHA-256.
    - `UpdateInstaller.kt`: checks a downloaded GitHub release and opens Android's installer.
  - **iOS (`native/ios/`)**: `ReplayKit` (`RPSystemBroadcastPickerView`) + `BroadcastUploadExtension/SampleHandler.swift` (`AVAssetWriter` streaming directly into a shared App Group container, Darwin start/finish notifications, `AVAssetImageGenerator` thumbnails, low-storage guard). Pause/resume is honestly reported as unsupported on iOS.
  - **Desktop Web (`src/recorder/webScreenRecorderEngine.ts`)**: `getDisplayMedia` + `MediaRecorder` + optional Web Audio microphone mixing + IndexedDB storage with real canvas frame thumbnails. Mobile browsers honestly report that full-device capture requires the native Capacitor shell.

## 2. Run the Web App Locally
```bash
npm install
npm run dev       # http://localhost:3000
npm run lint      # tsc --noEmit
npm run build     # production bundle into dist/
```

Run automated unit tests:
```bash
npm test
```

## 3. Build & Run on Android (Physical Device Required)
1. On a workstation with Node.js and Android Studio:
   ```bash
   npm install @capacitor/core @capacitor/android
   npm install -D @capacitor/cli
   npm run build
   npx cap add android
   ```
2. Copy `native/android/*.kt` into `android/app/src/main/java/com/alking/cameraai/recorder/`. Both folders must stay identical; CI compares them.
3. Merge `native/android/AndroidManifest.permissions.xml` into `android/app/src/main/AndroidManifest.xml`, configure a `FileProvider` path for `AlkingRecordings/`, and register `AlkingScreenRecorderPlugin` in `MainActivity.java`/`MainActivity.kt`.
4. Sync & run:
   ```bash
   npx cap sync android
   npx cap open android
   ```
   Build and install onto a physical Android 10+ phone to verify `MediaProjection` consent, foreground service notification controls, background switching, rotation, and playback.

## 4. Build & Run on iOS (macOS + Xcode + Physical Device Required)
1. On macOS with Xcode:
   ```bash
   npm install @capacitor/core @capacitor/ios
   npm install -D @capacitor/cli
   npm run build
   npx cap add ios
   ```
2. Add `native/ios/AlkingScreenRecorderPlugin.swift` to the `App` target.
3. Add a new **Broadcast Upload Extension** target named `BroadcastUploadExtension` (`com.alking.cameraai.BroadcastUploadExtension`) and replace its `SampleHandler.swift` with `native/ios/BroadcastUploadExtension/SampleHandler.swift`.
4. Enable App Group `group.com.alking.cameraai.recorder` on both targets and merge `native/ios/Info.plist.snippet.xml`.
5. Sync & run on a physical iPhone/iPad (ReplayKit broadcasts cannot run in the iOS Simulator):
   ```bash
   npx cap sync ios
   npx cap open ios
   ```

## 5. Physical-Device Testing Still Required
- [ ] Real full-device capture while switching between apps on Android & iOS
- [ ] Internal audio + microphone A/V sync across long recordings
- [ ] Android device-audio recording on API 29+, including pause and resume
- [ ] Gallery copies, Quick Settings tile, floating controls, drawing, and camera bubble (portrait and landscape)
- [ ] Compress, merge (with and without sound), hide area, and GIF export
- [ ] Captions in Arabic, German, and English, including speed and memory on a low-end phone
- [ ] In-app update from one signed release to the next
- [ ] Screen rotation mid-recording and mid-session projection stop from system tray / red status bar
- [ ] Low-storage warning and safe finalization
- [ ] Permission denial and consent cancellation recovery
- [ ] iOS Broadcast Extension ~50 MB memory cap under 1080p/60fps
