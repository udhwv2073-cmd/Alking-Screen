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
  private sessionStarted = false;
  private isFinalized = false;
  private interruptionNotified = false;
  private finalizedResult: ActiveRecordingResult | null = null;
  private finalizeError: Error | null = null;
  private activeStopPromise: Promise<ActiveRecordingResult> | null = null;
  private pendingStopResolve: ((result: ActiveRecordingResult) => void) | null = null;
  private pendingStopReject: ((err: Error) => void) | null = null;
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
    this.sessionStarted = false;
    this.isFinalized = false;
    this.interruptionNotified = false;
    this.finalizedResult = null;
    this.finalizeError = null;
    this.activeStopPromise = null;
    this.pendingStopResolve = null;
    this.pendingStopReject = null;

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
            noiseSuppression: settings.noiseReduction,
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
    const volumes = [
      { tracks: systemAudioTracks, percent: settings.deviceVolume },
      { tracks: micAudioTracks, percent: settings.microphoneVolume },
    ].filter((source) => source.tracks.length > 0);
    if (volumes.length === 2 || volumes.some((source) => source.percent !== 100)) {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        const ctx = new AudioCtx();
        this.audioContext = ctx;
        const destination = ctx.createMediaStreamDestination();
        for (const { tracks, percent } of volumes) {
          const source = ctx.createMediaStreamSource(new MediaStream(tracks));
          if (percent === 100) {
            source.connect(destination);
          } else {
            const gain = ctx.createGain();
            gain.gain.value = percent / 100;
            source.connect(gain).connect(destination);
          }
        }
        outputTracks.push(...destination.stream.getAudioTracks());
      } catch {
        // Fallback: keep one source at its original level if Web Audio fails; device audio wins.
        if (volumes.length === 2) {
          this.micStream?.getTracks().forEach((track) => track.stop());
          this.micStream = null;
          this.hasMicAudio = false;
          callbacks.onMicWarning('Audio mixing unavailable; continuing without microphone.');
        }
        outputTracks.push(...volumes[0].tracks);
      }
    } else if (systemAudioTracks.length > 0) {
      outputTracks.push(...systemAudioTracks);
    } else if (micAudioTracks.length > 0) {
      outputTracks.push(...micAudioTracks);
    }

    callbacks.onAudioStatus(this.hasMicAudio, this.hasInternalAudio);

    if (callbacks.beforeRecord) {
      const sharingEnded = new Promise<never>((_, reject) => {
        const fail = () => {
          const err = new Error('Screen sharing ended before recording started.');
          err.name = 'AbortError';
          reject(err);
        };
        if (videoTrack.readyState === 'ended') fail();
        else videoTrack.addEventListener('ended', fail, { once: true });
      });
      try {
        await Promise.race([sharingEnded, callbacks.beforeRecord()]);
      } catch (err) {
        this.cleanupStreams();
        throw err;
      }
    }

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
      if (this.isFinalized) return;
      if (event.data && event.data.size > 0) {
        this.chunks.push(event.data);
        this.totalBytes += event.data.size;
        callbacks.onChunkSize(this.totalBytes);
      }
    };

    const notifyInterrupted = (reason: string) => {
      if (this.interruptionNotified || this.activeStopPromise) return;
      this.interruptionNotified = true;
      callbacks.onInterrupted(reason);
    };

    recorder.onerror = () => {
      if (this.chunks.length > 0) {
        // Keep everything captured before the encoder failed.
        this.finalizeSuccess();
      } else {
        const err = new Error('MediaRecorder encountered an encoding error.');
        err.name = 'InvalidStateError';
        this.finalizeFailure(err);
      }
      notifyInterrupted('The video encoder failed; recording stopped.');
    };

    recorder.onstop = () => {
      this.finalizeSuccess();
      notifyInterrupted('Recording was stopped by the browser.');
    };

    const handleEnded = () =>
      notifyInterrupted('Screen sharing ended by the browser or operating system.');
    this.displayEndedListener = handleEnded;
    videoTrack.addEventListener('ended', handleEnded);

    this.startedAtMs = Date.now();
    try {
      // Emit chunks every second so the live file size counter stays accurate.
      recorder.start(1000);
      this.sessionStarted = true;
    } catch (err) {
      this.sessionStarted = false;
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
    if (this.finalizedResult) {
      return this.finalizedResult;
    }
    if (this.finalizeError) {
      throw this.finalizeError;
    }
    if (this.activeStopPromise) {
      return this.activeStopPromise;
    }
    if (!this.sessionStarted || (!this.recorder && !this.isFinalized)) {
      throw new Error('No active screen recording session to stop.');
    }

    this.activeStopPromise = new Promise<ActiveRecordingResult>((resolve, reject) => {
      let safetyTimer: ReturnType<typeof setTimeout> | null = null;

      this.pendingStopResolve = (result) => {
        if (safetyTimer !== null) {
          clearTimeout(safetyTimer);
          safetyTimer = null;
        }
        resolve(result);
      };
      this.pendingStopReject = (err) => {
        if (safetyTimer !== null) {
          clearTimeout(safetyTimer);
          safetyTimer = null;
        }
        reject(err);
      };

      const recorder = this.recorder;
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch (err) {
          this.finalizeFailure(
            err instanceof Error ? err : new Error('Failed to stop recorder.'),
          );
          return;
        }
      } else {
        // External stop (e.g. browser Stop sharing) already transitioned MediaRecorder to inactive.
        // Wait briefly for queued ondataavailable/onstop before finalizing remaining chunks.
        safetyTimer = setTimeout(() => {
          if (!this.isFinalized) {
            this.finalizeSuccess();
          }
        }, 250);
      }
    });

    return this.activeStopPromise;
  }

  private finalizeSuccess(): void {
    if (this.isFinalized) return;
    this.isFinalized = true;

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

    if (!blob || blob.size <= 0) {
      const emptyErr = new Error('No video data was captured before stopping.');
      emptyErr.name = 'InvalidStateError';
      this.finalizeError = emptyErr;
      const reject = this.pendingStopReject;
      this.pendingStopResolve = null;
      this.pendingStopReject = null;
      reject?.(emptyErr);
      return;
    }

    this.finalizedResult = result;
    const resolve = this.pendingStopResolve;
    this.pendingStopResolve = null;
    this.pendingStopReject = null;
    resolve?.(result);
  }

  private finalizeFailure(err: Error): void {
    if (this.isFinalized) return;
    this.isFinalized = true;
    this.chunks = [];
    this.totalBytes = 0;
    this.cleanupStreams();
    this.finalizeError = err;

    const reject = this.pendingStopReject;
    this.pendingStopResolve = null;
    this.pendingStopReject = null;
    reject?.(err);
  }

  cleanupStreams(): void {
    const videoTrack = this.displayStream?.getVideoTracks()[0];
    if (videoTrack && this.displayEndedListener) {
      videoTrack.removeEventListener('ended', this.displayEndedListener);
      this.displayEndedListener = null;
    }
    if (this.recorder) {
      this.recorder.ondataavailable = null;
      this.recorder.onerror = null;
      this.recorder.onstop = null;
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
