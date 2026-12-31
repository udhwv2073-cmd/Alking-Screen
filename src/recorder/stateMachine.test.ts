import { classifyInterruption } from './stateMachine';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeElapsedDurationMs,
  initialRecorderSnapshot,
  mapRecorderError,
  transitionRecorderState,
} from './stateMachine';

test('countdown can start and cancel safely back to idle', () => {
  const counting = transitionRecorderState(initialRecorderSnapshot, {
    type: 'START_COUNTDOWN',
  });
  assert.equal(counting.state, 'countdown');

  const cancelled = transitionRecorderState(counting, {
    type: 'CANCEL_COUNTDOWN',
  });
  assert.equal(cancelled.state, 'idle');
});

test('elapsed timer excludes paused duration accurately', () => {
  const started = transitionRecorderState(initialRecorderSnapshot, {
    type: 'START_RECORDING',
    nowMs: 1_000,
  });
  assert.equal(computeElapsedDurationMs(started, 4_500), 3_500);

  const paused = transitionRecorderState(started, {
    type: 'PAUSE',
    nowMs: 5_000,
  });
  assert.equal(paused.state, 'paused');
  assert.equal(computeElapsedDurationMs(paused, 12_000), 4_000);

  const resumed = transitionRecorderState(paused, {
    type: 'RESUME',
    nowMs: 15_000,
  });
  assert.equal(resumed.state, 'recording');
  assert.equal(computeElapsedDurationMs(resumed, 17_000), 6_000);
});

test('byte updates persist across recording, pause, and stopping', () => {
  const rec = transitionRecorderState(initialRecorderSnapshot, {
    type: 'START_RECORDING',
    nowMs: 0,
  });
  const withBytes = transitionRecorderState(rec, {
    type: 'UPDATE_BYTES',
    bytes: 2_048_000,
  });
  assert.equal(withBytes.recordedBytes, 2_048_000);

  const stopping = transitionRecorderState(withBytes, { type: 'BEGIN_STOP' });
  assert.equal(stopping.state, 'stopping');
  assert.equal(stopping.recordedBytes, 2_048_000);

  const complete = transitionRecorderState(stopping, { type: 'COMPLETE' });
  assert.equal(complete.state, 'idle');
  assert.equal(complete.recordedBytes, 0);
});

test('mapRecorderError handles consent cancellation and quota exceeded', () => {
  assert.equal(
    mapRecorderError({ name: 'NotAllowedError', message: 'Cancelled' }).code,
    'consent_cancelled',
  );
  assert.equal(
    mapRecorderError({ name: 'QuotaExceededError', message: 'Disk full' }).code,
    'storage_quota_exceeded',
  );
  assert.equal(
    mapRecorderError({ name: 'NotSupportedError', message: 'Missing API' }).code,
    'not_supported',
  );
});

test('invalid lifecycle transitions are safely ignored', () => {
  // Cannot jump directly into saving or complete from idle.
  assert.equal(
    transitionRecorderState(initialRecorderSnapshot, { type: 'BEGIN_SAVE' }).state,
    'idle',
  );
  assert.equal(
    transitionRecorderState(initialRecorderSnapshot, { type: 'COMPLETE' }).state,
    'idle',
  );

  const recording = transitionRecorderState(initialRecorderSnapshot, {
    type: 'START_RECORDING',
    nowMs: 1_000,
  });
  // Duplicate START_RECORDING does not reset startedAtMs.
  const duplicateStart = transitionRecorderState(recording, {
    type: 'START_RECORDING',
    nowMs: 9_999,
  });
  assert.equal(duplicateStart.startedAtMs, 1_000);

  // Non-finite byte counts are ignored.
  const badBytes = transitionRecorderState(recording, {
    type: 'UPDATE_BYTES',
    bytes: Number.NaN,
  });
  assert.equal(badBytes.recordedBytes, 0);

  // Cannot restart directly from paused, stopping, or saving.
  const paused = transitionRecorderState(recording, { type: 'PAUSE', nowMs: 2_000 });
  assert.equal(
    transitionRecorderState(paused, { type: 'START_RECORDING', nowMs: 5_000 }).state,
    'paused',
  );
  const stopping = transitionRecorderState(paused, { type: 'BEGIN_STOP' });
  assert.equal(
    transitionRecorderState(stopping, { type: 'START_RECORDING', nowMs: 6_000 }).state,
    'stopping',
  );
  const saving = transitionRecorderState(stopping, { type: 'BEGIN_SAVE' });
  assert.equal(
    transitionRecorderState(saving, { type: 'START_RECORDING', nowMs: 7_000 }).state,
    'saving',
  );

  // Cannot silently COMPLETE from an error state.
  const errored = transitionRecorderState(recording, {
    type: 'FAIL',
    error: { code: 'encoder_error', message: 'Boom' },
  });
  assert.equal(
    transitionRecorderState(errored, { type: 'COMPLETE' }).state,
    'error',
  );
});

test('mapRecorderError maps structured native error codes and sanitizes internal paths', () => {
  assert.equal(
    mapRecorderError({ code: 'stop_in_progress', message: 'Stopping' }).code,
    'stop_in_progress',
  );
  assert.equal(
    mapRecorderError({ code: 'recording_finalize_failed', message: 'Bad mp4' }).code,
    'recording_finalize_failed',
  );
  assert.equal(
    mapRecorderError({ code: 'mic_permission_denied', message: 'Denied' }).code,
    'mic_permission_denied',
  );
  assert.equal(
    mapRecorderError({ code: 'already_recording', message: 'Busy' }).code,
    'encoder_error',
  );

  const leaked = mapRecorderError({
    code: 'recording_finalize_failed',
    message: 'ENOENT /storage/emulated/0/Android/data/com.alking/file.mp4',
  });
  assert.equal(leaked.message.includes('/storage/emulated'), false);
  assert.equal(leaked.code, 'recording_finalize_failed');

  const stack = mapRecorderError({
    message: 'Boom at startRecording (nativeBridge.ts:12)',
  });
  assert.equal(stack.message, 'Unable to complete screen recording.');
});

test('countdown can follow web consent, and an idle UI can adopt a paused native session', () => {
  const consent = transitionRecorderState(initialRecorderSnapshot, { type: 'REQUEST_CONSENT' });
  const counting = transitionRecorderState(consent, { type: 'START_COUNTDOWN' });
  assert.equal(counting.state, 'countdown');
  assert.equal(
    transitionRecorderState(counting, { type: 'START_RECORDING', nowMs: 1 }).state,
    'recording',
  );

  const adopted = transitionRecorderState(
    transitionRecorderState(initialRecorderSnapshot, { type: 'START_RECORDING', nowMs: 1_000 }),
    { type: 'PAUSE', nowMs: 6_000 },
  );
  assert.equal(adopted.state, 'paused');
  assert.equal(computeElapsedDurationMs(adopted, 99_000), 5_000);
});

test('interruptions lead to advice that fits their cause', () => {
  assert.equal(
    classifyInterruption('Insufficient storage space to start screen recording.'),
    'low_storage',
  );
  assert.equal(classifyInterruption('Failed to initialize screen video encoder.'), 'encoder_error');
  assert.equal(classifyInterruption('Failed to start recording: boom'), 'encoder_error');
  assert.equal(classifyInterruption('System denied MediaProjection session.'), 'permission_denied');
  assert.equal(classifyInterruption('Stopped by Android system controls.'), 'interrupted');
});
