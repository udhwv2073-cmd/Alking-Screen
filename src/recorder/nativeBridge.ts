import type {
  AudioSourceKind,
  Caption,
  CaptionLanguage,
  EditProgress,
  EditRequest,
  RecorderEngineKind,
  ScreenRecorderSettings,
  ScreenRecorderState,
} from './types';

/**
 * TypeScript contract for the native Capacitor plugin implemented in:
 *  - native/android/AlkingScreenRecorderPlugin.kt (MediaProjection + ForegroundService)
 *  - native/ios/AlkingScreenRecorderPlugin.swift (ReplayKit + Broadcast Upload Extension)
 *
 * No mock bridge is injected at runtime. When running in a standard browser
 * without Capacitor native hosting, detectNativeRecorderBridge() returns
 * detected: false and the app uses WebScreenRecorderEngine honestly.
 */
export interface NativeRecordingFile {
  id: string;
  uri: string;
  title: string;
  durationMs: number;
  sizeBytes: number;
  width: number;
  height: number;
  fps: number;
  mimeType: string;
  hasMicrophone: boolean;
  hasInternalAudio: boolean;
  hasAudioTrack?: boolean;
  audioSource?: AudioSourceKind;
  createdAt: number;
  thumbnailDataUrl?: string;
  savedToGallery?: boolean;
  deletedAt?: number;
}

export interface PluginListenerHandle {
  remove: () => Promise<void>;
}

export interface AlkingScreenRecorderNativePlugin {
  getCapabilities(): Promise<{
    platform: 'android' | 'ios';
    engine: RecorderEngineKind;
    supportsPauseResume: boolean;
    supportsInternalAudio: boolean;
    availableStorageBytes: number | null;
    appVersion?: string;
    supportsNoiseReduction?: boolean;
    /** False while Android may close the app in the background to save power. */
    batteryUnrestricted?: boolean;
    /** Present while a video is processed in the background. */
    edit?: EditProgress;
    activeState?: ScreenRecorderState;
    elapsedMs?: number;
    recordedBytes?: number;
    hasMicrophone?: boolean;
    hasInternalAudio?: boolean;
  }>;
  requestMicrophonePermission(): Promise<{ granted: boolean }>;
  startRecording(options: ScreenRecorderSettings): Promise<{ started: boolean }>;
  pauseRecording(): Promise<{ paused: boolean }>;
  resumeRecording(): Promise<{ resumed: boolean }>;
  stopRecording(): Promise<{ file: NativeRecordingFile | null }>;
  /** `recoveredCount` counts recordings that were cut off by a crash and have just been repaired. */
  listRecordings(): Promise<{ files: NativeRecordingFile[]; recoveredCount?: number }>;
  deleteRecording(options: { id: string }): Promise<{ deleted: boolean }>;
  shareRecording(options: { id: string }): Promise<{ shared: boolean }>;
  // Android only; the iOS reference plugin does not implement these.
  saveSettings?(settings: ScreenRecorderSettings): Promise<void>;
  saveToGallery?(options: { id: string }): Promise<{ saved: boolean }>;
  renameRecording?(options: { id: string; title: string }): Promise<{ title: string }>;
  trimRecording?(options: {
    id: string;
    startMs: number;
    endMs: number;
  }): Promise<{ file: NativeRecordingFile }>;
  listTrash?(): Promise<{ files: NativeRecordingFile[] }>;
  restoreRecording?(options: { id: string }): Promise<{ restored: boolean }>;
  purgeRecording?(options: { id: string }): Promise<{ purged: boolean }>;
  shareRecordings?(options: { ids: string[] }): Promise<{ shared: boolean }>;
  editRecording?(options: EditRequest): Promise<{ file?: NativeRecordingFile }>;
  cancelEdit?(): Promise<void>;
  addListener?(
    eventName: 'editProgress',
    listener: (
      payload: EditProgress & { state: 'running' | 'done' | 'failed' | 'cancelled' },
    ) => void,
  ): Promise<PluginListenerHandle>;
  startVoiceover?(): Promise<void>;
  stopVoiceover?(options: { discard?: boolean }): Promise<{ recorded: boolean }>;
  getCaptions?(options: { id: string }): Promise<{
    captions: Caption[];
    modelReady: boolean;
    modelBytes: number;
  }>;
  saveCaptions?(options: { id: string; captions: Caption[] }): Promise<void>;
  transcribeRecording?(options: {
    id: string;
    language: CaptionLanguage;
  }): Promise<{ captions: Caption[] }>;
  cancelCaptions?(): Promise<void>;
  shareCaptions?(options: { id: string; srt: string }): Promise<void>;
  addListener?(
    eventName: 'captionProgress',
    listener: (payload: { stage: 'download' | 'transcribe'; percent: number }) => void,
  ): Promise<PluginListenerHandle>;
  exportGif?(options: { id: string; startMs: number; endMs: number }): Promise<{ saved: boolean }>;
  installUpdate?(options: {
    url: string;
    sha256: string;
  }): Promise<{ status: 'installing' | 'permission_denied' | 'busy' }>;
  addListener?(
    eventName: 'updateProgress',
    listener: (payload: { percent: number }) => void,
  ): Promise<PluginListenerHandle>;
  requestCameraPermission?(): Promise<{ granted: boolean }>;
  requestOverlayPermission?(): Promise<{ granted: boolean }>;
  /** Opens the app's Android settings page and answers when the user is back. */
  openBatterySettings?(): Promise<{ unrestricted: boolean }>;
  authenticate?(options: { title: string }): Promise<{ available: boolean; success: boolean }>;
  addListener?(
    eventName: 'gallerySaved',
    listener: (payload: { id: string; saved: boolean; appCopyDeleted: boolean }) => void,
  ): Promise<PluginListenerHandle>;
  addListener?(
    eventName: 'stateChange',
    listener: (payload: {
      state: ScreenRecorderState;
      elapsedMs: number;
      recordedBytes: number;
      hasMicrophone?: boolean;
      hasInternalAudio?: boolean;
    }) => void,
  ): Promise<PluginListenerHandle>;
  addListener?(
    eventName: 'recordingComplete',
    listener: (payload: { file: NativeRecordingFile }) => void,
  ): Promise<PluginListenerHandle>;
  addListener?(
    eventName: 'interruption',
    listener: (payload: { reason: string }) => void,
  ): Promise<PluginListenerHandle>;
  addListener?(
    eventName: 'audioWarning',
    listener: (payload: { message: string }) => void,
  ): Promise<PluginListenerHandle>;
  addListener?(
    eventName: 'lowStorage',
    listener: (payload: { availableBytes: number }) => void,
  ): Promise<PluginListenerHandle>;
}

interface CapacitorWindowLike {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    getPlatform?: () => string;
    convertFileSrc?: (filePath: string) => string;
    Plugins?: {
      AlkingScreenRecorder?: AlkingScreenRecorderNativePlugin;
    };
  };
}

export interface NativeBridgeProbeResult {
  detected: boolean;
  platform: 'android' | 'ios' | 'web';
  engine?: RecorderEngineKind;
  plugin: AlkingScreenRecorderNativePlugin | null;
}

export function detectNativeRecorderBridge(): NativeBridgeProbeResult {
  if (typeof window === 'undefined') {
    return { detected: false, platform: 'web', plugin: null };
  }
  const cap = (window as unknown as CapacitorWindowLike).Capacitor;
  const plugin = cap?.Plugins?.AlkingScreenRecorder ?? null;
  const isNative = Boolean(cap?.isNativePlatform?.());
  const rawPlatform = cap?.getPlatform?.();

  if (isNative && plugin && (rawPlatform === 'android' || rawPlatform === 'ios')) {
    return {
      detected: true,
      platform: rawPlatform,
      engine:
        rawPlatform === 'android'
          ? 'android_media_projection'
          : 'ios_replaykit',
      plugin,
    };
  }

  return { detected: false, platform: 'web', plugin: null };
}

/**
 * Converts a local native URI (`file://`, `content://`, or local filesystem path)
 * into a WebView-compatible URL using `Capacitor.convertFileSrc` without
 * altering web `blob:`/`http:`/`https:` URLs or double-converting Capacitor URLs.
 * Keeps original `nativeUri` untouched for filesystem share/delete operations.
 */
export function resolveNativePlaybackUri(
  nativeUri: string | null | undefined,
  capacitorOverride?: CapacitorWindowLike['Capacitor'],
): string | null {
  if (typeof nativeUri !== 'string') return null;
  // Android's File.toURI() emits `file:/path`; convertFileSrc only understands `file:///path`.
  const trimmed = nativeUri.trim().replace(/^file:\/(?!\/)/i, 'file:///');
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();

  // Reject unsafe script schemes.
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('data:text/html')
  ) {
    return null;
  }

  // Never alter web Blob URLs or already-converted/compatible HTTP(S) URLs.
  if (
    lower.startsWith('blob:') ||
    lower.startsWith('https://') ||
    lower.startsWith('http://') ||
    lower.startsWith('capacitor://') ||
    trimmed.includes('/_capacitor_file_') ||
    trimmed.includes('/_capacitor_content_')
  ) {
    return trimmed;
  }

  const isLocalNativeScheme =
    lower.startsWith('file://') ||
    lower.startsWith('content://') ||
    trimmed.startsWith('/');
  if (!isLocalNativeScheme) {
    return null;
  }

  const cap =
    capacitorOverride ??
    (typeof window !== 'undefined'
      ? (window as unknown as CapacitorWindowLike).Capacitor
      : undefined);

  if (typeof cap?.convertFileSrc === 'function') {
    try {
      const converted = cap.convertFileSrc(trimmed);
      if (typeof converted === 'string' && converted.trim().length > 0) {
        return converted.trim();
      }
      return null;
    } catch {
      return null;
    }
  }

  // Do not pass raw file:// into WebView when convertFileSrc is unavailable.
  return null;
}
