# Alking Screen Recorder — Architecture & Run Guide

The project has been converted into a **dedicated mobile screen recorder** with all camera screens, photo capture controls, and AI camera features removed.

## 1. Current Platform & Bridge Strategy
- **Web App Layer**: React 19 + TypeScript + Vite 8 + Tailwind CSS v4.
- **Native Wrapper**: Capacitor (`capacitor.config.ts`) wrapping the compiled `dist/` bundle.
- **Real Engines**:
  - **Android (`native/android/`)**: `MediaProjection` + `ScreenRecordForegroundService` (foreground service notification with Pause/Resume/Stop actions, rotation listener, resolution scaling, low-storage guard, `MediaMetadataRetriever` thumbnails, `FileProvider` sharing).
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
npx --yes tsx --test src/recorder/config.test.ts src/recorder/stateMachine.test.ts src/i18n/translations.test.ts
```

## 3. Build & Run on Android (Physical Device Required)
1. On a workstation with Node.js and Android Studio:
   ```bash
   npm install @capacitor/core @capacitor/android
   npm install -D @capacitor/cli
   npm run build
   npx cap add android
   ```
2. Copy `native/android/*.kt` into `android/app/src/main/java/com/alking/cameraai/recorder/`.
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
- [ ] Android `AudioPlaybackCaptureConfiguration` internal-audio pipeline on API 29+ (currently documented; `MediaRecorder` handles mic capture cleanly)
- [ ] Screen rotation mid-recording and mid-session projection stop from system tray / red status bar
- [ ] Low-storage warning and safe finalization
- [ ] Permission denial and consent cancellation recovery
- [ ] iOS Broadcast Extension ~50 MB memory cap under 1080p/60fps
