import type {
  AudioSourceKind,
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
    activeState?: ScreenRecorderState;
    elapsedMs?: number;
    recordedBytes?: number;
  }>;
  requestMicrophonePermission(): Promise<{ granted: boolean }>;
  startRecording(options: ScreenRecorderSettings): Promise<{ started: boolean }>;
  pauseRecording(): Promise<{ paused: boolean }>;
  resumeRecording(): Promise<{ resumed: boolean }>;
  stopRecording(): Promise<{ file: NativeRecordingFile | null }>;
  listRecordings(): Promise<{ files: NativeRecordingFile[] }>;
  deleteRecording(options: { id: string }): Promise<{ deleted: boolean }>;
  shareRecording(options: { id: string }): Promise<{ shared: boolean }>;
  addListener?(
    eventName: 'stateChange',
    listener: (payload: {
      state: ScreenRecorderState;
      elapsedMs: number;
      recordedBytes: number;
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
  const trimmed = nativeUri.trim();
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
