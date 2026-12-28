import { findMusicPolicyViolation } from '../policy/audioPolicy.ts';
import {
  PROJECT_SCHEMA_VERSION,
  type AspectRatioPreset,
  type Clip,
  type ClipEffect,
  type ClipTransform,
  type EditingCategory,
  type EditingMode,
  type EditingOperation,
  type EditingOperationType,
  type EditingPlan,
  type EditingPlanStatus,
  type MediaAsset,
  type MediaAssetType,
  type ProjectDocument,
  type ProjectSettings,
  type Track,
  type TrackType,
  type ValidationIssue,
  type ValidationResult,
} from './types.ts';

export const SAFE_ID_PATTERN = /^[a-zA-Z0-9_-]{1,80}$/;

const VALID_MEDIA_TYPES = new Set<MediaAssetType>([
  'video',
  'image',
  'audio_speech',
  'audio_sfx',
]);

const VALID_TRACK_TYPES = new Set<TrackType>([
  'video',
  'image',
  'audio_speech',
  'audio_sfx',
  'text',
  'overlay',
]);

const TRACK_COMPATIBLE_MEDIA_TYPES: Readonly<Record<TrackType, ReadonlySet<MediaAssetType>>> = {
  video: new Set<MediaAssetType>(['video']),
  image: new Set<MediaAssetType>(['image']),
  audio_speech: new Set<MediaAssetType>(['audio_speech']),
  audio_sfx: new Set<MediaAssetType>(['audio_sfx']),
  text: new Set<MediaAssetType>([]),
  overlay: new Set<MediaAssetType>(['image', 'video']),
};

const VALID_STORAGE_KINDS = new Set([
  'indexeddb_recording',
  'indexeddb_media',
  'native_file',
  'server_temp',
]);

const VALID_ASPECT_RATIOS = new Set<AspectRatioPreset>([
  '16:9',
  '9:16',
  '1:1',
  '4:5',
  'custom',
]);

const VALID_EDITING_MODES = new Set<EditingMode>([
  'quick',
  'smart',
  'professional',
]);

const VALID_CATEGORIES = new Set<EditingCategory>([
  'gaming',
  'education',
  'tutorial',
  'programming',
  'presentation',
  'social',
  'explainer',
  'general',
]);

const VALID_EFFECT_TYPES = new Set<ClipEffect['type']>([
  'crop',
  'color_adjust',
  'lut',
  'chroma_key',
  'mask',
  'stabilize',
  'blur',
  'fade_in',
  'fade_out',
  'voice_enhance',
  'noise_reduction',
  'volume_normalize',
  'equalizer',
  'compressor',
  'transition',
]);

const VALID_OPERATION_TYPES = new Set<EditingOperationType>([
  'add_clip',
  'trim_clip',
  'split_clip',
  'move_clip',
  'remove_clip',
  'set_speed',
  'set_transform',
  'add_effect',
  'add_text_overlay',
  'add_subtitle_cue',
  'remove_silence_segment',
  'apply_voice_enhancement',
  'set_aspect_ratio',
]);

const VALID_PLAN_STATUSES = new Set<EditingPlanStatus>([
  'draft',
  'pending_approval',
  'approved',
  'applied',
  'rejected',
]);

export const DEFAULT_CLIP_TRANSFORM: ClipTransform = {
  x: 0,
  y: 0,
  scaleX: 1,
  scaleY: 1,
  rotationDeg: 0,
  opacity: 1,
};

export const DEFAULT_PROJECT_SETTINGS: ProjectSettings = {
  width: 1920,
  height: 1080,
  frameRate: 30,
  aspectRatio: '16:9',
  editingMode: 'smart',
  category: 'general',
  allowCloudProcessing: false,
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

const MAX_PARAM_DEPTH = 8;

function validateEffectParamValue(
  value: unknown,
  path: string,
  depth: number,
  seen: WeakSet<object>,
  issues: ValidationIssue[],
): void {
  if (depth > MAX_PARAM_DEPTH) {
    issues.push({
      path,
      message: `Effect param exceeds maximum nesting depth (${MAX_PARAM_DEPTH}).`,
    });
    return;
  }
  if (
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))
  ) {
    return;
  }
  if (isPlainObject(value)) {
    if (seen.has(value)) {
      issues.push({ path, message: 'Effect param contains a circular reference.' });
      return;
    }
    seen.add(value);
    try {
      for (const [k, v] of Object.entries(value)) {
        validateEffectParamValue(v, `${path}.${k}`, depth + 1, seen, issues);
      }
    } finally {
      seen.delete(value);
    }
    return;
  }
  issues.push({
    path,
    message:
      'Effect param values must be strings, booleans, finite numbers, or plain nested objects (no Date, arrays, null, or custom prototypes).',
  });
}

function validatePlanParamValue(
  value: unknown,
  path: string,
  depth: number,
  seen: WeakSet<object>,
  issues: ValidationIssue[],
): void {
  if (depth > MAX_PARAM_DEPTH) {
    issues.push({
      path,
      message: `Operation param exceeds maximum nesting depth (${MAX_PARAM_DEPTH}).`,
    });
    return;
  }
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))
  ) {
    return;
  }
  if (Array.isArray(value)) {
    if (seen.has(value)) {
      issues.push({ path, message: 'Operation param contains a circular reference.' });
      return;
    }
    seen.add(value);
    try {
      value.forEach((entry, idx) =>
        validatePlanParamValue(entry, `${path}[${idx}]`, depth + 1, seen, issues),
      );
    } finally {
      seen.delete(value);
    }
    return;
  }
  if (isPlainObject(value)) {
    if (seen.has(value)) {
      issues.push({ path, message: 'Operation param contains a circular reference.' });
      return;
    }
    seen.add(value);
    try {
      for (const [k, v] of Object.entries(value)) {
        validatePlanParamValue(v, `${path}.${k}`, depth + 1, seen, issues);
      }
    } finally {
      seen.delete(value);
    }
    return;
  }
  issues.push({
    path,
    message:
      'Operation param values must be JSON-safe primitives, arrays, or plain objects (no NaN, Infinity, Date, or custom prototypes).',
  });
}

function isFiniteNonNegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isFinitePositive(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

export function isSafeId(id: unknown): id is string {
  return typeof id === 'string' && SAFE_ID_PATTERN.test(id);
}

export function hasUnsafeFilename(name: string): boolean {
  if (!name || name.length > 255) return true;
  if (name.includes('..') || name.includes('/') || name.includes('\\')) return true;
  if (name.includes('\0')) return true;
  return false;
}

export function computeClipTimelineDuration(clip: Clip): number {
  const sourceLength = Math.max(0, clip.sourceEnd - clip.sourceStart);
  const speed = clip.playbackSpeed > 0 ? clip.playbackSpeed : 1;
  return Math.round(sourceLength / speed);
}

export function recomputeProjectDuration(tracks: readonly Track[]): number {
  let maxEnd = 0;
  for (const track of tracks) {
    if (!track.visible) continue;
    for (const clip of track.clips) {
      const end = clip.timelineStart + computeClipTimelineDuration(clip);
      if (end > maxEnd) maxEnd = end;
    }
  }
  return maxEnd;
}

export function validateMediaAsset(
  raw: unknown,
  basePath = 'mediaAsset',
): ValidationResult<MediaAsset> {
  const issues: ValidationIssue[] = [];
  if (!isPlainObject(raw)) {
    return { ok: false, issues: [{ path: basePath, message: 'Expected a plain object.' }] };
  }

  if (!isSafeId(raw.id)) {
    issues.push({ path: `${basePath}.id`, message: 'Invalid safe identifier.' });
  }
  if (typeof raw.originalFilename !== 'string' || hasUnsafeFilename(raw.originalFilename)) {
    issues.push({
      path: `${basePath}.originalFilename`,
      message: 'Filename must be non-empty, <=255 chars, and free of path separators.',
    });
  }
  if (typeof raw.mediaType !== 'string' || !VALID_MEDIA_TYPES.has(raw.mediaType as MediaAssetType)) {
    issues.push({
      path: `${basePath}.mediaType`,
      message: 'Unsupported mediaType (must be video, image, audio_speech, or audio_sfx).',
    });
  }
  if (!isFiniteNonNegative(raw.duration)) {
    issues.push({ path: `${basePath}.duration`, message: 'Duration must be a finite number >= 0.' });
  }
  if (!isFiniteNonNegative(raw.width) || !isFiniteNonNegative(raw.height)) {
    issues.push({ path: `${basePath}.width`, message: 'Width and height must be finite numbers >= 0.' });
  }
  if (!isFiniteNonNegative(raw.frameRate)) {
    issues.push({ path: `${basePath}.frameRate`, message: 'frameRate must be a finite number >= 0.' });
  }
  if (!isFiniteNonNegative(raw.fileSize)) {
    issues.push({ path: `${basePath}.fileSize`, message: 'fileSize must be a finite number >= 0.' });
  }

  const ref = raw.storageReference;
  if (!isPlainObject(ref)) {
    issues.push({ path: `${basePath}.storageReference`, message: 'storageReference must be a plain object.' });
  } else {
    if (typeof ref.kind !== 'string' || !VALID_STORAGE_KINDS.has(ref.kind)) {
      issues.push({ path: `${basePath}.storageReference.kind`, message: 'Invalid storage reference kind.' });
    }
    if (!isSafeId(ref.refId)) {
      issues.push({ path: `${basePath}.storageReference.refId`, message: 'Invalid storage refId.' });
    }
    if (typeof ref.mimeType !== 'string' || ref.mimeType.trim().length === 0) {
      issues.push({ path: `${basePath}.storageReference.mimeType`, message: 'mimeType is required.' });
    }
  }

  if (raw.metadata !== undefined) {
    if (!isPlainObject(raw.metadata)) {
      issues.push({ path: `${basePath}.metadata`, message: 'metadata must be a plain object.' });
    } else {
      for (const [k, v] of Object.entries(raw.metadata)) {
        const validMetaVal =
          v === null ||
          typeof v === 'string' ||
          typeof v === 'boolean' ||
          (typeof v === 'number' && Number.isFinite(v));
        if (!validMetaVal) {
          issues.push({
            path: `${basePath}.metadata.${k}`,
            message: 'metadata values must be strings, booleans, null, or finite numbers.',
          });
        }
      }
    }
  }

  const musicViolation = findMusicPolicyViolation(raw, basePath);
  if (musicViolation) {
    issues.push({ path: basePath, message: musicViolation });
  }

  if (issues.length > 0) return { ok: false, issues };
  return { ok: true, value: raw as unknown as MediaAsset };
}

export function validateClip(
  raw: unknown,
  trackType: TrackType,
  assetMap: ReadonlyMap<string, MediaAsset>,
  basePath = 'clip',
): ValidationResult<Clip> {
  const issues: ValidationIssue[] = [];
  if (!isPlainObject(raw)) {
    return { ok: false, issues: [{ path: basePath, message: 'Expected a plain object.' }] };
  }

  if (!isSafeId(raw.id)) {
    issues.push({ path: `${basePath}.id`, message: 'Invalid safe clip identifier.' });
  }

  const requiresAsset = trackType !== 'text' && trackType !== 'overlay';
  if (raw.mediaAssetId === null) {
    if (requiresAsset) {
      issues.push({
        path: `${basePath}.mediaAssetId`,
        message: `Track type "${trackType}" requires a valid mediaAssetId.`,
      });
    }
  } else if (!isSafeId(raw.mediaAssetId)) {
    issues.push({ path: `${basePath}.mediaAssetId`, message: 'Invalid mediaAssetId.' });
  } else {
    const asset = assetMap.get(raw.mediaAssetId);
    if (!asset) {
      issues.push({
        path: `${basePath}.mediaAssetId`,
        message: `Referenced MediaAsset "${raw.mediaAssetId}" does not exist in project.`,
      });
    } else {
      const allowedTypes = TRACK_COMPATIBLE_MEDIA_TYPES[trackType];
      if (!allowedTypes.has(asset.mediaType)) {
        issues.push({
          path: `${basePath}.mediaAssetId`,
          message: `MediaAsset type "${asset.mediaType}" is incompatible with track type "${trackType}".`,
        });
      }
      if (
        typeof raw.sourceEnd === 'number' &&
        Number.isFinite(raw.sourceEnd) &&
        asset.duration > 0 &&
        raw.sourceEnd > asset.duration + 1
      ) {
        issues.push({
          path: `${basePath}.sourceEnd`,
          message: `sourceEnd (${raw.sourceEnd}) exceeds asset duration (${asset.duration}).`,
        });
      }
    }
  }

  if (!isFiniteNonNegative(raw.timelineStart)) {
    issues.push({ path: `${basePath}.timelineStart`, message: 'timelineStart must be >= 0.' });
  }
  if (!isFiniteNonNegative(raw.sourceStart)) {
    issues.push({ path: `${basePath}.sourceStart`, message: 'sourceStart must be >= 0.' });
  }
  if (!isFinitePositive(raw.sourceEnd)) {
    issues.push({ path: `${basePath}.sourceEnd`, message: 'sourceEnd must be > 0.' });
  }
  if (
    typeof raw.sourceStart === 'number' &&
    typeof raw.sourceEnd === 'number' &&
    Number.isFinite(raw.sourceStart) &&
    Number.isFinite(raw.sourceEnd) &&
    raw.sourceEnd <= raw.sourceStart
  ) {
    issues.push({ path: `${basePath}.sourceEnd`, message: 'sourceEnd must be greater than sourceStart.' });
  }
  if (
    typeof raw.playbackSpeed !== 'number' ||
    !Number.isFinite(raw.playbackSpeed) ||
    raw.playbackSpeed <= 0.1 ||
    raw.playbackSpeed > 8
  ) {
    issues.push({ path: `${basePath}.playbackSpeed`, message: 'playbackSpeed must be in (0.1, 8].' });
  }

  const tf = raw.transform;
  if (!isPlainObject(tf)) {
    issues.push({ path: `${basePath}.transform`, message: 'transform must be a plain object.' });
  } else {
    const finiteCoords =
      typeof tf.x === 'number' &&
      Number.isFinite(tf.x) &&
      typeof tf.y === 'number' &&
      Number.isFinite(tf.y) &&
      typeof tf.rotationDeg === 'number' &&
      Number.isFinite(tf.rotationDeg);
    const validScale = isFinitePositive(tf.scaleX) && isFinitePositive(tf.scaleY);
    const validOpacity =
      typeof tf.opacity === 'number' &&
      Number.isFinite(tf.opacity) &&
      tf.opacity >= 0 &&
      tf.opacity <= 1;

    if (!finiteCoords || !validScale || !validOpacity) {
      issues.push({
        path: `${basePath}.transform`,
        message:
          'transform requires finite x/y/rotationDeg, positive finite scaleX/scaleY, and finite opacity in [0, 1].',
      });
    }
  }

  if (!Array.isArray(raw.effects)) {
    issues.push({ path: `${basePath}.effects`, message: 'effects must be an array.' });
  } else {
    raw.effects.forEach((fx, idx) => {
      if (!isPlainObject(fx)) {
        issues.push({ path: `${basePath}.effects[${idx}]`, message: 'Effect must be a plain object.' });
        return;
      }
      if (!isSafeId(fx.id)) {
        issues.push({ path: `${basePath}.effects[${idx}].id`, message: 'Invalid effect id.' });
      }
      if (typeof fx.type !== 'string' || !VALID_EFFECT_TYPES.has(fx.type as ClipEffect['type'])) {
        issues.push({
          path: `${basePath}.effects[${idx}].type`,
          message: 'Unsupported clip effect type.',
        });
      }
      if (typeof fx.enabled !== 'boolean') {
        issues.push({
          path: `${basePath}.effects[${idx}].enabled`,
          message: 'Effect enabled flag must be a boolean.',
        });
      }
      if (!isPlainObject(fx.params)) {
        issues.push({
          path: `${basePath}.effects[${idx}].params`,
          message: 'Effect params must be a plain object.',
        });
      } else {
        const seen = new WeakSet<object>([fx.params]);
        for (const [paramKey, paramVal] of Object.entries(fx.params)) {
          validateEffectParamValue(
            paramVal,
            `${basePath}.effects[${idx}].params.${paramKey}`,
            1,
            seen,
            issues,
          );
        }
      }
    });
  }

  const musicViolation = findMusicPolicyViolation(raw, basePath);
  if (musicViolation) {
    issues.push({ path: basePath, message: musicViolation });
  }

  if (issues.length > 0) return { ok: false, issues };
  return { ok: true, value: raw as unknown as Clip };
}

export function validateTrack(
  raw: unknown,
  assetMap: ReadonlyMap<string, MediaAsset>,
  seenClipIds: Set<string>,
  basePath = 'track',
): ValidationResult<Track> {
  const issues: ValidationIssue[] = [];
  if (!isPlainObject(raw)) {
    return { ok: false, issues: [{ path: basePath, message: 'Expected a plain object.' }] };
  }

  if (!isSafeId(raw.id)) {
    issues.push({ path: `${basePath}.id`, message: 'Invalid safe track id.' });
  }
  if (typeof raw.type !== 'string' || !VALID_TRACK_TYPES.has(raw.type as TrackType)) {
    issues.push({
      path: `${basePath}.type`,
      message: 'Unsupported track type (video, image, audio_speech, audio_sfx, text, overlay).',
    });
  }
  if (typeof raw.name !== 'string' || raw.name.trim().length === 0 || raw.name.length > 120) {
    issues.push({ path: `${basePath}.name`, message: 'Track name must be 1..120 characters.' });
  }
  if (!Number.isInteger(raw.order) || (raw.order as number) < 0) {
    issues.push({ path: `${basePath}.order`, message: 'Track order must be an integer >= 0.' });
  }
  if (typeof raw.muted !== 'boolean' || typeof raw.locked !== 'boolean' || typeof raw.visible !== 'boolean') {
    issues.push({ path: `${basePath}`, message: 'muted, locked, and visible must be booleans.' });
  }

  if (!Array.isArray(raw.clips)) {
    issues.push({ path: `${basePath}.clips`, message: 'clips must be an array.' });
  } else if (typeof raw.type === 'string' && VALID_TRACK_TYPES.has(raw.type as TrackType)) {
    const validatedClips: Clip[] = [];
    raw.clips.forEach((clip, idx) => {
      const result = validateClip(clip, raw.type as TrackType, assetMap, `${basePath}.clips[${idx}]`);
      if (!result.ok) {
        issues.push(...result.issues);
      } else {
        if (seenClipIds.has(result.value.id)) {
          issues.push({
            path: `${basePath}.clips[${idx}].id`,
            message: `Duplicate clip id "${result.value.id}".`,
          });
        } else {
          seenClipIds.add(result.value.id);
          validatedClips.push(result.value);
        }
      }
    });

    // Enforce non-overlapping clip intervals within video/audio tracks.
    if (
      raw.type === 'video' ||
      raw.type === 'audio_speech' ||
      raw.type === 'audio_sfx'
    ) {
      const sorted = [...validatedClips].sort((a, b) => a.timelineStart - b.timelineStart);
      for (let i = 1; i < sorted.length; i += 1) {
        const prev = sorted[i - 1];
        const curr = sorted[i];
        const prevEnd = prev.timelineStart + computeClipTimelineDuration(prev);
        if (curr.timelineStart < prevEnd) {
          issues.push({
            path: `${basePath}.clips`,
            message: `Overlapping clips "${prev.id}" and "${curr.id}" on track "${String(raw.id)}".`,
          });
        }
      }
    }
  }

  const musicViolation = findMusicPolicyViolation(raw.name, `${basePath}.name`);
  if (musicViolation) {
    issues.push({ path: `${basePath}.name`, message: musicViolation });
  }

  if (issues.length > 0) return { ok: false, issues };
  return { ok: true, value: raw as unknown as Track };
}

export function validateProjectDocument(raw: unknown): ValidationResult<ProjectDocument> {
  const issues: ValidationIssue[] = [];
  if (!isPlainObject(raw)) {
    return { ok: false, issues: [{ path: 'project', message: 'Expected a plain project object.' }] };
  }

  if (!isSafeId(raw.id)) {
    issues.push({ path: 'project.id', message: 'Invalid safe project identifier.' });
  }
  if (typeof raw.name !== 'string' || raw.name.trim().length === 0 || raw.name.length > 160) {
    issues.push({ path: 'project.name', message: 'Project name must be 1..160 characters.' });
  }
  if (!isFiniteNonNegative(raw.createdAt) || !isFiniteNonNegative(raw.updatedAt)) {
    issues.push({ path: 'project.timestamps', message: 'createdAt and updatedAt must be finite numbers >= 0.' });
  }
  if (
    typeof raw.createdAt === 'number' &&
    typeof raw.updatedAt === 'number' &&
    raw.updatedAt < raw.createdAt
  ) {
    issues.push({ path: 'project.updatedAt', message: 'updatedAt cannot precede createdAt.' });
  }
  if (!Number.isInteger(raw.version) || (raw.version as number) < 1) {
    issues.push({ path: 'project.version', message: 'version must be an integer >= 1.' });
  }

  const settings = raw.settings;
  if (!isPlainObject(settings)) {
    issues.push({ path: 'project.settings', message: 'settings must be a plain object.' });
  } else {
    if (!isFinitePositive(settings.width) || !isFinitePositive(settings.height)) {
      issues.push({ path: 'project.settings.dimensions', message: 'width and height must be positive.' });
    }
    if (!isFinitePositive(settings.frameRate) || (settings.frameRate as number) > 120) {
      issues.push({ path: 'project.settings.frameRate', message: 'frameRate must be in (0, 120].' });
    }
    if (typeof settings.aspectRatio !== 'string' || !VALID_ASPECT_RATIOS.has(settings.aspectRatio as AspectRatioPreset)) {
      issues.push({ path: 'project.settings.aspectRatio', message: 'Unsupported aspect ratio preset.' });
    }
    if (typeof settings.editingMode !== 'string' || !VALID_EDITING_MODES.has(settings.editingMode as EditingMode)) {
      issues.push({ path: 'project.settings.editingMode', message: 'Unsupported editing mode.' });
    }
    if (typeof settings.category !== 'string' || !VALID_CATEGORIES.has(settings.category as EditingCategory)) {
      issues.push({ path: 'project.settings.category', message: 'Unsupported project category.' });
    }
    if (typeof settings.allowCloudProcessing !== 'boolean') {
      issues.push({ path: 'project.settings.allowCloudProcessing', message: 'allowCloudProcessing must be boolean.' });
    }
  }

  const assetMap = new Map<string, MediaAsset>();
  if (!Array.isArray(raw.mediaAssets)) {
    issues.push({ path: 'project.mediaAssets', message: 'mediaAssets must be an array.' });
  } else {
    raw.mediaAssets.forEach((asset, idx) => {
      const res = validateMediaAsset(asset, `project.mediaAssets[${idx}]`);
      if (!res.ok) {
        issues.push(...res.issues);
      } else if (assetMap.has(res.value.id)) {
        issues.push({
          path: `project.mediaAssets[${idx}].id`,
          message: `Duplicate mediaAsset id "${res.value.id}".`,
        });
      } else {
        assetMap.set(res.value.id, res.value);
      }
    });
  }

  const seenTrackIds = new Set<string>();
  const seenClipIds = new Set<string>();
  const validatedTracks: Track[] = [];
  let tracksValid = true;
  if (!Array.isArray(raw.tracks)) {
    tracksValid = false;
    issues.push({ path: 'project.tracks', message: 'tracks must be an array.' });
  } else {
    raw.tracks.forEach((track, idx) => {
      const res = validateTrack(track, assetMap, seenClipIds, `project.tracks[${idx}]`);
      if (!res.ok) {
        tracksValid = false;
        issues.push(...res.issues);
      } else if (seenTrackIds.has(res.value.id)) {
        tracksValid = false;
        issues.push({
          path: `project.tracks[${idx}].id`,
          message: `Duplicate track id "${res.value.id}".`,
        });
      } else {
        seenTrackIds.add(res.value.id);
        validatedTracks.push(res.value);
      }
    });
  }

  if (!isFiniteNonNegative(raw.duration)) {
    issues.push({ path: 'project.duration', message: 'duration must be a finite number >= 0.' });
  } else if (tracksValid) {
    const expectedDuration = recomputeProjectDuration(validatedTracks);
    if (raw.duration !== expectedDuration) {
      issues.push({
        path: 'project.duration',
        message: `duration (${raw.duration}) does not match recomputed track duration (${expectedDuration}).`,
      });
    }
  }

  if (!isPlainObject(raw.metadata)) {
    issues.push({ path: 'project.metadata', message: 'metadata must be a plain object.' });
  } else if (
    !Number.isInteger(raw.metadata.schemaVersion) ||
    (raw.metadata.schemaVersion as number) < 1
  ) {
    issues.push({
      path: 'project.metadata.schemaVersion',
      message: 'metadata.schemaVersion must be an integer >= 1.',
    });
  }

  const musicViolation = findMusicPolicyViolation(raw, 'project');
  if (musicViolation) {
    issues.push({ path: 'project', message: musicViolation });
  }

  if (issues.length > 0) return { ok: false, issues };
  return { ok: true, value: raw as unknown as ProjectDocument };
}

export function validateEditingPlan(raw: unknown): ValidationResult<EditingPlan> {
  const issues: ValidationIssue[] = [];
  if (!isPlainObject(raw)) {
    return { ok: false, issues: [{ path: 'plan', message: 'Expected a plain EditingPlan object.' }] };
  }

  if (!isSafeId(raw.id)) {
    issues.push({ path: 'plan.id', message: 'Invalid safe plan id.' });
  }
  if (!isSafeId(raw.projectId)) {
    issues.push({ path: 'plan.projectId', message: 'Invalid safe projectId.' });
  }
  if (typeof raw.rationale !== 'string' || raw.rationale.length > 4000) {
    issues.push({ path: 'plan.rationale', message: 'rationale must be a string <= 4000 chars.' });
  }
  if (typeof raw.status !== 'string' || !VALID_PLAN_STATUSES.has(raw.status as EditingPlanStatus)) {
    issues.push({ path: 'plan.status', message: 'Invalid EditingPlan status.' });
  }
  if (!isFiniteNonNegative(raw.createdAt)) {
    issues.push({ path: 'plan.createdAt', message: 'createdAt must be a finite number >= 0.' });
  }

  if (!Array.isArray(raw.operations)) {
    issues.push({ path: 'plan.operations', message: 'operations must be an array.' });
  } else {
    raw.operations.forEach((op, idx) => {
      if (!isPlainObject(op)) {
        issues.push({ path: `plan.operations[${idx}]`, message: 'Operation must be a plain object.' });
        return;
      }
      if (!isSafeId(op.id)) {
        issues.push({ path: `plan.operations[${idx}].id`, message: 'Invalid operation id.' });
      }
      if (
        typeof op.type !== 'string' ||
        !VALID_OPERATION_TYPES.has(op.type as EditingOperation['type'])
      ) {
        issues.push({
          path: `plan.operations[${idx}].type`,
          message: 'Unsupported editing operation type.',
        });
      }
      if (!isPlainObject(op.params)) {
        issues.push({ path: `plan.operations[${idx}].params`, message: 'params must be a plain object.' });
      } else {
        const seen = new WeakSet<object>([op.params]);
        for (const [paramKey, paramVal] of Object.entries(op.params)) {
          validatePlanParamValue(
            paramVal,
            `plan.operations[${idx}].params.${paramKey}`,
            1,
            seen,
            issues,
          );
        }
      }
    });
  }

  const musicViolation = findMusicPolicyViolation(raw, 'plan');
  if (musicViolation) {
    issues.push({ path: 'plan', message: musicViolation });
  }

  if (issues.length > 0) return { ok: false, issues };
  return { ok: true, value: raw as unknown as EditingPlan };
}

export function createProjectDocument(input: {
  id: string;
  name: string;
  settings?: Partial<ProjectSettings>;
  language?: 'en' | 'de' | 'ar';
  nowMs?: number;
}): ProjectDocument {
  const now = input.nowMs ?? Date.now();
  const doc: ProjectDocument = {
    id: input.id,
    name: input.name.trim(),
    createdAt: now,
    updatedAt: now,
    version: 1,
    settings: {
      ...DEFAULT_PROJECT_SETTINGS,
      ...input.settings,
    },
    mediaAssets: [],
    tracks: [
      {
        id: 'track-video-main',
        type: 'video',
        name: 'Main Video',
        order: 0,
        muted: false,
        locked: false,
        visible: true,
        clips: [],
      },
      {
        id: 'track-audio-speech',
        type: 'audio_speech',
        name: 'Speech Audio',
        order: 1,
        muted: false,
        locked: false,
        visible: true,
        clips: [],
      },
      {
        id: 'track-text-overlay',
        type: 'text',
        name: 'Text & Subtitles',
        order: 2,
        muted: false,
        locked: false,
        visible: true,
        clips: [],
      },
    ],
    duration: 0,
    metadata: {
      schemaVersion: PROJECT_SCHEMA_VERSION,
      language: input.language,
      autosaveRevision: 0,
    },
  };

  const validation = validateProjectDocument(doc);
  if (!validation.ok) {
    throw new Error(
      `Invalid ProjectDocument: ${validation.issues.map((i) => `${i.path}: ${i.message}`).join('; ')}`,
    );
  }
  return doc;
}
