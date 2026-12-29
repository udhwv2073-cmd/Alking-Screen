import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectNativeRecorderBridge,
  resolveNativePlaybackUri,
} from './nativeBridge.ts';
import { normalizeNativeRecordingFile } from './validation.ts';

test('resolveNativePlaybackUri converts Android file://, content://, and POSIX paths via Capacitor.convertFileSrc', () => {
  const calls: string[] = [];
  const fakeCap = {
    convertFileSrc(filePath: string) {
      calls.push(filePath);
      if (filePath.startsWith('file://')) {
        return `https://localhost/_capacitor_file_${filePath.slice('file://'.length)}`;
      }
      if (filePath.startsWith('content://')) {
        return `https://localhost/_capacitor_content_${filePath.slice('content://'.length)}`;
      }
      return `https://localhost/_capacitor_file_${filePath}`;
    },
  };

  assert.equal(
    resolveNativePlaybackUri(
      'file:///storage/emulated/0/Android/data/com.alking.cameraai/files/AlkingRecordings/rec_1.mp4',
      fakeCap,
    ),
    'https://localhost/_capacitor_file_/storage/emulated/0/Android/data/com.alking.cameraai/files/AlkingRecordings/rec_1.mp4',
  );
  assert.equal(
    resolveNativePlaybackUri('content://media/external/video/media/42', fakeCap),
    'https://localhost/_capacitor_content_media/external/video/media/42',
  );
  assert.equal(
    resolveNativePlaybackUri('/data/user/0/com.alking.cameraai/files/AlkingRecordings/rec_2.mp4', fakeCap),
    'https://localhost/_capacitor_file_/data/user/0/com.alking.cameraai/files/AlkingRecordings/rec_2.mp4',
  );
  assert.equal(calls.length, 3);
});

test('resolveNativePlaybackUri preserves blob/http/https/capacitor/already-converted URLs without double-conversion', () => {
  let convertCalls = 0;
  const fakeCap = {
    convertFileSrc(filePath: string) {
      convertCalls += 1;
      return `https://localhost/_capacitor_file_${filePath}`;
    },
  };

  const passThroughUrls = [
    'blob:https://alking.ai/abc-123',
    'https://localhost/_capacitor_file_/storage/rec_1.mp4',
    'http://localhost/_capacitor_content_/video/1',
    'capacitor://localhost/_capacitor_file_/var/mobile/rec.mp4',
    '/_capacitor_file_/storage/rec_1.mp4',
    '/_capacitor_content_/video/1',
  ];

  for (const url of passThroughUrls) {
    assert.equal(resolveNativePlaybackUri(url, fakeCap), url);
  }
  assert.equal(convertCalls, 0);
});

test('resolveNativePlaybackUri rejects unsafe schemes, empty URIs, and unconverted file:// when convertFileSrc is missing', () => {
  const fakeCap = {
    convertFileSrc: () => 'https://localhost/_capacitor_file_/never',
  };

  assert.equal(resolveNativePlaybackUri(null, fakeCap), null);
  assert.equal(resolveNativePlaybackUri(undefined, fakeCap), null);
  assert.equal(resolveNativePlaybackUri('   ', fakeCap), null);
  assert.equal(resolveNativePlaybackUri('javascript:alert(1)', fakeCap), null);
  assert.equal(resolveNativePlaybackUri('vbscript:msgbox(1)', fakeCap), null);
  assert.equal(resolveNativePlaybackUri('data:text/html,<script>1</script>', fakeCap), null);
  assert.equal(resolveNativePlaybackUri('file:///tmp/rec.mp4', {}), null);
  assert.equal(resolveNativePlaybackUri('file:///tmp/rec.mp4', undefined), null);
});

test('normalizeNativeRecordingFile preserves raw id and nativeUri for share/delete while playback converts separately', () => {
  const rawUri =
    'file:///storage/emulated/0/Android/data/com.alking.cameraai/files/AlkingRecordings/alking_screen_999.mp4';
  const meta = normalizeNativeRecordingFile(
    {
      id: 'alking_screen_999',
      uri: rawUri,
      title: 'alking_screen_999',
      durationMs: 5000,
      sizeBytes: 2_000_000,
      width: 1080,
      height: 1920,
      fps: 30,
      mimeType: 'video/mp4',
      hasMicrophone: true,
      hasInternalAudio: false,
      hasAudioTrack: true,
      audioSource: 'microphone',
      createdAt: 1_700_000_000_000,
    },
    'android_media_projection',
  );

  assert.ok(meta);
  assert.equal(meta.id, 'alking_screen_999');
  assert.equal(meta.nativeUri, rawUri);

  const converted = resolveNativePlaybackUri(meta.nativeUri, {
    convertFileSrc: (p) => `https://localhost/_capacitor_file_${p.replace('file://', '')}`,
  });
  assert.equal(
    converted,
    'https://localhost/_capacitor_file_/storage/emulated/0/Android/data/com.alking.cameraai/files/AlkingRecordings/alking_screen_999.mp4',
  );
  // Original share/delete identifiers must remain untouched.
  assert.equal(meta.nativeUri, rawUri);
  assert.equal(meta.id, 'alking_screen_999');
});

test('detectNativeRecorderBridge returns non-native web fallback when window is absent', () => {
  assert.deepEqual(detectNativeRecorderBridge(), {
    detected: false,
    platform: 'web',
    plugin: null,
  });
});

test('resolveNativePlaybackUri accepts the single-slash file URI emitted by Android File.toURI()', () => {
  assert.equal(
    resolveNativePlaybackUri('file:/storage/emulated/0/AlkingRecordings/rec_1.mp4', {
      convertFileSrc: (p) => p.replace('file://', 'https://localhost/_capacitor_file_'),
    }),
    'https://localhost/_capacitor_file_/storage/emulated/0/AlkingRecordings/rec_1.mp4',
  );
});
