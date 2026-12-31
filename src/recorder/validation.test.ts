import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_RECORDER_SETTINGS } from './config.ts';
import {
  findOrphanedBlobKeys,
  isTempOrPartialRecordingName,
  isValidRecordingMetadata,
  normalizeNativeRecordingFile,
  patchWebmHeaderBytes,
  sanitizeRecorderSettings,
} from './validation.ts';

function buildSyntheticWebmHeader(options: {
  unknownSegmentSize?: boolean;
  includeSeekHeadBeforeInfo?: boolean;
  includeSeekHeadAfterInfo?: boolean;
  durationBytes?: 0 | 4 | 8;
  initialDuration?: number;
  timecodeScaleNs?: number;
  infoPaddingBytes?: number;
}): Uint8Array {
  const {
    unknownSegmentSize = true,
    includeSeekHeadBeforeInfo = false,
    includeSeekHeadAfterInfo = false,
    durationBytes = 0,
    initialDuration = 0,
    timecodeScaleNs = 1_000_000,
    infoPaddingBytes = 0,
  } = options;

  // Minimal EBML header: 1A 45 DF A3 84 42 86 81 01
  const ebml = [0x1a, 0x45, 0xdf, 0xa3, 0x84, 0x42, 0x86, 0x81, 0x01];
  const segmentHeader = unknownSegmentSize
    ? [0x18, 0x53, 0x80, 0x67, 0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]
    : [0x18, 0x53, 0x80, 0x67, 0x80 | 64];

  const seekHead = [0x11, 0x4d, 0x9b, 0x74, 0x82, 0x00, 0x00];

  // TimecodeScale element: 2A D7 B1 84 <uint32be>
  const scaleElem = new Uint8Array(8);
  scaleElem[0] = 0x2a;
  scaleElem[1] = 0xd7;
  scaleElem[2] = 0xb1;
  scaleElem[3] = 0x84;
  new DataView(scaleElem.buffer).setUint32(4, timecodeScaleNs, false);

  const infoParts: number[] = [...scaleElem];
  if (durationBytes === 8) {
    const dur = new Uint8Array(11);
    dur[0] = 0x44;
    dur[1] = 0x89;
    dur[2] = 0x88;
    new DataView(dur.buffer).setFloat64(3, initialDuration, false);
    infoParts.push(...dur);
  } else if (durationBytes === 4) {
    const dur = new Uint8Array(7);
    dur[0] = 0x44;
    dur[1] = 0x89;
    dur[2] = 0x84;
    new DataView(dur.buffer).setFloat32(3, initialDuration, false);
    infoParts.push(...dur);
  }

  if (infoPaddingBytes > 0) {
    // Void element: EC <size> <zeros>
    infoParts.push(0xec, 0x80 | infoPaddingBytes);
    for (let i = 0; i < infoPaddingBytes; i += 1) infoParts.push(0x00);
  }

  const infoElem = [0x15, 0x49, 0xa9, 0x66, 0x80 | infoParts.length, ...infoParts];
  const trailingTracks = [0x16, 0x54, 0xae, 0x6b, 0x82, 0xaa, 0xbb];

  return new Uint8Array([
    ...ebml,
    ...segmentHeader,
    ...(includeSeekHeadBeforeInfo ? seekHead : []),
    ...infoElem,
    ...(includeSeekHeadAfterInfo ? seekHead : []),
    ...trailingTracks,
  ]);
}

test('sanitizeRecorderSettings validates persisted preferences per field', () => {
  assert.deepEqual(sanitizeRecorderSettings(null), DEFAULT_RECORDER_SETTINGS);
  assert.deepEqual(sanitizeRecorderSettings('bad'), DEFAULT_RECORDER_SETTINGS);

  const sanitized = sanitizeRecorderSettings({
    resolution: '1440p',
    fps: 999,
    quality: 'ultra',
    countdownSeconds: 7,
    includeMicrophone: true,
    includeInternalAudio: 'yes',
    maxDurationMinutes: 7,
    saveToGallery: false,
    keepAppCopy: 'no',
    stopOnShake: true,
    lockLibrary: 'yes',
  });
  assert.equal(sanitized.resolution, '1440p');
  assert.equal(sanitized.fps, DEFAULT_RECORDER_SETTINGS.fps);
  assert.equal(sanitized.quality, 'ultra');
  assert.equal(sanitized.countdownSeconds, DEFAULT_RECORDER_SETTINGS.countdownSeconds);
  assert.equal(sanitized.includeMicrophone, true);
  assert.equal(sanitized.includeInternalAudio, DEFAULT_RECORDER_SETTINGS.includeInternalAudio);
  assert.equal(sanitized.maxDurationMinutes, 0);
  assert.equal(sanitized.saveToGallery, false);
  assert.equal(sanitized.stopOnShake, true);
  assert.equal(sanitized.lockLibrary, false);
  // Deleting the app copy must never be switched on by a corrupt value.
  assert.equal(sanitized.keepAppCopy, true);
});

test('isTempOrPartialRecordingName detects incomplete capture artifacts', () => {
  assert.equal(isTempOrPartialRecordingName('alking_screen_123.mp4.part'), true);
  assert.equal(isTempOrPartialRecordingName('draft.tmp'), true);
  assert.equal(isTempOrPartialRecordingName('clip.partial'), true);
  assert.equal(isTempOrPartialRecordingName('clip.incomplete'), true);
  assert.equal(isTempOrPartialRecordingName('alking_screen_123.mp4'), false);
  assert.equal(isTempOrPartialRecordingName('alking-screen-123.webm'), false);
});

test('normalizeNativeRecordingFile rejects invalid/temp/empty files and clamps numbers', () => {
  const baseFile = {
    id: 'alking_screen_123',
    uri: 'file:///storage/AlkingRecordings/alking_screen_123.mp4',
    title: 'My Capture',
    durationMs: 4_500.4,
    sizeBytes: 1_024_000,
    width: 1080,
    height: 1920,
    fps: 60,
    mimeType: 'video/mp4',
    hasMicrophone: true,
    hasInternalAudio: false,
    createdAt: 1_700_000_000_000,
    thumbnailDataUrl: 'javascript:alert(1)',
  };
  const valid = normalizeNativeRecordingFile(baseFile, 'android_media_projection');
  assert.ok(valid);
  assert.equal(valid.orientation, 'portrait');
  assert.equal(valid.durationMs, 4_500);
  assert.equal(valid.thumbnailDataUrl, undefined);

  assert.equal(
    normalizeNativeRecordingFile(
      { ...baseFile, uri: 'file:///tmp/x.mp4.part' },
      'android_media_projection',
    ),
    null,
  );
  assert.equal(
    normalizeNativeRecordingFile(
      { ...baseFile, id: '../evil' },
      'android_media_projection',
    ),
    null,
  );
  assert.equal(
    normalizeNativeRecordingFile(
      { ...baseFile, sizeBytes: 0 },
      'android_media_projection',
    ),
    null,
  );
  assert.equal(
    normalizeNativeRecordingFile(
      { ...baseFile, sizeBytes: Number.NaN },
      'android_media_projection',
    ),
    null,
  );
});

test('normalizeNativeRecordingFile keeps audioSource and hasAudioTrack truthful without inferring internal audio', () => {
  const unknownAudio = normalizeNativeRecordingFile(
    {
      id: 'alking_screen_unattributed',
      uri: 'file:///storage/AlkingRecordings/alking_screen_unattributed.mp4',
      title: 'Clip A',
      durationMs: 2500,
      sizeBytes: 512_000,
      width: 1080,
      height: 1920,
      fps: 30,
      mimeType: 'video/mp4',
      hasMicrophone: false,
      hasInternalAudio: false,
      hasAudioTrack: true,
      audioSource: 'unknown',
      createdAt: 1_700_000_000_100,
    },
    'android_media_projection',
  );
  assert.ok(unknownAudio);
  assert.equal(unknownAudio.hasMicrophone, false);
  assert.equal(unknownAudio.hasInternalAudio, false);
  assert.equal(unknownAudio.hasAudioTrack, true);
  assert.equal(unknownAudio.audioSource, 'unknown');

  const legacyNoTrackFields = normalizeNativeRecordingFile(
    {
      id: 'alking_screen_legacy',
      uri: 'file:///storage/AlkingRecordings/alking_screen_legacy.mp4',
      title: 'Legacy',
      durationMs: 1200,
      sizeBytes: 120_000,
      width: 720,
      height: 1280,
      fps: 30,
      mimeType: 'video/mp4',
      hasMicrophone: true,
      hasInternalAudio: false,
      createdAt: 1_700_000_000_200,
    },
    'android_media_projection',
  );
  assert.ok(legacyNoTrackFields);
  assert.equal(legacyNoTrackFields.hasAudioTrack, true);
  assert.equal(legacyNoTrackFields.audioSource, 'microphone');
});

test('isValidRecordingMetadata and findOrphanedBlobKeys preserve valid recordings', () => {
  const good = {
    id: 'rec-1',
    title: 'Capture',
    createdAt: 100,
    durationMs: 1200,
    sizeBytes: 5120,
    width: 1280,
    height: 720,
    fps: 30,
    mimeType: 'video/webm',
    hasMicrophone: false,
    hasInternalAudio: true,
    orientation: 'landscape' as const,
    engine: 'web_display_media' as const,
  };
  assert.equal(isValidRecordingMetadata(good), true);
  assert.equal(isValidRecordingMetadata({ ...good, sizeBytes: 0 }), false);
  assert.equal(isValidRecordingMetadata({ ...good, durationMs: -5 }), false);
  assert.equal(isValidRecordingMetadata({ ...good, id: 'rec-1.part' }), false);

  const orphans = findOrphanedBlobKeys(['rec-1', 'rec-2'], ['rec-1', 'orphan-a', 'rec-2', 'orphan-b']);
  assert.deepEqual(orphans, ['orphan-a', 'orphan-b']);
});

test('patchWebmHeaderBytes injects Duration safely when no SeekHead exists', () => {
  const header = buildSyntheticWebmHeader({ unknownSegmentSize: true });
  const patched = patchWebmHeaderBytes(header, 12_345);
  assert.ok(patched);
  assert.equal(patched.prefix.length - patched.consumeBytes, 11);

  // Verify appended 0x4489 float64 duration equals 12345.0 ms
  const durStart = patched.prefix.length - 11;
  assert.equal(patched.prefix[durStart], 0x44);
  assert.equal(patched.prefix[durStart + 1], 0x89);
  assert.equal(patched.prefix[durStart + 2], 0x88);
  const view = new DataView(patched.prefix.buffer, patched.prefix.byteOffset, patched.prefix.byteLength);
  assert.equal(view.getFloat64(durStart + 3, false), 12_345);
});

test('patchWebmHeaderBytes updates existing Duration in place with zero shift', () => {
  const header64 = buildSyntheticWebmHeader({
    unknownSegmentSize: true,
    durationBytes: 8,
    initialDuration: 100,
    timecodeScaleNs: 500_000, // 0.5 ms per tick => 5000 ms = 10000 ticks
  });
  const patched64 = patchWebmHeaderBytes(header64, 5_000);
  assert.ok(patched64);
  assert.equal(patched64.prefix.length, patched64.consumeBytes);

  const infoOffset = 9 + 12 + 5; // ebml + segment + info header
  const durValueOffset = infoOffset + 8 + 3; // scaleElem + 44 89 88
  const view = new DataView(patched64.prefix.buffer, patched64.prefix.byteOffset, patched64.prefix.byteLength);
  assert.equal(view.getFloat64(durValueOffset, false), 10_000);
});

test('patchWebmHeaderBytes refuses unsafe WebM layouts (SeekHead, known size, non-WebM, overflow)', () => {
  assert.equal(
    patchWebmHeaderBytes(buildSyntheticWebmHeader({ includeSeekHeadBeforeInfo: true }), 5_000),
    null,
  );
  assert.equal(
    patchWebmHeaderBytes(buildSyntheticWebmHeader({ includeSeekHeadAfterInfo: true }), 5_000),
    null,
  );
  assert.equal(
    patchWebmHeaderBytes(buildSyntheticWebmHeader({ unknownSegmentSize: false }), 5_000),
    null,
  );
  assert.equal(
    patchWebmHeaderBytes(buildSyntheticWebmHeader({ infoPaddingBytes: 112 }), 5_000),
    null,
  );
  assert.equal(patchWebmHeaderBytes(new Uint8Array(64), 5_000), null);
  assert.equal(patchWebmHeaderBytes(buildSyntheticWebmHeader({}), 0), null);
});

test('new audio and shape settings are clamped, and old saved settings get the defaults', () => {
  const old = sanitizeRecorderSettings({ fps: 60 });
  assert.deepEqual(
    [old.orientation, old.microphoneVolume, old.deviceVolume, old.noiseReduction],
    ['auto', 100, 100, true],
  );
  const odd = sanitizeRecorderSettings({
    orientation: 'diagonal',
    microphoneVolume: 900,
    deviceVolume: -5,
    noiseReduction: false,
  });
  assert.deepEqual(
    [odd.orientation, odd.microphoneVolume, odd.deviceVolume, odd.noiseReduction],
    ['auto', 200, 0, false],
  );
});
