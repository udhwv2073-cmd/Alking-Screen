/**
 * Contracts for the dedicated Alking Screen Recorder module.
 * Kept strictly separate from src/camera/* so camera and screen capture
 * engines evolve independently and map cleanly to native Android/iOS bridges.
 */

export type ScreenRecorderState =
  | 'idle'
  | 'countdown'
  | 'requesting_consent'
  | 'recording'
  | 'paused'
  | 'stopping'
  | 'saving'
  | 'error';

export type VideoQualityPreset = 'standard' | 'high' | 'ultra';

export type RecordingResolution = '720p' | '1080p' | '1440p' | 'auto';

export type RecordingFps = 24 | 30 | 60;

export type CountdownSeconds = 0 | 3 | 5 | 10;

/** 0 means no limit. */
export type MaxDurationMinutes = 0 | 5 | 15 | 30 | 60;

export type RecordingSort = 'newest' | 'oldest' | 'largest' | 'name';

export interface ScreenRecorderSettings {
  resolution: RecordingResolution;
  fps: RecordingFps;
  quality: VideoQualityPreset;
  countdownSeconds: CountdownSeconds;
  includeMicrophone: boolean;
  includeInternalAudio: boolean;
  maxDurationMinutes: MaxDurationMinutes;
  /** Android only: copy finished recordings to the public gallery. */
  saveToGallery: boolean;
  /** Android only: when false, the app copy is deleted once the gallery copy is complete. */
  keepAppCopy: boolean;
  /** Android only: ways to control a recording outside the app, and a lock for the library. */
  stopOnShake: boolean;
  stopOnScreenOff: boolean;
  floatingControls: boolean;
  cameraBubble: boolean;
  lockLibrary: boolean;
}

export type RecorderEngineKind = 'web_display_media' | 'android_media_projection' | 'ios_replaykit';

export type AudioSourceKind = 'none' | 'microphone' | 'internal' | 'both' | 'unknown';

export type RecorderErrorCode =
  | 'not_supported'
  | 'insecure_context'
  | 'consent_cancelled'
  | 'permission_denied'
  | 'mic_permission_denied'
  | 'encoder_error'
  | 'storage_quota_exceeded'
  | 'low_storage'
  | 'stop_in_progress'
  | 'recording_finalize_failed'
  | 'invalid_recording_id'
  | 'delete_failed'
  | 'share_failed'
  | 'interrupted'
  | 'unknown';

export interface RecorderError {
  code: RecorderErrorCode;
  message: string;
  rawName?: string;
}

export interface ScreenRecorderCapabilities {
  engine: RecorderEngineKind;
  nativeBridgeDetected: boolean;
  platform: 'web' | 'android' | 'ios';
  isMobileBrowser: boolean;
  isSecureContext: boolean;
  supportsScreenCapture: boolean;
  supportsFullDeviceCapture: boolean;
  supportsPauseResume: boolean;
  supportsMicrophone: boolean;
  supportsInternalAudio: boolean;
  internalAudioCaveat: 'native_os_policy' | 'browser_tab_or_system' | 'unsupported';
  supportsLocalStorage: boolean;
  supportsWebShareFiles: boolean;
  preferredMimeType: string | null;
  estimatedFreeBytes: number | null;
  estimatedTotalBytes: number | null;
  lowStorageWarning: boolean;
}

export interface RecordingMetadata {
  id: string;
  title: string;
  createdAt: number;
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
  orientation: 'portrait' | 'landscape';
  engine: RecorderEngineKind;
  thumbnailDataUrl?: string;
  nativeUri?: string;
  savedToGallery?: boolean;
  /** Set while the recording is in the trash. */
  deletedAt?: number;
}

/** Fractions of the displayed frame, measured from its top left. */
export interface HiddenRegion {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Caption {
  startMs: number;
  endMs: number;
  text: string;
}

/** Empty means the model detects the language. */
export type CaptionLanguage = 'ar' | 'de' | 'en' | '';

export interface CaptionApi {
  progress: { stage: 'download' | 'transcribe'; percent: number } | null;
  load: (
    id: string,
  ) => Promise<{ captions: Caption[]; modelReady: boolean; modelBytes: number }>;
  transcribe: (id: string, language: CaptionLanguage) => Promise<Caption[]>;
  cancel: () => void;
  save: (id: string, captions: Caption[]) => Promise<void>;
  share: (id: string, captions: Caption[]) => Promise<void>;
}

export interface EditRequest {
  ids: string[];
  title: string;
  /** Target size of the shorter side; set together with `bitrate` to compress. */
  shortSide?: number;
  bitrate?: number;
  region?: HiddenRegion;
  captions?: Caption[];
}

export interface ActiveRecordingResult {
  blob: Blob;
  width: number;
  height: number;
  fps: number;
  mimeType: string;
  hasMicrophone: boolean;
  hasInternalAudio: boolean;
  durationMs: number;
}

export interface RecorderLifecycleEvent {
  id: string;
  timestamp: string;
  type: 'state' | 'permission' | 'audio' | 'storage' | 'interruption' | 'error';
  message: string;
}

export interface RecordingStartCallbacks {
  /** Awaited after consent and before capture starts; rejecting releases all streams. */
  beforeRecord?: () => Promise<void>;
  onChunkSize: (totalBytes: number) => void;
  onInterrupted: (reason: string) => void;
  onMicWarning: (message: string) => void;
  onAudioStatus: (hasMic: boolean, hasInternal: boolean) => void;
  onStreamStarted: (info: {
    stream: MediaStream;
    width: number;
    height: number;
    fps: number;
  }) => void;
}
