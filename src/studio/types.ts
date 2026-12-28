/**
 * Non-destructive project, media, track, clip, and editing-plan contracts for
 * Alking Screen Recorder + Alking AI Studio.
 *
 * Original imported media assets and screen recordings are immutable; every
 * edit is stored as structured project metadata referencing mediaAssetId.
 */

export const PROJECT_SCHEMA_VERSION = 1 as const;

export type MediaAssetType = 'video' | 'image' | 'audio_speech' | 'audio_sfx';

export type TrackType =
  | 'video'
  | 'image'
  | 'audio_speech'
  | 'audio_sfx'
  | 'text'
  | 'overlay';

export type AspectRatioPreset = '16:9' | '9:16' | '1:1' | '4:5' | 'custom';

export type EditingMode = 'quick' | 'smart' | 'professional';

export type EditingCategory =
  | 'gaming'
  | 'education'
  | 'tutorial'
  | 'programming'
  | 'presentation'
  | 'social'
  | 'explainer'
  | 'general';

export interface StorageReference {
  kind: 'indexeddb_recording' | 'indexeddb_media' | 'native_file' | 'server_temp';
  refId: string;
  mimeType: string;
  checksumSha256?: string;
}

export interface MediaAsset {
  id: string;
  originalFilename: string;
  mediaType: MediaAssetType;
  duration: number; // milliseconds (0 for still images)
  width: number;
  height: number;
  frameRate: number;
  fileSize: number; // bytes
  storageReference: StorageReference;
  metadata: Record<string, string | number | boolean | null>;
}

export interface ClipTransform {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  rotationDeg: number;
  opacity: number; // 0..1
}

export interface ClipEffect {
  id: string;
  type:
    | 'crop'
    | 'color_adjust'
    | 'lut'
    | 'chroma_key'
    | 'mask'
    | 'stabilize'
    | 'blur'
    | 'fade_in'
    | 'fade_out'
    | 'voice_enhance'
    | 'noise_reduction'
    | 'volume_normalize'
    | 'equalizer'
    | 'compressor'
    | 'transition';
  enabled: boolean;
  params: Record<string, string | number | boolean>;
}

export interface Clip {
  id: string;
  mediaAssetId: string | null; // null permitted only for text/overlay graphic clips
  timelineStart: number; // ms
  sourceStart: number; // ms
  sourceEnd: number; // ms
  playbackSpeed: number; // > 0
  transform: ClipTransform;
  effects: ClipEffect[];
  label?: string;
  textContent?: string;
}

export interface Track {
  id: string;
  type: TrackType;
  name: string;
  order: number;
  muted: boolean;
  locked: boolean;
  visible: boolean;
  clips: Clip[];
}

export interface ProjectSettings {
  width: number;
  height: number;
  frameRate: number;
  aspectRatio: AspectRatioPreset;
  editingMode: EditingMode;
  category: EditingCategory;
  allowCloudProcessing: boolean;
}

export interface ProjectDocument {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  version: number;
  settings: ProjectSettings;
  mediaAssets: MediaAsset[];
  tracks: Track[];
  duration: number; // ms, derived from clip extents
  metadata: {
    schemaVersion: number;
    description?: string;
    language?: 'en' | 'de' | 'ar';
    tags?: string[];
    autosaveRevision?: number;
  };
}

export type EditingOperationType =
  | 'add_clip'
  | 'trim_clip'
  | 'split_clip'
  | 'move_clip'
  | 'remove_clip'
  | 'set_speed'
  | 'set_transform'
  | 'add_effect'
  | 'add_text_overlay'
  | 'add_subtitle_cue'
  | 'remove_silence_segment'
  | 'apply_voice_enhancement'
  | 'set_aspect_ratio';

export interface EditingOperation {
  id: string;
  type: EditingOperationType;
  targetTrackId?: string;
  targetClipId?: string;
  params: Record<string, unknown>;
}

export type EditingPlanStatus =
  | 'draft'
  | 'pending_approval'
  | 'approved'
  | 'applied'
  | 'rejected';

export interface EditingPlan {
  id: string;
  projectId: string;
  operations: EditingOperation[];
  rationale: string;
  status: EditingPlanStatus;
  createdAt: number;
}

export interface ValidationIssue {
  path: string;
  message: string;
}

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; issues: ValidationIssue[] };

export interface StudioStorageQuotaInfo {
  freeBytes: number | null;
  totalBytes: number | null;
  usageBytes: number | null;
}
