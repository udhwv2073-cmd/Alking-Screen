import {
  computeVideoBitrate,
  getResolutionTarget,
  selectSupportedMimeType,
} from './config';
import type {
  ActiveRecordingResult,
  RecordingStartCallbacks,
  ScreenRecorderSettings,
} from './types';

/**
 * Real browser screen recording engine built on getDisplayMedia + MediaRecorder.
 * Supports optional microphone mixing via Web Audio API when both system audio
 * and microphone audio are active. Never simulates screen capture frames.
 */
export class WebScreenRecorderEngine {
  private displayStream: MediaStream | null = null;
  private micStream: MediaStream | null = null;
  private mixedStream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private totalBytes = 0;
  private startedAtMs = 0;
  private pausedAtMs: number | null = null;
  private accumulatedPausedMs = 0;
  private actualWidth = 0;
  private actualHeight = 0;
  private actualFps = 0;
  private hasMicAudio = false;
  private hasInternalAudio = false;
  private mimeType = 'video/webm';
  private stopPromiseResolver: ((result: ActiveRecordingResult) => void) | null = null;
  private stopPromiseRejecter: ((err: Error) => void) | null = null;
  private displayEndedListener: (() => void) | null = null;

  isSupported(): boolean {
    return (
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getDisplayMedia) &&
      typeof MediaRecorder !== 'undefined'
    );
  }

  canPauseResume(): boolean {
    return (
      typeof MediaRecorder !== 'undefined' &&
      typeof MediaRecorder.prototype.pause === 'function' &&
      typeof MediaRecorder.prototype.resume === 'function'
    );
  }

  async start(
    settings: ScreenRecorderSettings,
    callbacks: RecordingStartCallbacks,
  ): Promise<void> {
    if (!this.isSupported()) {
      const error = new Error('Screen recording APIs are not supported in this browser.');
      error.name = 'NotSupportedError';
      throw error;
    }

    if (this.recorder && this.recorder.state !== 'inactive') {
      const error = new Error('A recording session is already active.');
      error.name = 'InvalidStateError';
      throw error;
    }

    this.cleanupStreams();
    this.chunks = [];
    this.totalBytes = 0;
    this.pausedAtMs = null;
    this.accumulatedPausedMs = 0;

    const target = getResolutionTarget(settings.resolution);
    const videoConstraint: MediaTrackConstraints = {
      ...(target.width ? { width: { ideal: target.width } } : {}),
      ...(target.height ? { height: { ideal: target.height } } : {}),
      frameRate: { ideal: settings.fps, max: settings.fps },
    };

    // Explicit OS/browser consent prompt for screen sharing.
    const displayStream = await navigator.mediaDevices.getDisplayMedia({
      video: videoConstraint,
      audio: settings.includeInternalAudio,
    });
    this.displayStream = displayStream;

    const videoTrack = displayStream.getVideoTracks()[0];
    if (!videoTrack) {
      this.cleanupStreams();
      const error = new Error('No display video track was returned.');
      error.name = 'NotFoundError';
      throw error;
    }

    const vSettings = videoTrack.getSettings();
    this.actualWidth = vSettings.width ?? target.width ?? 1280;
    this.actualHeight = vSettings.height ?? target.height ?? 720;
    this.actualFps = Math.round(vSettings.frameRate ?? settings.fps);

    const systemAudioTracks = displayStream.getAudioTracks();
    this.hasInternalAudio = systemAudioTracks.length > 0;

    // Optional explicit microphone capture.
    let micAudioTracks: MediaStreamTrack[] = [];
    if (settings.includeMicrophone && navigator.mediaDevices.getUserMedia) {
      try {
        const micStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
          },
          video: false,
        });
        this.micStream = micStream;
        micAudioTracks = micStream.getAudioTracks();
      } catch (err) {
        const msg =
          err instanceof Error
            ? `Microphone skipped: ${err.message}`
            : 'Microphone permission denied; recording without microphone.';
        callbacks.onMicWarning(msg);
      }
    }
    this.hasMicAudio = micAudioTracks.length > 0;

    // Combine video + system audio + mic audio cleanly, falling back safely if
    // AudioContext mixing is unavailable so video capture is preserved.
    const outputTracks: MediaStreamTrack[] = [videoTrack];
    if (systemAudioTracks.length > 0 && micAudioTracks.length > 0) {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        const ctx = new AudioCtx();
        this.audioContext = ctx;
        const destination = ctx.createMediaStreamDestination();
        const sysSource = ctx.createMediaStreamSource(
          new MediaStream(systemAudioTracks),
        );
        const micSource = ctx.createMediaStreamSource(new MediaStream(micAudioTracks));
        sysSource.connect(destination);
        micSource.connect(destination);
        outputTracks.push(...destination.stream.getAudioTracks());
      } catch {
        // Fallback: preserve video and system audio if Web Audio mixing fails.
        this.micStream?.getTracks().forEach((track) => track.stop());
        this.micStream = null;
        this.hasMicAudio = false;
        outputTracks.push(...systemAudioTracks);
        callbacks.onMicWarning('Audio mixing unavailable; continuing without microphone.');
      }
    } else if (systemAudioTracks.length > 0) {
      outputTracks.push(...systemAudioTracks);
    } else if (micAudioTracks.length > 0) {
      outputTracks.push(...micAudioTracks);
    }

    callbacks.onAudioStatus(this.hasMicAudio, this.hasInternalAudio);

    const mixedStream = new MediaStream(outputTracks);
    this.mixedStream = mixedStream;

    const chosenMime = selectSupportedMimeType();
    const bitrate = computeVideoBitrate(
      settings.resolution,
      settings.fps,
      settings.quality,
    );

    const recorderOptions: MediaRecorderOptions = {
      videoBitsPerSecond: bitrate,
      ...(chosenMime ? { mimeType: chosenMime } : {}),
    };

    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(mixedStream, recorderOptions);
    } catch {
      this.cleanupStreams();
      const err = new Error('Unable to initialize MediaRecorder for this stream.');
      err.name = 'InvalidStateError';
      throw err;
    }

    this.recorder = recorder;
    this.mimeType = recorder.mimeType || chosenMime || 'video/webm';

    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data && event.data.size > 0) {
        this.chunks.push(event.data);
        this.totalBytes += event.data.size;
        callbacks.onChunkSize(this.totalBytes);
      }
    };

    recorder.onerror = () => {
      const err = new Error('MediaRecorder encountered an encoding error.');
      err.name = 'InvalidStateError';
      if (this.stopPromiseRejecter) {
        const reject = this.stopPromiseRejecter;
        this.stopPromiseResolver = null;
        this.stopPromiseRejecter = null;
        reject(err);
      }
      this.chunks = [];
      this.cleanupStreams();
    };

    recorder.onstop = () => {
      const now = Date.now();
      const effectivePaused =
        this.accumulatedPausedMs +
        (this.pausedAtMs !== null ? Math.max(0, now - this.pausedAtMs) : 0);
      const durationMs = Math.max(0, now - this.startedAtMs - effectivePaused);
      const blob = new Blob(this.chunks, { type: this.mimeType });
      // Release chunk references immediately so long recordings do not stay pinned in JS heap.
      this.chunks = [];
      this.totalBytes = 0;

      const result: ActiveRecordingResult = {
        blob,
        width: this.actualWidth,
        height: this.actualHeight,
        fps: this.actualFps,
        mimeType: this.mimeType,
        hasMicrophone: this.hasMicAudio,
        hasInternalAudio: this.hasInternalAudio,
        durationMs,
      };

      this.cleanupStreams();

      if (this.stopPromiseResolver) {
        const resolve = this.stopPromiseResolver;
        this.stopPromiseResolver = null;
        this.stopPromiseRejecter = null;
        resolve(result);
      }
    };

    const handleEnded = () => {
      callbacks.onInterrupted(
        'Screen sharing ended by the browser or operating system.',
      );
    };
    this.displayEndedListener = handleEnded;
    videoTrack.addEventListener('ended', handleEnded);

    this.startedAtMs = Date.now();
    try {
      // Emit chunks every second so the live file size counter stays accurate.
      recorder.start(1000);
    } catch (err) {
      this.chunks = [];
      this.cleanupStreams();
      throw err;
    }

    callbacks.onStreamStarted({
      stream: displayStream,
      width: this.actualWidth,
      height: this.actualHeight,
      fps: this.actualFps,
    });
  }

  pause(): boolean {
    if (!this.recorder || this.recorder.state !== 'recording') return false;
    try {
      this.recorder.pause();
      this.pausedAtMs = Date.now();
      return true;
    } catch {
      return false;
    }
  }

  resume(): boolean {
    if (!this.recorder || this.recorder.state !== 'paused') return false;
    try {
      this.recorder.resume();
      if (this.pausedAtMs !== null) {
        this.accumulatedPausedMs += Math.max(0, Date.now() - this.pausedAtMs);
        this.pausedAtMs = null;
      }
      return true;
    } catch {
      return false;
    }
  }

  async stop(): Promise<ActiveRecordingResult> {
    if (!this.recorder || this.recorder.state === 'inactive') {
      throw new Error('No active screen recording session to stop.');
    }
    return new Promise<ActiveRecordingResult>((resolve, reject) => {
      this.stopPromiseResolver = resolve;
      this.stopPromiseRejecter = reject;
      try {
        this.recorder?.stop();
      } catch (err) {
        this.stopPromiseResolver = null;
        this.stopPromiseRejecter = null;
        this.chunks = [];
        this.cleanupStreams();
        reject(err instanceof Error ? err : new Error('Failed to stop recorder.'));
      }
    });
  }

  cleanupStreams(): void {
    const videoTrack = this.displayStream?.getVideoTracks()[0];
    if (videoTrack && this.displayEndedListener) {
      videoTrack.removeEventListener('ended', this.displayEndedListener);
      this.displayEndedListener = null;
    }
    this.displayStream?.getTracks().forEach((track) => track.stop());
    this.micStream?.getTracks().forEach((track) => track.stop());
    this.displayStream = null;
    this.micStream = null;
    this.mixedStream = null;
    this.recorder = null;
    if (this.audioContext) {
      void this.audioContext.close().catch(() => {});
      this.audioContext = null;
    }
  }
}
