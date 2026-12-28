import assert from 'node:assert/strict';
import test from 'node:test';
import {
  assertNoMusicPolicy,
  findMusicPolicyViolation,
  isForbiddenCapability,
} from '../policy/audioPolicy.ts';
import {
  createProjectDocument,
  DEFAULT_CLIP_TRANSFORM,
  recomputeProjectDuration,
  validateEditingPlan,
  validateMediaAsset,
  validateProjectDocument,
} from './schema.ts';
import type { MediaAsset } from './types.ts';

function makeAsset(overrides: Partial<MediaAsset> = {}): MediaAsset {
  return {
    id: 'asset-video-1',
    originalFilename: 'tutorial_capture.mp4',
    mediaType: 'video',
    duration: 10_000,
    width: 1920,
    height: 1080,
    frameRate: 30,
    fileSize: 5_242_880,
    storageReference: {
      kind: 'indexeddb_recording',
      refId: 'rec-100',
      mimeType: 'video/mp4',
    },
    metadata: {},
    ...overrides,
  };
}

test('createProjectDocument produces a valid non-destructive project', () => {
  const doc = createProjectDocument({
    id: 'proj-1',
    name: 'Screen Demo',
    language: 'en',
  });
  const res = validateProjectDocument(doc);
  assert.equal(res.ok, true);
  assert.equal(doc.tracks.length, 3);
  assert.equal(doc.duration, 0);
  assert.equal(doc.settings.allowCloudProcessing, false);
});

test('validateMediaAsset accepts valid video/speech/sfx assets and blocks traversal filenames', () => {
  assert.equal(validateMediaAsset(makeAsset()).ok, true);
  assert.equal(
    validateMediaAsset(makeAsset({ id: 'sfx-1', mediaType: 'audio_sfx', originalFilename: 'click.wav' })).ok,
    true,
  );
  const badPath = validateMediaAsset(makeAsset({ originalFilename: '../secret.mp4' }));
  assert.equal(badPath.ok, false);
  const badId = validateMediaAsset(makeAsset({ id: 'bad/id' }));
  assert.equal(badId.ok, false);
});

test('timeline invariants catch missing asset references, overlaps, and sourceEnd overflow', () => {
  const asset = makeAsset({ duration: 10_000 });
  const doc = createProjectDocument({ id: 'proj-inv', name: 'Invariants' });
  doc.mediaAssets = [asset];
  doc.tracks[0].clips = [
    {
      id: 'clip-1',
      mediaAssetId: asset.id,
      timelineStart: 0,
      sourceStart: 0,
      sourceEnd: 6000,
      playbackSpeed: 1,
      transform: DEFAULT_CLIP_TRANSFORM,
      effects: [],
    },
    {
      id: 'clip-2',
      mediaAssetId: asset.id,
      timelineStart: 5000, // overlaps clip-1 (0..6000)
      sourceStart: 0,
      sourceEnd: 4000,
      playbackSpeed: 1,
      transform: DEFAULT_CLIP_TRANSFORM,
      effects: [],
    },
  ];
  doc.duration = recomputeProjectDuration(doc.tracks);
  const overlapRes = validateProjectDocument(doc);
  assert.equal(overlapRes.ok, false);

  // Move clip-2 cleanly after clip-1 and verify valid.
  doc.tracks[0].clips[1].timelineStart = 6000;
  doc.duration = recomputeProjectDuration(doc.tracks);
  assert.equal(validateProjectDocument(doc).ok, true);
  assert.equal(doc.duration, 10_000);

  // Overflow sourceEnd past asset duration.
  doc.tracks[0].clips[1].sourceEnd = 12_000;
  assert.equal(validateProjectDocument(doc).ok, false);

  // Missing asset reference.
  doc.tracks[0].clips[1].sourceEnd = 4000;
  doc.tracks[0].clips[1].mediaAssetId = 'non-existent-asset';
  assert.equal(validateProjectDocument(doc).ok, false);
});

test('recomputeProjectDuration accounts for playbackSpeed and track visibility', () => {
  const asset = makeAsset({ duration: 10_000 });
  const doc = createProjectDocument({ id: 'proj-dur', name: 'Duration' });
  doc.mediaAssets = [asset];
  doc.tracks[0].clips = [
    {
      id: 'clip-fast',
      mediaAssetId: asset.id,
      timelineStart: 1000,
      sourceStart: 0,
      sourceEnd: 8000,
      playbackSpeed: 2, // 4000ms on timeline -> ends at 5000ms
      transform: DEFAULT_CLIP_TRANSFORM,
      effects: [],
    },
  ];
  assert.equal(recomputeProjectDuration(doc.tracks), 5000);
  doc.tracks[0].visible = false;
  assert.equal(recomputeProjectDuration(doc.tracks), 0);
});

test('EditingPlan validator accepts safe plans and rejects music operations', () => {
  const goodPlan = validateEditingPlan({
    id: 'plan-1',
    projectId: 'proj-1',
    status: 'pending_approval',
    rationale: 'Trim leading silence and convert to vertical format.',
    createdAt: Date.now(),
    operations: [
      { id: 'op-1', type: 'remove_silence_segment', params: { startMs: 0, endMs: 1200 } },
      { id: 'op-2', type: 'set_aspect_ratio', params: { aspectRatio: '9:16' } },
    ],
  });
  assert.equal(goodPlan.ok, true);

  const musicPlan = validateEditingPlan({
    id: 'plan-2',
    projectId: 'proj-1',
    status: 'draft',
    rationale: 'Add background music and beat sync to transitions.',
    createdAt: Date.now(),
    operations: [],
  });
  assert.equal(musicPlan.ok, false);
});

test('strict no-music policy blocks forbidden terms and allows speech/SFX', () => {
  assert.equal(isForbiddenCapability('music_generation'), true);
  assert.equal(isForbiddenCapability('beat_detection'), true);
  assert.equal(isForbiddenCapability('speech_recognition'), false);
  assert.equal(isForbiddenCapability('non_musical_sfx'), false);

  assert.throws(() => assertNoMusicPolicy('song_generation'), /AudioPolicy|music/i);
  assert.doesNotThrow(() => assertNoMusicPolicy('voice_enhancement'));
  assert.equal(findMusicPolicyViolation({ note: 'Create background music track' }), 'payload.note: forbidden music/song/beat-sync reference detected');
  assert.equal(findMusicPolicyViolation({ note: 'Enhance Arabic voice narration' }), null);
});

test('no-music policy fails closed on excessive nesting and circular references', () => {
  // Build object nested depth > 8
  let deep: Record<string, unknown> = { note: 'clean speech narration' };
  for (let i = 0; i < 12; i += 1) {
    deep = { nested: deep };
  }
  const violation = findMusicPolicyViolation(deep);
  assert.ok(violation !== null);
  assert.match(violation, /maximum allowed nesting depth/i);

  // Circular reference must fail closed safely without throwing RangeError.
  const circular: Record<string, unknown> = { label: 'voice' };
  circular.self = circular;
  const circViolation = findMusicPolicyViolation(circular);
  assert.ok(circViolation !== null);
  assert.match(circViolation, /circular/i);
});

test('no-music policy blocks standalone EN, DE, AR, and encoded terms without false positives', () => {
  const forbiddenSamples = [
    'music',
    'add song',
    'lofi',
    'lo-fi',
    'soundtrack',
    'bgm',
    'melody',
    'instrumental',
    'backgroundMusic',
    'bg_music',
    'Musik',
    'Hintergrundmusik',
    'Lied',
    'Lieder',
    'Takt',
    'Melodie',
    'موسيقى',
    'أغنية',
    'اغنية',
    'أغاني',
    'موسيقى خلفية',
    'مُوسِيقَى خَلْفِيَّة',
    'والموسيقى',
    'لحن',
    'إيقاع',
    // Encoded/escaped payloads
    '%6D%75%73%69%63',
    '%2562%2561%2563%256B%2567%2572%256F%2575%256E%2564%255F%256D%2575%2573%2569%2563',
    '\\u006d\\u0075\\u0073\\u0069\\u0063',
    '\\u0645\\u0648\\u0633\\u064a\\u0642\\u0649',
    'm\u200busic',
  ];
  for (const sample of forbiddenSamples) {
    assert.ok(
      findMusicPolicyViolation({ text: sample }) !== null,
      `Expected policy to reject: ${JSON.stringify(sample)}`,
    );
  }

  // Zero false positives for speech, narration, dubbing, subtitles, silence, non-musical SFX
  const allowedSamples = [
    'voice_enhancement',
    'speech_recognition',
    'non_musical_sfx',
    'Add non-musical sound effects like mouse click and whoosh',
    'Sprachverbesserung und nicht-musikalische Soundeffekte',
    'تحسين الصوت وإضافة مؤثرات صوتية غير موسيقية',
    'Generate German subtitles and English dubbing',
    'Detect and remove silence segments from screen recording',
    'beat the boss level in this gaming tutorial',
  ];
  for (const sample of allowedSamples) {
    assert.equal(
      findMusicPolicyViolation({ text: sample }),
      null,
      `Unexpected false positive for: ${JSON.stringify(sample)}`,
    );
  }

  // Exemption must NOT hide a separate forbidden term in the same string.
  assert.ok(
    findMusicPolicyViolation({ text: 'non_musical_sfx plus background music' }) !== null,
  );
});

test('schema validator rejects NaN/Infinity, non-positive scales, bad effects, stale duration, and mismatched track media types', () => {
  const videoAsset = makeAsset({ id: 'asset-v1', mediaType: 'video', duration: 10_000 });
  const speechAsset = makeAsset({ id: 'asset-s1', mediaType: 'audio_speech', duration: 10_000, originalFilename: 'voice.wav' });

  const baseDoc = () => {
    const doc = createProjectDocument({ id: 'proj-strict', name: 'Strict Checks' });
    doc.mediaAssets = [videoAsset, speechAsset];
    doc.tracks[0].clips = [
      {
        id: 'clip-v1',
        mediaAssetId: videoAsset.id,
        timelineStart: 0,
        sourceStart: 0,
        sourceEnd: 5000,
        playbackSpeed: 1,
        transform: { ...DEFAULT_CLIP_TRANSFORM },
        effects: [
          {
            id: 'fx-1',
            type: 'fade_in',
            enabled: true,
            params: { durationMs: 250 },
          },
        ],
      },
    ];
    doc.duration = recomputeProjectDuration(doc.tracks);
    return doc;
  };

  assert.equal(validateProjectDocument(baseDoc()).ok, true);

  // Stale project.duration
  const staleDur = baseDoc();
  staleDur.duration = 999_999;
  assert.equal(validateProjectDocument(staleDur).ok, false);

  // Invalid metadata.schemaVersion
  const badSchemaVer = baseDoc();
  badSchemaVer.metadata.schemaVersion = 0;
  assert.equal(validateProjectDocument(badSchemaVer).ok, false);

  // NaN / Infinity in transform
  const nanTransform = baseDoc();
  nanTransform.tracks[0].clips[0].transform.x = Number.NaN;
  assert.equal(validateProjectDocument(nanTransform).ok, false);

  const infTransform = baseDoc();
  infTransform.tracks[0].clips[0].transform.rotationDeg = Number.POSITIVE_INFINITY;
  assert.equal(validateProjectDocument(infTransform).ok, false);

  // Non-positive scaleX / scaleY
  const zeroScale = baseDoc();
  zeroScale.tracks[0].clips[0].transform.scaleX = 0;
  assert.equal(validateProjectDocument(zeroScale).ok, false);

  const negScale = baseDoc();
  negScale.tracks[0].clips[0].transform.scaleY = -1;
  assert.equal(validateProjectDocument(negScale).ok, false);

  // Invalid effect.enabled and effect.params
  const badFxEnabled = baseDoc();
  (badFxEnabled.tracks[0].clips[0].effects[0] as unknown as Record<string, unknown>).enabled = 'yes';
  assert.equal(validateProjectDocument(badFxEnabled).ok, false);

  const badFxParams = baseDoc();
  (badFxParams.tracks[0].clips[0].effects[0] as unknown as Record<string, unknown>).params = [];
  assert.equal(validateProjectDocument(badFxParams).ok, false);

  const nanFxParam = baseDoc();
  nanFxParam.tracks[0].clips[0].effects[0].params.durationMs = Number.NaN;
  assert.equal(validateProjectDocument(nanFxParam).ok, false);

  // Incompatible mediaType on track (audio_speech asset placed on video track)
  const wrongTrack = baseDoc();
  wrongTrack.tracks[0].clips[0].mediaAssetId = speechAsset.id;
  assert.equal(validateProjectDocument(wrongTrack).ok, false);
});

test('schema validator rejects Date objects, arrays, null values, custom prototypes, and nested invalid values', () => {
  const videoAsset = makeAsset({ id: 'asset-proto-1', mediaType: 'video', duration: 10_000 });
  const makeDoc = (params: unknown) => {
    const doc = createProjectDocument({ id: 'proj-proto', name: 'Prototype Checks' });
    doc.mediaAssets = [videoAsset];
    doc.tracks[0].clips = [
      {
        id: 'clip-p1',
        mediaAssetId: videoAsset.id,
        timelineStart: 0,
        sourceStart: 0,
        sourceEnd: 3000,
        playbackSpeed: 1,
        transform: { ...DEFAULT_CLIP_TRANSFORM },
        effects: [
          {
            id: 'fx-p1',
            type: 'color_adjust',
            enabled: true,
            params: params as Record<string, string | number | boolean>,
          },
        ],
      },
    ];
    doc.duration = recomputeProjectDuration(doc.tracks);
    return doc;
  };

  class CustomProto {
    strength = 1;
  }

  // Direct non-plain effect.params
  assert.equal(validateProjectDocument(makeDoc(new Date())).ok, false);
  assert.equal(validateProjectDocument(makeDoc([])).ok, false);
  assert.equal(validateProjectDocument(makeDoc(null)).ok, false);
  assert.equal(validateProjectDocument(makeDoc(new CustomProto())).ok, false);

  // Nested invalid values inside plain object params
  assert.equal(validateProjectDocument(makeDoc({ nested: { badDate: new Date() } })).ok, false);
  assert.equal(validateProjectDocument(makeDoc({ nested: { badNull: null } })).ok, false);
  assert.equal(validateProjectDocument(makeDoc({ nested: { badArray: [1, 2] } })).ok, false);
  assert.equal(validateProjectDocument(makeDoc({ nested: { badProto: new CustomProto() } })).ok, false);
  assert.equal(validateProjectDocument(makeDoc({ nested: { badNum: Number.POSITIVE_INFINITY } })).ok, false);

  // Custom prototype on top-level EditingPlan operation params
  const badPlan = validateEditingPlan({
    id: 'plan-proto',
    projectId: 'proj-proto',
    status: 'draft',
    rationale: 'Adjust settings.',
    createdAt: Date.now(),
    operations: [
      { id: 'op-1', type: 'set_aspect_ratio', params: new Date() },
    ],
  });
  assert.equal(badPlan.ok, false);

  // Null-prototype plain object (Object.create(null)) is accepted as a plain object
  const nullProtoParams = Object.create(null) as Record<string, string | number | boolean>;
  nullProtoParams.contrast = 1.2;
  assert.equal(validateProjectDocument(makeDoc(nullProtoParams)).ok, true);

  // Valid legacy project document remains accepted
  const legacyDoc = createProjectDocument({ id: 'proj-legacy', name: 'Legacy Project', language: 'de' });
  assert.equal(validateProjectDocument(legacyDoc).ok, true);
});


