import test from 'node:test';
import assert from 'node:assert/strict';
import type { RecordingStartCallbacks, ScreenRecorderSettings } from './types.ts';
import { WebScreenRecorderEngine } from './webScreenRecorderEngine.ts';

class MockTrack {
  kind: 'video' | 'audio';
  stopped = false;
  private listeners = new Map<string, Set<() => void>>();

  constructor(kind: 'video' | 'audio') {
    this.kind = kind;
  }

  getSettings() {
    return this.kind === 'video'
      ? { width: 1280, height: 720, frameRate: 30 }
      : {};
  }

  addEventListener(event: string, cb: () => void) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(cb);
  }

  removeEventListener(event: string, cb: () => void) {
    this.listeners.get(event)?.delete(cb);
  }

  emitEnded() {
    for (const cb of [...(this.listeners.get('ended') ?? [])]) {
      cb();
    }
  }

  stop() {
    this.stopped = true;
  }
}

class MockMediaStream {
  private tracks: MockTrack[];
  constructor(tracks: MockTrack[] = []) {
    this.tracks = tracks;
  }
  getTracks() {
    return this.tracks;
  }
  getVideoTracks() {
    return this.tracks.filter((t) => t.kind === 'video');
  }
  getAudioTracks() {
    return this.tracks.filter((t) => t.kind === 'audio');
  }
}

const DEFAULT_SETTINGS: ScreenRecorderSettings = {
  resolution: '720p',
  fps: 30,
  quality: 'high',
  countdownSeconds: 0,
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

function installMockBrowserAPIs(options: {
  withSystemAudio?: boolean;
  withMic?: boolean;
  micRejects?: boolean;
  chunksOnStop?: number[];
  asyncOnStopMs?: number;
  forceInactiveBeforeStop?: boolean;
  triggerErrorInRecorder?: boolean;
}) {
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const prevMediaRecorder = (globalThis as Record<string, unknown>).MediaRecorder;
  const prevMediaStream = (globalThis as Record<string, unknown>).MediaStream;

  const videoTrack = new MockTrack('video');
  const sysAudioTracks = options.withSystemAudio ? [new MockTrack('audio')] : [];
  const micTracks = options.withMic ? [new MockTrack('audio')] : [];
  const displayStream = new MockMediaStream([videoTrack, ...sysAudioTracks]);
  const micStream = new MockMediaStream(micTracks);

  let audioCtxClosed = false;
  const instances: FakeMediaRecorder[] = [];

  class FakeMediaRecorder {
    static isTypeSupported = (mime: string) => mime === 'video/webm;codecs=vp9,opus';
    state: 'inactive' | 'recording' | 'paused' = 'inactive';
    mimeType: string;
    ondataavailable: ((e: { data: Blob }) => void) | null = null;
    onerror: (() => void) | null = null;
    onstop: (() => void) | null = null;
    stopCallCount = 0;

    constructor(_stream: MediaStream, opts?: { mimeType?: string }) {
      this.mimeType = opts?.mimeType || 'video/webm';
      instances.push(this);
    }

    start() {
      this.state = 'recording';
    }

    pause() {
      if (this.state === 'recording') this.state = 'paused';
    }

    resume() {
      if (this.state === 'paused') this.state = 'recording';
    }

    emitChunk(bytes: number) {
      this.ondataavailable?.({
        data: new Blob([new Uint8Array(bytes)], { type: this.mimeType }),
      });
    }

    simulateExternalStop(deferOnStopMs?: number) {
      this.state = 'inactive';
      if (deferOnStopMs === undefined) {
        this.onstop?.();
      } else {
        setTimeout(() => this.onstop?.(), deferOnStopMs);
      }
    }

    stop() {
      this.stopCallCount += 1;
      if (this.state === 'inactive') return;
      this.state = 'inactive';
      if (options.triggerErrorInRecorder) {
        this.onerror?.();
        return;
      }
      for (const size of options.chunksOnStop ?? []) {
        this.emitChunk(size);
      }
      const fire = () => this.onstop?.();
      if (options.asyncOnStopMs !== undefined) {
        setTimeout(fire, options.asyncOnStopMs);
      } else {
        fire();
      }
    }
  }

  class FakeAudioContext {
    createMediaStreamDestination() {
      return { stream: new MockMediaStream([new MockTrack('audio')]) };
    }
    createMediaStreamSource() {
      return { connect: () => {} };
    }
    close() {
      audioCtxClosed = true;
      return Promise.resolve();
    }
  }

  (globalThis as Record<string, unknown>).window = {
    AudioContext: FakeAudioContext,
  };
  (globalThis as Record<string, unknown>).MediaStream = MockMediaStream;
  (globalThis as Record<string, unknown>).MediaRecorder = FakeMediaRecorder;
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      mediaDevices: {
        getDisplayMedia: async () => displayStream,
        getUserMedia: async () => {
          if (options.micRejects) {
            throw new Error('Microphone in use');
          }
          return micStream;
        },
      },
    },
  });

  return {
    videoTrack,
    displayStream,
    micStream,
    getRecorder: () => instances[instances.length - 1],
    isAudioContextClosed: () => audioCtxClosed,
    restore() {
      if (prevWindow === undefined) {
        delete (globalThis as Record<string, unknown>).window;
      } else {
        (globalThis as Record<string, unknown>).window = prevWindow;
      }
      if (prevMediaRecorder === undefined) {
        delete (globalThis as Record<string, unknown>).MediaRecorder;
      } else {
        (globalThis as Record<string, unknown>).MediaRecorder = prevMediaRecorder;
      }
      if (prevMediaStream === undefined) {
        delete (globalThis as Record<string, unknown>).MediaStream;
      } else {
        (globalThis as Record<string, unknown>).MediaStream = prevMediaStream;
      }
      if (prevNav) {
        Object.defineProperty(globalThis, 'navigator', prevNav);
      }
    },
  };
}

function makeCallbacks() {
  const interruptions: string[] = [];
  const micWarnings: string[] = [];
  const chunkTotals: number[] = [];
  let audioStatus: { hasMic: boolean; hasInternal: boolean } | null = null;
  let startedCount = 0;

  const callbacks: RecordingStartCallbacks = {
    onStreamStarted: () => {
      startedCount += 1;
    },
    onChunkSize: (bytes) => chunkTotals.push(bytes),
    onInterrupted: (reason) => interruptions.push(reason),
    onMicWarning: (msg) => micWarnings.push(msg),
    onAudioStatus: (hasMic, hasInternal) => {
      audioStatus = { hasMic, hasInternal };
    },
  };

  return {
    callbacks,
    interruptions,
    micWarnings,
    chunkTotals,
    getAudioStatus: () => audioStatus,
    getStartedCount: () => startedCount,
  };
}

test('WebScreenRecorderEngine finalizes manual stop cleanly and cleans tracks + AudioContext', async () => {
  const env = installMockBrowserAPIs({
    withSystemAudio: true,
    withMic: true,
    chunksOnStop: [512],
  });
  try {
    const engine = new WebScreenRecorderEngine();
    const cb = makeCallbacks();
    await engine.start({ ...DEFAULT_SETTINGS, includeMicrophone: true }, cb.callbacks);

    assert.equal(cb.getStartedCount(), 1);
    assert.deepEqual(cb.getAudioStatus(), { hasMic: true, hasInternal: true });

    env.getRecorder().emitChunk(1024);
    assert.deepEqual(cb.chunkTotals, [1024]);

    const result = await engine.stop();
    assert.equal(result.blob.size, 1536);
    assert.equal(result.width, 1280);
    assert.equal(result.height, 720);
    assert.equal(result.hasMicrophone, true);
    assert.equal(result.hasInternalAudio, true);
    assert.equal(env.videoTrack.stopped, true);
    assert.equal(env.isAudioContextClosed(), true);
  } finally {
    env.restore();
  }
});

test('WebScreenRecorderEngine preserves recording when browser Stop sharing ends track and onstop runs BEFORE stop()', async () => {
  const env = installMockBrowserAPIs({ withSystemAudio: true });
  try {
    const engine = new WebScreenRecorderEngine();
    const cb = makeCallbacks();
    await engine.start(DEFAULT_SETTINGS, cb.callbacks);

    const recorder = env.getRecorder();
    recorder.emitChunk(2048);

    // Simulate browser "Stop sharing": track ends, firing onInterrupted, and MediaRecorder stops BEFORE UI calls engine.stop()
    env.videoTrack.emitEnded();
    recorder.simulateExternalStop();

    assert.equal(cb.interruptions.length, 1);

    // Now UI's onInterrupted handler calls engine.stop() — must preserve data, not throw!
    const result = await engine.stop();
    assert.equal(result.blob.size, 2048);

    // Repeated stop() calls remain idempotent and return the same preserved result.
    const repeated = await engine.stop();
    assert.equal(repeated.blob.size, 2048);
  } finally {
    env.restore();
  }
});

test('WebScreenRecorderEngine waits for delayed onstop when MediaRecorder is already inactive after external Stop sharing', async () => {
  const env = installMockBrowserAPIs({});
  try {
    const engine = new WebScreenRecorderEngine();
    const cb = makeCallbacks();
    await engine.start(DEFAULT_SETTINGS, cb.callbacks);

    const recorder = env.getRecorder();
    recorder.emitChunk(777);
    recorder.simulateExternalStop(35);
    env.videoTrack.emitEnded();

    // Concurrent calls to stop() share the active stop promise and recover the blob.
    const [r1, r2] = await Promise.all([engine.stop(), engine.stop()]);
    assert.equal(r1.blob.size, 777);
    assert.equal(r2.blob.size, 777);
    assert.equal(r1, r2);
  } finally {
    env.restore();
  }
});

test('WebScreenRecorderEngine preserves video recording if microphone permission/init fails', async () => {
  const env = installMockBrowserAPIs({
    withSystemAudio: false,
    withMic: true,
    micRejects: true,
    chunksOnStop: [600],
  });
  try {
    const engine = new WebScreenRecorderEngine();
    const cb = makeCallbacks();
    await engine.start({ ...DEFAULT_SETTINGS, includeMicrophone: true }, cb.callbacks);

    assert.equal(cb.micWarnings.length, 1);
    assert.deepEqual(cb.getAudioStatus(), { hasMic: false, hasInternal: false });
    const res = await engine.stop();
    assert.equal(res.blob.size, 600);
    assert.equal(res.hasMicrophone, false);
  } finally {
    env.restore();
  }
});

test('WebScreenRecorderEngine rejects cleanly on empty output or MediaRecorder.onerror', async () => {
  const envEmpty = installMockBrowserAPIs({ chunksOnStop: [] });
  try {
    const engine = new WebScreenRecorderEngine();
    const cb = makeCallbacks();
    await engine.start(DEFAULT_SETTINGS, cb.callbacks);
    await assert.rejects(() => engine.stop(), /No video data was captured/i);
    assert.equal(envEmpty.videoTrack.stopped, true);
  } finally {
    envEmpty.restore();
  }

  const envErr = installMockBrowserAPIs({ triggerErrorInRecorder: true });
  try {
    const engine = new WebScreenRecorderEngine();
    const cb = makeCallbacks();
    await engine.start(DEFAULT_SETTINGS, cb.callbacks);
    await assert.rejects(() => engine.stop(), /encoding error/i);
    await assert.rejects(() => engine.stop(), /encoding error/i);
    assert.equal(envErr.videoTrack.stopped, true);
  } finally {
    envErr.restore();
  }
});

test('WebScreenRecorderEngine keeps captured data and notifies the UI on a mid-recording encoder error', async () => {
  const env = installMockBrowserAPIs({});
  try {
    const engine = new WebScreenRecorderEngine();
    const cb = makeCallbacks();
    await engine.start(DEFAULT_SETTINGS, cb.callbacks);
    env.getRecorder().emitChunk(900);
    env.getRecorder().onerror?.();
    assert.equal(cb.interruptions.length, 1);
    assert.equal((await engine.stop()).blob.size, 900);
  } finally {
    env.restore();
  }
});

test('WebScreenRecorderEngine waits for beforeRecord and releases streams if it is cancelled or sharing ends', async () => {
  const env = installMockBrowserAPIs({ chunksOnStop: [10] });
  try {
    const engine = new WebScreenRecorderEngine();
    const cb = makeCallbacks();

    let finishCountdown = () => {};
    const started = engine.start(DEFAULT_SETTINGS, {
      ...cb.callbacks,
      beforeRecord: () => new Promise((resolve) => (finishCountdown = resolve)),
    });
    await new Promise((r) => setTimeout(r, 5));
    assert.equal(cb.getStartedCount(), 0);
    assert.equal(env.getRecorder(), undefined);
    finishCountdown();
    await started;
    assert.equal(cb.getStartedCount(), 1);
    await engine.stop();

    env.videoTrack.stopped = false;
    await assert.rejects(
      engine.start(DEFAULT_SETTINGS, {
        ...cb.callbacks,
        beforeRecord: () => Promise.reject(new Error('cancelled')),
      }),
      /cancelled/,
    );
    assert.equal(env.videoTrack.stopped, true);

    env.videoTrack.stopped = false;
    const ended = engine.start(DEFAULT_SETTINGS, {
      ...cb.callbacks,
      beforeRecord: () => new Promise(() => {}),
    });
    setTimeout(() => env.videoTrack.emitEnded(), 5);
    await assert.rejects(ended, /sharing ended/i);
    assert.equal(env.videoTrack.stopped, true);
    assert.equal(cb.getStartedCount(), 1);
  } finally {
    env.restore();
  }
});
