import type { RecorderError, RecorderErrorCode, ScreenRecorderState } from './types';

export interface RecorderStateSnapshot {
  state: ScreenRecorderState;
  error: RecorderError | null;
  startedAtMs: number | null;
  pausedAtMs: number | null;
  accumulatedPausedMs: number;
  recordedBytes: number;
}

export type RecorderTransitionEvent =
  | { type: 'START_COUNTDOWN' }
  | { type: 'CANCEL_COUNTDOWN' }
  | { type: 'REQUEST_CONSENT' }
  | { type: 'START_RECORDING'; nowMs: number }
  | { type: 'PAUSE'; nowMs: number }
  | { type: 'RESUME'; nowMs: number }
  | { type: 'UPDATE_BYTES'; bytes: number }
  | { type: 'BEGIN_STOP' }
  | { type: 'BEGIN_SAVE' }
  | { type: 'COMPLETE' }
  | { type: 'FAIL'; error: RecorderError };

export const initialRecorderSnapshot: RecorderStateSnapshot = {
  state: 'idle',
  error: null,
  startedAtMs: null,
  pausedAtMs: null,
  accumulatedPausedMs: 0,
  recordedBytes: 0,
};

export function transitionRecorderState(
  current: RecorderStateSnapshot,
  event: RecorderTransitionEvent,
): RecorderStateSnapshot {
  switch (event.type) {
    case 'START_COUNTDOWN':
      // Web asks for consent first, because the prompt needs a fresh user gesture.
      if (
        current.state !== 'idle' &&
        current.state !== 'error' &&
        current.state !== 'requesting_consent'
      ) {
        return current;
      }
      return {
        ...initialRecorderSnapshot,
        state: 'countdown',
      };
    case 'CANCEL_COUNTDOWN':
      if (current.state !== 'countdown') return current;
      return initialRecorderSnapshot;
    case 'REQUEST_CONSENT':
      if (
        current.state !== 'idle' &&
        current.state !== 'countdown' &&
        current.state !== 'error'
      ) {
        return current;
      }
      return {
        ...initialRecorderSnapshot,
        state: 'requesting_consent',
      };
    case 'START_RECORDING':
      if (
        current.state === 'stopping' ||
        current.state === 'saving' ||
        current.state === 'recording' ||
        current.state === 'paused'
      ) {
        return current;
      }
      return {
        state: 'recording',
        error: null,
        startedAtMs: event.nowMs,
        pausedAtMs: null,
        accumulatedPausedMs: 0,
        recordedBytes: 0,
      };
    case 'PAUSE':
      if (current.state !== 'recording') return current;
      return {
        ...current,
        state: 'paused',
        pausedAtMs: event.nowMs,
      };
    case 'RESUME':
      if (current.state !== 'paused' || current.pausedAtMs === null) {
        return current;
      }
      return {
        ...current,
        state: 'recording',
        accumulatedPausedMs:
          current.accumulatedPausedMs + Math.max(0, event.nowMs - current.pausedAtMs),
        pausedAtMs: null,
      };
    case 'UPDATE_BYTES':
      if (
        current.state !== 'recording' &&
        current.state !== 'paused' &&
        current.state !== 'stopping'
      ) {
        return current;
      }
      if (!Number.isFinite(event.bytes)) {
        return current;
      }
      return {
        ...current,
        recordedBytes: Math.max(0, event.bytes),
      };
    case 'BEGIN_STOP':
      if (current.state !== 'recording' && current.state !== 'paused') {
        return current;
      }
      return {
        ...current,
        state: 'stopping',
      };
    case 'BEGIN_SAVE':
      if (current.state !== 'stopping') {
        return current;
      }
      return {
        ...current,
        state: 'saving',
      };
    case 'COMPLETE':
      if (
        current.state !== 'saving' &&
        current.state !== 'stopping' &&
        current.state !== 'recording' &&
        current.state !== 'paused'
      ) {
        return current;
      }
      return initialRecorderSnapshot;
    case 'FAIL':
      return {
        ...initialRecorderSnapshot,
        state: 'error',
        error: event.error,
      };
    default:
      return current;
  }
}

export function computeElapsedDurationMs(
  snapshot: RecorderStateSnapshot,
  nowMs: number,
): number {
  if (snapshot.startedAtMs === null) return 0;
  const referenceMs =
    snapshot.state === 'paused' && snapshot.pausedAtMs !== null
      ? snapshot.pausedAtMs
      : nowMs;
  return Math.max(0, referenceMs - snapshot.startedAtMs - snapshot.accumulatedPausedMs);
}

const KNOWN_ERROR_MESSAGES: Partial<Record<RecorderErrorCode, string>> = {
  not_supported: 'Screen recording is not supported on this device or browser.',
  insecure_context: 'Screen recording requires a secure HTTPS context.',
  consent_cancelled: 'Screen capture consent was cancelled.',
  permission_denied: 'Permission is required to start screen recording.',
  mic_permission_denied: 'Microphone permission was denied.',
  encoder_error: 'The video encoder encountered an unexpected error.',
  storage_quota_exceeded: 'Not enough storage space to save this recording.',
  low_storage: 'Available storage is too low to continue recording.',
  stop_in_progress: 'Recording is already finalizing.',
  recording_finalize_failed: 'Unable to finalize the recorded video file.',
  invalid_recording_id: 'The requested recording identifier is invalid.',
  delete_failed: 'Unable to delete the recording file.',
  share_failed: 'Unable to share the recording file.',
  interrupted: 'Screen recording was interrupted by the system.',
  edit_busy: 'Another recording or edit is in progress.',
  edit_cancelled: 'The edit was cancelled.',
  edit_failed: 'Unable to edit this recording.',
  no_size_gain: 'This recording is already compact.',
  mic_unavailable: 'The microphone could not be opened.',
};

/** Finds the cause behind the service's reason, so the user gets advice that fits. */
export function classifyInterruption(reason: string): RecorderErrorCode {
  if (/storage/i.test(reason)) return 'low_storage';
  if (/encoder|failed to start/i.test(reason)) return 'encoder_error';
  if (/consent|denied/i.test(reason)) return 'permission_denied';
  return 'interrupted';
}

const BY_NAME: Record<string, RecorderErrorCode> = {
  NotAllowedError: 'consent_cancelled',
  AbortError: 'consent_cancelled',
  PermissionDeniedError: 'permission_denied',
  SecurityError: 'insecure_context',
  QuotaExceededError: 'storage_quota_exceeded',
  NotSupportedError: 'not_supported',
  InvalidStateError: 'encoder_error',
};

const BY_CODE: Record<string, RecorderErrorCode> = {
  not_supported: 'not_supported',
  insecure_context: 'insecure_context',
  consent_cancelled: 'consent_cancelled',
  permission_denied: 'permission_denied',
  mic_permission_denied: 'mic_permission_denied',
  encoder_error: 'encoder_error',
  storage_quota_exceeded: 'storage_quota_exceeded',
  low_storage: 'low_storage',
  stop_in_progress: 'stop_in_progress',
  recording_finalize_failed: 'recording_finalize_failed',
  invalid_recording_id: 'invalid_recording_id',
  delete_failed: 'delete_failed',
  share_failed: 'share_failed',
  interrupted: 'interrupted',
  already_recording: 'encoder_error',
  edit_busy: 'edit_busy',
  edit_cancelled: 'edit_cancelled',
  edit_failed: 'edit_failed',
  no_size_gain: 'no_size_gain',
  mic_unavailable: 'mic_unavailable',
};

function sanitizeErrorMessage(raw: string, fallback: string): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 220) return fallback;
  // Avoid leaking stack traces or filesystem paths to the UI.
  if (/\bat\s+\S+\s*\(|file:\/\/|\/data\/user\/|\/storage\/emulated\//i.test(trimmed)) {
    return fallback;
  }
  return trimmed;
}

export function mapRecorderError(err: unknown): RecorderError {
  if (err && typeof err === 'object') {
    const rawCode = 'code' in err ? String((err as { code: unknown }).code) : '';
    const name = 'name' in err ? String((err as { name: unknown }).name) : '';
    const message =
      'message' in err ? String((err as { message: unknown }).message) : '';

    const code = BY_CODE[rawCode] ?? BY_NAME[name] ?? 'unknown';
    const fallback =
      KNOWN_ERROR_MESSAGES[code] ?? 'Unable to complete screen recording.';
    return {
      code,
      rawName: rawCode || name || undefined,
      message: sanitizeErrorMessage(message, fallback),
    };
  }
  return {
    code: 'unknown',
    message:
      typeof err === 'string'
        ? sanitizeErrorMessage(err, 'Unable to complete screen recording.')
        : 'Unable to complete screen recording.',
  };
}
