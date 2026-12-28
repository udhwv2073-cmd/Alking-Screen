/**
 * Capacitor configuration for wrapping the existing React + TypeScript + Vite
 * build into native Android (MediaProjection) and iOS (ReplayKit) shells.
 *
 * Kept dependency-free so the web build stays clean until Capacitor CLI is
 * installed on a workstation with Android Studio / Xcode.
 */
const capacitorConfig = {
  appId: 'com.alking.cameraai',
  appName: 'Alking Camera AI',
  webDir: 'dist',
  bundledWebRuntime: false,
  server: {
    androidScheme: 'https',
    iosScheme: 'https',
  },
  plugins: {
    AlkingScreenRecorder: {
      androidForegroundNotificationTitle: 'Alking Screen Recorder',
      androidForegroundNotificationChannel: 'alking_screen_recording',
      iosAppGroupIdentifier: 'group.com.alking.cameraai.recorder',
      iosBroadcastExtensionBundleId: 'com.alking.cameraai.BroadcastUploadExtension',
    },
  },
};

export default capacitorConfig;
