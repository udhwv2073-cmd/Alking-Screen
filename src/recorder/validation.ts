import { DEFAULT_RECORDER_SETTINGS, MAX_VOLUME } from './config.ts';
import type { NativeRecordingFile } from './nativeBridge.ts';
import type {
  AudioSourceKind,
  CountdownSeconds,
  MaxDurationMinutes,
  RecorderEngineKind,
  RecordingFps,
  RecordingMetadata,
  RecordingResolution,
  ScreenRecorderSettings,
  VideoOrientation,
  VideoQualityPreset,
} from './types.ts';

const VALID_RESOLUTIONS = new Set<RecordingResolution>([
  '720p',
  '1080p',
  '1440p',
  'auto',
]);
const VALID_FPS = new Set<RecordingFps>([24, 30, 60]);
const VALID_QUALITIES = new Set<VideoQualityPreset>([
  'standard',
  'high',
  'ultra',
]);
const VALID_COUNTDOWNS = new Set<CountdownSeconds>([0, 3, 5, 10]);
const VALID_ORIENTATIONS = new Set<VideoOrientation>(['auto', 'portrait', 'landscape']);
const VALID_MAX_DURATIONS = new Set<MaxDurationMinutes>([0, 5, 15, 30, 60]);

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,100}$/;
const TEMP_FILE_SUFFIX_REGEX = /\.(part|tmp|partial|incomplete)$/i;

/**
 * Validates untrusted persisted settings from localStorage and falls back
 * field-by-field to safe defaults without discarding valid preferences.
 */
export function sanitizeRecorderSettings(raw: unknown): ScreenRecorderSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_RECORDER_SETTINGS };
  }
  const obj = raw as Record<string, unknown>;
  const resolution = VALID_RESOLUTIONS.has(obj.resolution as RecordingResolution)
    ? (obj.resolution as RecordingResolution)
    : DEFAULT_RECORDER_SETTINGS.resolution;
  const fps = VALID_FPS.has(obj.fps as RecordingFps)
    ? (obj.fps as RecordingFps)
    : DEFAULT_RECORDER_SETTINGS.fps;
  const quality = VALID_QUALITIES.has(obj.quality as VideoQualityPreset)
    ? (obj.quality as VideoQualityPreset)
    : DEFAULT_RECORDER_SETTINGS.quality;
  const countdownSeconds = VALID_COUNTDOWNS.has(
    obj.countdownSeconds as CountdownSeconds,
  )
    ? (obj.countdownSeconds as CountdownSeconds)
    : DEFAULT_RECORDER_SETTINGS.countdownSeconds;
  const includeMicrophone =
    typeof obj.includeMicrophone === 'boolean'
      ? obj.includeMicrophone
      : DEFAULT_RECORDER_SETTINGS.includeMicrophone;
  const includeInternalAudio =
    typeof obj.includeInternalAudio === 'boolean'
      ? obj.includeInternalAudio
      : DEFAULT_RECORDER_SETTINGS.includeInternalAudio;
  const maxDurationMinutes = VALID_MAX_DURATIONS.has(
    obj.maxDurationMinutes as MaxDurationMinutes,
  )
    ? (obj.maxDurationMinutes as MaxDurationMinutes)
    : DEFAULT_RECORDER_SETTINGS.maxDurationMinutes;
  const saveToGallery =
    typeof obj.saveToGallery === 'boolean'
      ? obj.saveToGallery
      : DEFAULT_RECORDER_SETTINGS.saveToGallery;
  const keepAppCopy =
    typeof obj.keepAppCopy === 'boolean'
      ? obj.keepAppCopy
      : DEFAULT_RECORDER_SETTINGS.keepAppCopy;

  const optIn = (value: unknown) => value === true;
  const volume = (value: unknown) =>
    typeof value === 'number' && Number.isFinite(value)
      ? Math.min(MAX_VOLUME, Math.max(0, Math.round(value)))
      : 100;

  return {
    resolution,
    fps,
    quality,
    countdownSeconds,
    includeMicrophone,
    includeInternalAudio,
    maxDurationMinutes,
    saveToGallery,
    keepAppCopy,
    stopOnShake: optIn(obj.stopOnShake),
    stopOnScreenOff: optIn(obj.stopOnScreenOff),
    floatingControls: optIn(obj.floatingControls),
    cameraBubble: optIn(obj.cameraBubble),
    lockLibrary: optIn(obj.lockLibrary),
    orientation: VALID_ORIENTATIONS.has(obj.orientation as VideoOrientation)
      ? (obj.orientation as VideoOrientation)
      : DEFAULT_RECORDER_SETTINGS.orientation,
    microphoneVolume: volume(obj.microphoneVolume),
    deviceVolume: volume(obj.deviceVolume),
    noiseReduction: obj.noiseReduction !== false,
  };
}

export function isTempOrPartialRecordingName(name: string): boolean {
  if (typeof name !== 'string') return false;
  return TEMP_FILE_SUFFIX_REGEX.test(name.trim());
}

function nonNegativeFinite(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? value
    : fallback;
}

/**
 * Validates and normalizes a recording entry returned by a native bridge.
 * Rejects temporary, empty, missing-URI, or unsafe-ID files so incomplete
 * captures are never displayed as finished recordings.
 */
export function normalizeNativeRecordingFile(
  file: NativeRecordingFile | null | undefined,
  engine: RecorderEngineKind,
): RecordingMetadata | null {
  if (!file || typeof file !== 'object') return null;
  if (typeof file.id !== 'string' || !SAFE_ID_REGEX.test(file.id)) return null;
  if (isTempOrPartialRecordingName(file.id)) return null;
  if (typeof file.uri !== 'string' || file.uri.trim().length === 0) return null;
  if (isTempOrPartialRecordingName(file.uri)) return null;

  const sizeBytes = nonNegativeFinite(file.sizeBytes, 0);
  if (sizeBytes <= 0) return null;

  const width = Math.round(nonNegativeFinite(file.width, 0));
  const height = Math.round(nonNegativeFinite(file.height, 0));
  const fps = Math.max(1, Math.round(nonNegativeFinite(file.fps, 30)));
  const durationMs = Math.round(nonNegativeFinite(file.durationMs, 0));
  const createdAt = nonNegativeFinite(file.createdAt, 0);
  const title =
    typeof file.title === 'string' && file.title.trim().length > 0
      ? file.title.trim()
      : file.id;
  const mimeType =
    typeof file.mimeType === 'string' && file.mimeType.trim().length > 0
      ? file.mimeType.trim()
      : 'video/mp4';

  const hasMicrophone = Boolean(file.hasMicrophone);
  const hasInternalAudio = Boolean(file.hasInternalAudio);
  const hasAudioTrack =
    typeof file.hasAudioTrack === 'boolean'
      ? file.hasAudioTrack || hasMicrophone || hasInternalAudio
      : hasMicrophone || hasInternalAudio;

  const validAudioSources = new Set<AudioSourceKind>([
    'none',
    'microphone',
    'internal',
    'both',
    'unknown',
  ]);
  const derivedAudioSource: AudioSourceKind =
    hasMicrophone && hasInternalAudio
      ? 'both'
      : hasInternalAudio
        ? 'internal'
        : hasMicrophone
          ? 'microphone'
          : hasAudioTrack
            ? 'unknown'
            : 'none';
  const audioSource =
    typeof file.audioSource === 'string' &&
    validAudioSources.has(file.audioSource as AudioSourceKind)
      ? (file.audioSource as AudioSourceKind)
      : derivedAudioSource;

  return {
    id: file.id,
    title,
    createdAt,
    durationMs,
    sizeBytes,
    width,
    height,
    fps,
    mimeType,
    hasMicrophone,
    hasInternalAudio,
    hasAudioTrack,
    audioSource,
    orientation: height > width ? 'portrait' : 'landscape',
    engine,
    thumbnailDataUrl:
      typeof file.thumbnailDataUrl === 'string' &&
      file.thumbnailDataUrl.startsWith('data:image/')
        ? file.thumbnailDataUrl
        : undefined,
    nativeUri: file.uri,
    savedToGallery: file.savedToGallery === true,
    deletedAt: typeof file.deletedAt === 'number' ? file.deletedAt : undefined,
  };
}

export function isValidRecordingMetadata(
  meta: RecordingMetadata | null | undefined,
): meta is RecordingMetadata {
  if (!meta || typeof meta !== 'object') return false;
  if (typeof meta.id !== 'string' || meta.id.trim().length === 0) return false;
  if (isTempOrPartialRecordingName(meta.id)) return false;
  if (
    typeof meta.sizeBytes !== 'number' ||
    !Number.isFinite(meta.sizeBytes) ||
    meta.sizeBytes <= 0
  ) {
    return false;
  }
  if (
    typeof meta.durationMs !== 'number' ||
    !Number.isFinite(meta.durationMs) ||
    meta.durationMs < 0
  ) {
    return false;
  }
  if (typeof meta.createdAt !== 'number' || !Number.isFinite(meta.createdAt)) {
    return false;
  }
  return true;
}

/**
 * Identifies blob keys in local storage that no longer have a corresponding
 * metadata record. Never returns keys belonging to valid metadata entries.
 */
export function findOrphanedBlobKeys(
  metaIds: Iterable<string>,
  blobKeys: Iterable<string>,
): string[] {
  const validSet = new Set<string>();
  for (const id of metaIds) {
    if (typeof id === 'string' && id.length > 0) {
      validSet.add(id);
    }
  }
  const orphans: string[] = [];
  for (const key of blobKeys) {
    if (typeof key === 'string' && !validSet.has(key)) {
      orphans.push(key);
    }
  }
  return orphans;
}

// ---------------------------------------------------------------------------
// Offset-safe, header-only WebM EBML Duration patcher
// ---------------------------------------------------------------------------

const WEBM_HEADER_INSPECT_BYTES = 4096;
const EBML_MAGIC = [0x1a, 0x45, 0xdf, 0xa3];
const SEGMENT_ID = [0x18, 0x53, 0x80, 0x67];
const SEEK_HEAD_ID = [0x11, 0x4d, 0x9b, 0x74];
const INFO_ID = [0x15, 0x49, 0xa9, 0x66];
const TIMECODE_SCALE_ID = [0x2a, 0xd7, 0xb1];
const DURATION_ID = [0x44, 0x89];

function matchesBytes(buf: Uint8Array, offset: number, pattern: number[]): boolean {
  if (offset < 0 || offset + pattern.length > buf.length) return false;
  for (let i = 0; i < pattern.length; i += 1) {
    if (buf[offset + i] !== pattern[i]) return false;
  }
  return true;
}

function readVintSize(
  buf: Uint8Array,
  offset: number,
): { value: number; length: number; unknown: boolean } | null {
  if (offset >= buf.length) return null;
  const first = buf[offset];
  if (first === 0) return null;
  let mask = 0x80;
  let length = 1;
  while (length <= 8 && (first & mask) === 0) {
    mask >>= 1;
    length += 1;
  }
  if (length > 8 || offset + length > buf.length) return null;

  let value = first & (mask - 1);
  let allOnes = value === mask - 1;
  for (let i = 1; i < length; i += 1) {
    const b = buf[offset + i];
    if (b !== 0xff) allOnes = false;
    value = value * 256 + b;
  }
  return { value, length, unknown: allOnes };
}

function readEbmlElementIdLength(first: number): number {
  if (first === 0) return 0;
  if (first & 0x80) return 1;
  if (first & 0x40) return 2;
  if (first & 0x20) return 3;
  if (first & 0x10) return 4;
  return 0;
}

function readUnsignedIntBE(buf: Uint8Array, offset: number, length: number): number {
  let value = 0;
  for (let i = 0; i < length; i += 1) {
    value = value * 256 + buf[offset + i];
  }
  return value;
}

/**
 * Pure byte-level patcher that injects or updates the EBML Duration element
 * inside a WebM Segment Info block **only when mathematically offset-safe**.
 *
 * Guarantees:
 *  - Operates strictly on a small header slice (<= 4 KB); never reads full video blobs.
 *  - Returns null when the input is non-WebM, uses a known Segment size, contains
 *    a SeekHead (where shifting offsets would corrupt seek tables), or exceeds
 *    a single-byte Info VINT size.
 *  - When Duration (0x4489) already exists (float32/float64), overwrites in place
 *    with zero byte shift.
 */
export function patchWebmHeaderBytes(
  headerBytes: Uint8Array,
  durationMs: number,
): { prefix: Uint8Array; consumeBytes: number } | null {
  if (!Number.isFinite(durationMs) || durationMs <= 0) return null;
  if (headerBytes.length < 32) return null;
  if (!matchesBytes(headerBytes, 0, EBML_MAGIC)) return null;

  const ebmlSize = readVintSize(headerBytes, EBML_MAGIC.length);
  if (!ebmlSize || ebmlSize.unknown) return null;

  const segmentStart = EBML_MAGIC.length + ebmlSize.length + ebmlSize.value;
  if (!matchesBytes(headerBytes, segmentStart, SEGMENT_ID)) return null;

  const segmentSize = readVintSize(headerBytes, segmentStart + SEGMENT_ID.length);
  if (!segmentSize || !segmentSize.unknown) {
    // Only patch streaming unknown-size segments so Segment length never becomes stale.
    return null;
  }

  let cursor = segmentStart + SEGMENT_ID.length + segmentSize.length;
  const infoHeaderPos = cursor;

  // Bail out if a SeekHead precedes Info (shifting Info would invalidate byte offsets).
  if (matchesBytes(headerBytes, infoHeaderPos, SEEK_HEAD_ID)) {
    return null;
  }

  if (!matchesBytes(headerBytes, infoHeaderPos, INFO_ID)) {
    return null;
  }

  const infoSizeOffset = infoHeaderPos + INFO_ID.length;
  const infoSize = readVintSize(headerBytes, infoSizeOffset);
  if (!infoSize || infoSize.unknown || infoSize.value > 512) return null;

  const infoBodyStart = infoSizeOffset + infoSize.length;
  const infoBodyEnd = infoBodyStart + infoSize.value;
  if (infoBodyEnd > headerBytes.length) return null;

  let timecodeScaleNs = 1_000_000;
  let existingDurationOffset = -1;
  let existingDurationSize = 0;

  cursor = infoBodyStart;
  while (cursor < infoBodyEnd) {
    const idLen = readEbmlElementIdLength(headerBytes[cursor]);
    if (idLen === 0 || cursor + idLen >= infoBodyEnd) return null;
    const elemSize = readVintSize(headerBytes, cursor + idLen);
    if (!elemSize || elemSize.unknown) return null;
    const dataStart = cursor + idLen + elemSize.length;
    const dataEnd = dataStart + elemSize.value;
    if (dataEnd > infoBodyEnd) return null;

    if (idLen === 3 && matchesBytes(headerBytes, cursor, TIMECODE_SCALE_ID)) {
      const parsedScale = readUnsignedIntBE(headerBytes, dataStart, elemSize.value);
      if (parsedScale > 0) timecodeScaleNs = parsedScale;
    } else if (idLen === 2 && matchesBytes(headerBytes, cursor, DURATION_ID)) {
      existingDurationOffset = dataStart;
      existingDurationSize = elemSize.value;
    }
    cursor = dataEnd;
  }

  const scaledDuration = (durationMs * 1_000_000) / timecodeScaleNs;
  if (!Number.isFinite(scaledDuration) || scaledDuration <= 0) return null;

  // Case 1: In-place update (zero byte shift, always safe).
  if (
    existingDurationOffset >= 0 &&
    (existingDurationSize === 8 || existingDurationSize === 4)
  ) {
    const out = headerBytes.slice(0, infoBodyEnd);
    const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
    if (existingDurationSize === 8) {
      view.setFloat64(existingDurationOffset, scaledDuration, false);
    } else {
      view.setFloat32(existingDurationOffset, scaledDuration, false);
    }
    return { prefix: out, consumeBytes: infoBodyEnd };
  }

  // Case 2: Append Duration (11 bytes) only when Info uses a single-byte VINT
  // that stays <= 126 (never overflows into unknown-size 0xFF or multi-byte VINT)
  // AND no SeekHead follows immediately after Info.
  if (existingDurationOffset !== -1) return null;
  if (infoSize.length !== 1 || infoSize.value + 11 > 126) return null;
  if (matchesBytes(headerBytes, infoBodyEnd, SEEK_HEAD_ID)) return null;

  const durationElement = new Uint8Array(11);
  durationElement[0] = DURATION_ID[0];
  durationElement[1] = DURATION_ID[1];
  durationElement[2] = 0x88; // VINT size = 8 bytes
  new DataView(durationElement.buffer).setFloat64(3, scaledDuration, false);

  const out = new Uint8Array(infoBodyEnd + durationElement.length);
  out.set(headerBytes.subarray(0, infoBodyEnd), 0);
  out[infoSizeOffset] = 0x80 | (infoSize.value + durationElement.length);
  out.set(durationElement, infoBodyEnd);
  return { prefix: out, consumeBytes: infoBodyEnd };
}

/**
 * Safely attaches accurate EBML duration metadata to a WebM Blob without
 * reading the entire video into memory. Falls back to the untouched Blob on
 * any uncertainty so valid recordings are never corrupted.
 */
export async function patchWebmDurationIfSafe(
  blob: Blob,
  durationMs: number,
): Promise<Blob> {
  if (!blob || blob.size < 32) return blob;
  const mime = (blob.type || '').toLowerCase();
  if (!mime.includes('webm')) return blob;
  if (!Number.isFinite(durationMs) || durationMs <= 0) return blob;

  try {
    const inspectLen = Math.min(blob.size, WEBM_HEADER_INSPECT_BYTES);
    const headerBuf = await blob.slice(0, inspectLen).arrayBuffer();
    const patched = patchWebmHeaderBytes(new Uint8Array(headerBuf), durationMs);
    if (!patched) return blob;
    const prefixCopy = new Uint8Array(patched.prefix);
    return new Blob([prefixCopy, blob.slice(patched.consumeBytes)], {
      type: blob.type,
    });
  } catch {
    return blob;
  }
}
