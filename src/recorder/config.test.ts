import { activePreset, cropRegion, RECORDING_PRESETS } from './config';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildRecorderCapabilities,
  computeTotalRecordingsBytes,
  computeVideoBitrate,
  containRect,
  DEFAULT_RECORDER_SETTINGS,
  estimateRemainingMs,
  filterAndSortRecordings,
  formatBytes,
  formatDuration,
  formatRecordingDate,
  getFileExtensionForMime,
  regionFromPoints,
  selectSupportedMimeType,
  trashDaysLeft,
} from './config';
import type { RecordingMetadata } from './types';

test('computeVideoBitrate scales with resolution, fps, and quality preset', () => {
  const std720 = computeVideoBitrate('720p', 30, 'standard');
  const high1080 = computeVideoBitrate('1080p', 30, 'high');
  const ultra1080_60 = computeVideoBitrate('1080p', 60, 'ultra');

  assert.ok(std720 < high1080);
  assert.ok(high1080 < ultra1080_60);
  assert.equal(high1080, 8_000_000);
});

test('selectSupportedMimeType picks first supported codec and returns null if none', () => {
  assert.equal(
    selectSupportedMimeType((mime) => mime === 'video/webm;codecs=vp8,opus'),
    'video/webm;codecs=vp8,opus',
  );
  assert.equal(selectSupportedMimeType(() => false), null);
});

test('formatDuration, formatBytes, formatRecordingDate, and total byte sum work cleanly', () => {
  assert.equal(formatDuration(0), '00:00');
  assert.equal(formatDuration(65_000), '01:05');
  assert.equal(formatDuration(3_723_000), '01:02:03');

  assert.equal(formatBytes(0), '0 KB');
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(1_536 * 1024), '1.5 MB');
  assert.equal(formatBytes(2.5 * 1024 * 1024 * 1024), '2.50 GB');
  assert.equal(getFileExtensionForMime('video/mp4;codecs=avc1'), 'mp4');
  assert.equal(getFileExtensionForMime('video/webm;codecs=vp9,opus'), 'webm');

  assert.equal(formatRecordingDate(0, 'en'), '');
  assert.equal(formatRecordingDate(Number.NaN, 'ar'), '');
  assert.ok(formatRecordingDate(1_735_000_000_000, 'en').length > 4);
  assert.ok(formatRecordingDate(1_735_000_000_000, 'de').length > 4);
  assert.ok(formatRecordingDate(1_735_000_000_000, 'ar').length > 4);

  assert.equal(
    computeTotalRecordingsBytes([
      { sizeBytes: 1024 },
      { sizeBytes: 2048 },
      { sizeBytes: -5 },
      { sizeBytes: Number.NaN },
    ]),
    3072,
  );
});

test('buildRecorderCapabilities honestly distinguishes web, mobile browser, Android, and iOS', () => {
  const desktopWeb = buildRecorderCapabilities({
    hasDisplayMedia: true,
    hasMediaRecorder: true,
    hasPauseResume: true,
    hasGetUserMedia: true,
    hasIndexedDB: true,
    hasShareFiles: true,
    isSecureContext: true,
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X)',
    preferredMimeType: 'video/webm',
    nativeBridge: { detected: false, platform: 'web' },
    storageEstimate: { freeBytes: 50 * 1024 * 1024, totalBytes: 500 * 1024 * 1024 },
  });
  assert.equal(desktopWeb.supportsScreenCapture, true);
  assert.equal(desktopWeb.supportsFullDeviceCapture, false);
  assert.equal(desktopWeb.isMobileBrowser, false);
  assert.equal(desktopWeb.lowStorageWarning, true);

  const iosSafari = buildRecorderCapabilities({
    hasDisplayMedia: false,
    hasMediaRecorder: true,
    hasPauseResume: true,
    hasGetUserMedia: true,
    hasIndexedDB: true,
    hasShareFiles: true,
    isSecureContext: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
    preferredMimeType: 'video/mp4',
    nativeBridge: { detected: false, platform: 'web' },
  });
  assert.equal(iosSafari.supportsScreenCapture, false);
  assert.equal(iosSafari.isMobileBrowser, true);

  const androidNative = buildRecorderCapabilities({
    hasDisplayMedia: false,
    hasMediaRecorder: false,
    hasPauseResume: false,
    hasGetUserMedia: false,
    hasIndexedDB: false,
    hasShareFiles: false,
    isSecureContext: true,
    userAgent: 'Android',
    preferredMimeType: null,
    nativeBridge: { detected: true, platform: 'android' },
  });
  assert.equal(androidNative.engine, 'android_media_projection');
  assert.equal(androidNative.supportsFullDeviceCapture, true);
  assert.equal(androidNative.supportsPauseResume, true);

  const iosNative = buildRecorderCapabilities({
    hasDisplayMedia: false,
    hasMediaRecorder: false,
    hasPauseResume: false,
    hasGetUserMedia: false,
    hasIndexedDB: false,
    hasShareFiles: false,
    isSecureContext: true,
    userAgent: 'iPhone',
    preferredMimeType: null,
    nativeBridge: { detected: true, platform: 'ios' },
  });
  assert.equal(iosNative.engine, 'ios_replaykit');
  assert.equal(iosNative.supportsFullDeviceCapture, true);
  assert.equal(iosNative.supportsPauseResume, false);
});

test('buildRecorderCapabilities reports Android internal audio as unsupported when plugin reports false', () => {
  const androidTruthful = buildRecorderCapabilities({
    hasDisplayMedia: false,
    hasMediaRecorder: false,
    hasPauseResume: true,
    hasGetUserMedia: false,
    hasIndexedDB: false,
    hasShareFiles: true,
    isSecureContext: true,
    userAgent: 'Android',
    preferredMimeType: 'video/mp4',
    nativeBridge: { detected: true, platform: 'android' },
    nativeSupportsPauseResume: true,
    nativeSupportsInternalAudio: false,
  });

  assert.equal(androidTruthful.supportsInternalAudio, false);
  assert.equal(androidTruthful.internalAudioCaveat, 'unsupported');
  assert.equal(androidTruthful.supportsPauseResume, true);

  const androidLegacyApi = buildRecorderCapabilities({
    hasDisplayMedia: false,
    hasMediaRecorder: false,
    hasPauseResume: false,
    hasGetUserMedia: false,
    hasIndexedDB: false,
    hasShareFiles: true,
    isSecureContext: true,
    userAgent: 'Android',
    preferredMimeType: 'video/mp4',
    nativeBridge: { detected: true, platform: 'android' },
    nativeSupportsPauseResume: false,
    nativeSupportsInternalAudio: false,
  });
  assert.equal(androidLegacyApi.supportsPauseResume, false);
  assert.equal(androidLegacyApi.supportsInternalAudio, false);
});

test('estimateRemainingMs reserves space and halves the time when a gallery copy is kept too', () => {
  // 1080p30 high = 8 Mbit/s = 1 MB/s.
  const free = 100 * 1024 * 1024 + 60_000_000;
  assert.equal(estimateRemainingMs(free, DEFAULT_RECORDER_SETTINGS, 1), 60_000);
  assert.equal(estimateRemainingMs(free, DEFAULT_RECORDER_SETTINGS, 2), 30_000);
  assert.equal(estimateRemainingMs(10, DEFAULT_RECORDER_SETTINGS, 1), 0);
});

test('filterAndSortRecordings searches titles and sorts without mutating the input', () => {
  const items = [
    { title: 'Lesson 10', createdAt: 1, sizeBytes: 5 },
    { title: 'lesson 2', createdAt: 3, sizeBytes: 9 },
    { title: 'درس الفيزياء', createdAt: 2, sizeBytes: 1 },
  ] as RecordingMetadata[];
  const titles = (query: string, sort: Parameters<typeof filterAndSortRecordings>[2]) =>
    filterAndSortRecordings(items, query, sort).map((item) => item.title);

  assert.deepEqual(titles(' LESSON ', 'name'), ['lesson 2', 'Lesson 10']);
  assert.deepEqual(titles('درس', 'newest'), ['درس الفيزياء']);
  assert.deepEqual(titles('', 'largest')[0], 'lesson 2');
  assert.deepEqual(titles('', 'oldest')[0], 'Lesson 10');
  assert.equal(items[0].title, 'Lesson 10');
});

test('trashDaysLeft counts down from 30 days and never goes negative', () => {
  const day = 24 * 60 * 60 * 1000;
  assert.equal(trashDaysLeft(0, 0), 30);
  assert.equal(trashDaysLeft(0, 29.5 * day), 1);
  assert.equal(trashDaysLeft(0, 40 * day), 0);
});

test('hidden regions map drags onto the visible frame, in any direction', () => {
  assert.deepEqual(containRect(160, 90, 45, 90), { left: 57.5, top: 0, width: 45, height: 90 });
  assert.deepEqual(regionFromPoints({ x: 0.75, y: 0.5 }, { x: 0.25, y: 0.25 }), {
    left: 0.25,
    top: 0.25,
    width: 0.5,
    height: 0.25,
  });
  assert.deepEqual(regionFromPoints({ x: -1, y: -1 }, { x: 2, y: 0.5 }), {
    left: 0,
    top: 0,
    width: 1,
    height: 0.5,
  });
  assert.equal(regionFromPoints({ x: 0.5, y: 0.5 }, { x: 0.505, y: 0.9 }), null);
});

test('a preset is recognised until one of its settings changes', () => {
  const chosen = { ...DEFAULT_RECORDER_SETTINGS, ...RECORDING_PRESETS.game };
  assert.equal(activePreset(chosen), 'game');
  // Settings a preset does not mention are kept and do not matter.
  assert.equal(activePreset({ ...chosen, countdownSeconds: 10, lockLibrary: true }), 'game');
  assert.equal(activePreset({ ...chosen, fps: 30 }), null);
  const heavy = { ...DEFAULT_RECORDER_SETTINGS, ...RECORDING_PRESETS.heavyGame };
  assert.equal(activePreset(heavy), 'heavyGame');
});

test('cropRegion keeps the shape, fills the frame and never leaves it', () => {
  for (const [width, height, aspect] of [
    [1920, 1080, 9 / 16],
    [1080, 2400, 1],
    [1080, 2400, 16 / 9],
  ]) {
    for (const center of [{ x: 0.5, y: 0.5 }, { x: 0, y: 0 }, { x: 5, y: -5 }]) {
      const region = cropRegion(width, height, aspect, center);
      assert.ok(Math.abs((region.width * width) / (region.height * height) - aspect) < 1e-9);
      assert.ok(region.width === 1 || region.height === 1);
      assert.ok(region.left >= 0 && region.top >= 0);
      assert.ok(region.left + region.width <= 1 + 1e-9 && region.top + region.height <= 1 + 1e-9);
    }
  }
});
