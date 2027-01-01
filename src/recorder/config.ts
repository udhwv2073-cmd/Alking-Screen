import type {
  FrameRegion,
  RecorderEngineKind,
  RecordingFps,
  RecordingMetadata,
  RecordingResolution,
  RecordingSort,
  ScreenRecorderCapabilities,
  ScreenRecorderSettings,
  VideoQualityPreset,
} from './types';

export const DEFAULT_RECORDER_SETTINGS: ScreenRecorderSettings = {
  resolution: '1080p',
  fps: 30,
  quality: 'high',
  countdownSeconds: 3,
  includeMicrophone: false,
  includeInternalAudio: true,
  maxDurationMinutes: 0,
  saveToGallery: true,
  keepAppCopy: true,
  stopOnShake: false,
  stopOnScreenOff: false,
  floatingControls: false,
  cameraBubble: false,
  lockLibrary: false,
  orientation: 'auto',
  microphoneVolume: 100,
  deviceVolume: 100,
  noiseReduction: true,
};

export const MAX_VOLUME = 200;

export type PresetId = 'heavyGame' | 'game' | 'lesson' | 'small';

/** Only what the preset is about; every other setting stays as the user left it. */
export const RECORDING_PRESETS: Record<PresetId, Partial<ScreenRecorderSettings>> = {
  // About a quarter of the work of `game`, for phones that already struggle with the game itself.
  heavyGame: {
    resolution: '720p',
    fps: 30,
    quality: 'high',
    includeInternalAudio: true,
    includeMicrophone: false,
    orientation: 'landscape',
  },
  game: {
    resolution: '1080p',
    fps: 60,
    quality: 'high',
    includeInternalAudio: true,
    includeMicrophone: false,
    orientation: 'landscape',
  },
  lesson: {
    resolution: '1080p',
    fps: 30,
    quality: 'high',
    includeInternalAudio: true,
    includeMicrophone: true,
    orientation: 'auto',
  },
  small: { resolution: '720p', fps: 24, quality: 'standard', orientation: 'auto' },
};

export function activePreset(settings: ScreenRecorderSettings): PresetId | null {
  const matches = (id: PresetId) =>
    Object.entries(RECORDING_PRESETS[id]).every(
      ([key, value]) => settings[key as keyof ScreenRecorderSettings] === value,
    );
  return (Object.keys(RECORDING_PRESETS) as PresetId[]).find(matches) ?? null;
}

export const LOW_STORAGE_THRESHOLD_BYTES = 150 * 1024 * 1024; // 150 MB

const RESOLUTION_DIMENSIONS: Record<
  Exclude<RecordingResolution, 'auto'>,
  { width: number; height: number }
> = {
  '720p': { width: 1280, height: 720 },
  '1080p': { width: 1920, height: 1080 },
  '1440p': { width: 2560, height: 1440 },
};

const QUALITY_MULTIPLIER: Record<VideoQualityPreset, number> = {
  standard: 0.65,
  high: 1.0,
  ultra: 1.55,
};

export function getResolutionTarget(
  resolution: RecordingResolution,
): { width?: number; height?: number } {
  if (resolution === 'auto') return {};
  return RESOLUTION_DIMENSIONS[resolution];
}

/**
 * Calculates an appropriate target video bitrate (bits per second) based on
 * resolution, FPS, and quality preset.
 */
export function computeVideoBitrate(
  resolution: RecordingResolution,
  fps: RecordingFps,
  quality: VideoQualityPreset,
): number {
  const baseByRes: Record<RecordingResolution, number> = {
    '720p': 4_000_000,
    '1080p': 8_000_000,
    '1440p': 14_000_000,
    auto: 8_000_000,
  };
  const fpsFactor = fps === 60 ? 1.45 : fps === 24 ? 0.85 : 1.0;
  return Math.round(baseByRes[resolution] * fpsFactor * QUALITY_MULTIPLIER[quality]);
}

// The Android service refuses to start below this much free space.
const RESERVED_STORAGE_BYTES = 100 * 1024 * 1024;

/** Approximate recording time that fits in free storage at the current settings. */
export function estimateRemainingMs(
  freeBytes: number,
  settings: ScreenRecorderSettings,
  copiesPerRecording: 1 | 2,
): number {
  const bytesPerMs =
    computeVideoBitrate(settings.resolution, settings.fps, settings.quality) / 8 / 1000;
  return Math.max(0, freeBytes - RESERVED_STORAGE_BYTES) / (bytesPerMs * copiesPerRecording);
}

/** Where `object-fit: contain` draws a video inside its box. */
export function containRect(boxWidth: number, boxHeight: number, width: number, height: number) {
  const scale = Math.min(boxWidth / width, boxHeight / height);
  return {
    left: (boxWidth - width * scale) / 2,
    top: (boxHeight - height * scale) / 2,
    width: width * scale,
    height: height * scale,
  };
}

const MIN_REGION_SIDE = 0.02;

/** Builds a region from two drag points, clipped to the frame; null when it is too small to be meant. */
export function regionFromPoints(
  a: { x: number; y: number },
  b: { x: number; y: number },
): FrameRegion | null {
  const clip = (value: number) => Math.min(1, Math.max(0, value));
  const left = clip(Math.min(a.x, b.x));
  const top = clip(Math.min(a.y, b.y));
  const width = clip(Math.max(a.x, b.x)) - left;
  const height = clip(Math.max(a.y, b.y)) - top;
  if (width < MIN_REGION_SIDE || height < MIN_REGION_SIDE) return null;
  return { left, top, width, height };
}

/** The largest area with the given shape (width / height), moved as close to `center` as fits. */
export function cropRegion(
  videoWidth: number,
  videoHeight: number,
  aspect: number,
  center: { x: number; y: number },
): FrameRegion {
  const width = Math.min(1, (aspect * videoHeight) / videoWidth);
  const height = Math.min(1, videoWidth / (aspect * videoHeight));
  const place = (middle: number, size: number) => Math.min(1 - size, Math.max(0, middle - size / 2));
  return { left: place(center.x, width), top: place(center.y, height), width, height };
}

const DAY_MS = 24 * 60 * 60 * 1000;
export const TRASH_RETENTION_MS = 30 * DAY_MS;

export function trashDaysLeft(deletedAt: number, now: number): number {
  return Math.max(0, Math.ceil((deletedAt + TRASH_RETENTION_MS - now) / DAY_MS));
}

export function filterAndSortRecordings(
  recordings: readonly RecordingMetadata[],
  query: string,
  sort: RecordingSort,
): RecordingMetadata[] {
  const needle = query.trim().toLocaleLowerCase();
  const compare: Record<RecordingSort, (a: RecordingMetadata, b: RecordingMetadata) => number> = {
    newest: (a, b) => b.createdAt - a.createdAt,
    oldest: (a, b) => a.createdAt - b.createdAt,
    largest: (a, b) => b.sizeBytes - a.sizeBytes,
    name: (a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }),
  };
  return recordings
    .filter((item) => item.title.toLocaleLowerCase().includes(needle))
    .sort(compare[sort]);
}

const PREFERRED_MIME_TYPES = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
  'video/mp4;codecs=avc1,mp4a.40.2',
  'video/mp4',
] as const;

export function selectSupportedMimeType(
  isTypeSupported?: (mime: string) => boolean,
): string | null {
  const checker =
    isTypeSupported ??
    (typeof MediaRecorder !== 'undefined' &&
    typeof MediaRecorder.isTypeSupported === 'function'
      ? (mime: string) => MediaRecorder.isTypeSupported(mime)
      : null);

  if (!checker) return null;
  for (const mime of PREFERRED_MIME_TYPES) {
    if (checker(mime)) {
      return mime;
    }
  }
  return null;
}

export function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number) => n.toString().padStart(2, '0');
  if (hours > 0) {
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb < 10 ? 1 : 0)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  const gb = mb / 1024;
  return `${gb.toFixed(2)} GB`;
}

export function getFileExtensionForMime(mimeType: string): string {
  if (mimeType.toLowerCase().includes('mp4')) return 'mp4';
  return 'webm';
}

export function formatRecordingDate(
  timestampMs: number,
  locale: string = 'en',
): string {
  if (!Number.isFinite(timestampMs) || timestampMs <= 0) return '';
  try {
    const resolvedLocale =
      locale === 'ar' ? 'ar' : locale === 'de' ? 'de-DE' : 'en-US';
    return new Intl.DateTimeFormat(resolvedLocale, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(timestampMs));
  } catch {
    return new Date(timestampMs).toISOString().slice(0, 16).replace('T', ' ');
  }
}

export function computeTotalRecordingsBytes(
  recordings: ReadonlyArray<{ sizeBytes: number }>,
): number {
  let total = 0;
  for (const item of recordings) {
    if (Number.isFinite(item.sizeBytes) && item.sizeBytes > 0) {
      total += item.sizeBytes;
    }
  }
  return total;
}

export function detectMobileBrowser(userAgent: string): boolean {
  return /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent);
}

export interface CapabilityProbeInput {
  hasDisplayMedia: boolean;
  hasMediaRecorder: boolean;
  hasPauseResume: boolean;
  hasGetUserMedia: boolean;
  hasIndexedDB: boolean;
  hasShareFiles: boolean;
  isSecureContext: boolean;
  userAgent: string;
  preferredMimeType: string | null;
  nativeBridge: {
    detected: boolean;
    platform: 'android' | 'ios' | 'web';
    engine?: RecorderEngineKind;
  };
  nativeSupportsPauseResume?: boolean;
  nativeSupportsInternalAudio?: boolean;
  nativeSupportsNoiseReduction?: boolean;
  storageEstimate?: { freeBytes: number | null; totalBytes: number | null };
}

/**
 * Pure capability evaluator. Never claims unsupported features are available.
 */
export function buildRecorderCapabilities(
  input: CapabilityProbeInput,
): ScreenRecorderCapabilities {
  const isMobileBrowser =
    !input.nativeBridge.detected && detectMobileBrowser(input.userAgent);

  if (input.nativeBridge.detected) {
    const platform = input.nativeBridge.platform;
    const engine: RecorderEngineKind =
      input.nativeBridge.engine ??
      (platform === 'android'
        ? 'android_media_projection'
        : 'ios_replaykit');
    const freeBytes = input.storageEstimate?.freeBytes ?? null;
    const supportsInternalAudio =
      input.nativeSupportsInternalAudio ?? platform === 'ios';
    const supportsPauseResume =
      input.nativeSupportsPauseResume ?? platform === 'android';

    return {
      engine,
      nativeBridgeDetected: true,
      platform,
      isMobileBrowser: false,
      isSecureContext: true,
      supportsScreenCapture: true,
      supportsFullDeviceCapture: true,
      supportsPauseResume,
      supportsMicrophone: true,
      supportsInternalAudio,
      supportsNoiseReduction: input.nativeSupportsNoiseReduction ?? false,
      internalAudioCaveat: supportsInternalAudio ? 'native_os_policy' : 'unsupported',
      supportsLocalStorage: true,
      supportsWebShareFiles: true,
      preferredMimeType: 'video/mp4',
      estimatedFreeBytes: freeBytes,
      estimatedTotalBytes: input.storageEstimate?.totalBytes ?? null,
      lowStorageWarning:
        freeBytes !== null && freeBytes < LOW_STORAGE_THRESHOLD_BYTES,
    };
  }

  const supportsScreenCapture =
    input.isSecureContext && input.hasDisplayMedia && input.hasMediaRecorder;
  const freeBytes = input.storageEstimate?.freeBytes ?? null;

  return {
    engine: 'web_display_media',
    nativeBridgeDetected: false,
    platform: 'web',
    isMobileBrowser,
    isSecureContext: input.isSecureContext,
    supportsScreenCapture,
    supportsFullDeviceCapture: false,
    supportsPauseResume: supportsScreenCapture && input.hasPauseResume,
    supportsMicrophone: input.isSecureContext && input.hasGetUserMedia,
    supportsInternalAudio: supportsScreenCapture,
    supportsNoiseReduction: input.isSecureContext && input.hasGetUserMedia,
    internalAudioCaveat: supportsScreenCapture
      ? 'browser_tab_or_system'
      : 'unsupported',
    supportsLocalStorage: input.hasIndexedDB,
    supportsWebShareFiles: input.hasShareFiles,
    preferredMimeType: input.preferredMimeType,
    estimatedFreeBytes: freeBytes,
    estimatedTotalBytes: input.storageEstimate?.totalBytes ?? null,
    lowStorageWarning:
      freeBytes !== null && freeBytes < LOW_STORAGE_THRESHOLD_BYTES,
  };
}
