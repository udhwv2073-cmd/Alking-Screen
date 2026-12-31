import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildRecorderCapabilities,
  DEFAULT_RECORDER_SETTINGS,
  getFileExtensionForMime,
  selectSupportedMimeType,
} from './config';
import {
  detectNativeRecorderBridge,
  resolveNativePlaybackUri,
  type PluginListenerHandle,
} from './nativeBridge';
import {
  cleanupOrphanedRecordingBlobs,
  deleteLocalRecording,
  estimateLocalStorage,
  getLocalRecordingBlob,
  listLocalRecordings,
  listLocalTrash,
  saveRecordingLocally,
  updateLocalRecording,
} from './recordingsStore';
import {
  classifyInterruption,
  computeElapsedDurationMs,
  initialRecorderSnapshot,
  mapRecorderError,
  transitionRecorderState,
  type RecorderStateSnapshot,
  type RecorderTransitionEvent,
} from './stateMachine';
import { generateVideoThumbnail } from './thumbnail';
import { toSrt } from './captions';
import type {
  Caption,
  CaptionApi,
  CaptionLanguage,
  EditProgress,
  EditRequest,
  RecorderErrorCode,
  RecorderLifecycleEvent,
  RecordingMetadata,
  ScreenRecorderCapabilities,
  ScreenRecorderSettings,
  VoiceoverApi,
} from './types';
import {
  isValidRecordingMetadata,
  normalizeNativeRecordingFile,
  patchWebmDurationIfSafe,
  sanitizeRecorderSettings,
} from './validation';
import { WebScreenRecorderEngine } from './webScreenRecorderEngine';

const SETTINGS_STORAGE_KEY = 'alking_screen_recorder_settings';
const MAX_EVENTS = 24;
const MAX_TITLE_CHARS = 80;

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString([], {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function makeEvent(
  type: RecorderLifecycleEvent['type'],
  message: string,
  code?: RecorderErrorCode,
): RecorderLifecycleEvent {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: nowTimeLabel(),
    type,
    message,
    code,
  };
}

function loadSettings(): ScreenRecorderSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_RECORDER_SETTINGS };
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_RECORDER_SETTINGS };
    return sanitizeRecorderSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_RECORDER_SETTINGS };
  }
}

function buildInitialCapabilities(): ScreenRecorderCapabilities {
  const nativeBridge = detectNativeRecorderBridge();
  return buildRecorderCapabilities({
    hasDisplayMedia:
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getDisplayMedia),
    hasMediaRecorder: typeof MediaRecorder !== 'undefined',
    hasPauseResume:
      typeof MediaRecorder !== 'undefined' &&
      typeof MediaRecorder.prototype.pause === 'function',
    hasGetUserMedia:
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia),
    hasIndexedDB: typeof indexedDB !== 'undefined',
    hasShareFiles:
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function',
    isSecureContext:
      typeof window !== 'undefined' ? window.isSecureContext : true,
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
    preferredMimeType: selectSupportedMimeType(),
    nativeBridge,
    nativeSupportsPauseResume: nativeBridge.detected
      ? nativeBridge.platform === 'android'
      : undefined,
    nativeSupportsInternalAudio: nativeBridge.detected
      ? nativeBridge.platform === 'ios'
      : undefined,
  });
}

export function useScreenRecorder() {
  const engineRef = useRef<WebScreenRecorderEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new WebScreenRecorderEngine();
  }

  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const snapshotRef = useRef<RecorderStateSnapshot>(initialRecorderSnapshot);
  const countdownTimerRef = useRef<number | null>(null);
  const abortCountdownRef = useRef<(() => void) | null>(null);
  const elapsedTimerRef = useRef<number | null>(null);
  const startInFlightRef = useRef(false);
  const stopInFlightRef = useRef(false);

  const [snapshot, setSnapshot] = useState<RecorderStateSnapshot>(
    initialRecorderSnapshot,
  );
  const [settings, setSettings] = useState<ScreenRecorderSettings>(loadSettings);
  const [capabilities, setCapabilities] = useState<ScreenRecorderCapabilities>(
    buildInitialCapabilities,
  );
  const [countdownRemaining, setCountdownRemaining] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [recordings, setRecordings] = useState<RecordingMetadata[]>([]);
  const [trash, setTrash] = useState<RecordingMetadata[]>([]);
  const [captionProgress, setCaptionProgress] = useState<CaptionApi['progress']>(null);
  const [isLoadingRecordings, setIsLoadingRecordings] = useState(true);
  const [recordingsError, setRecordingsError] = useState<RecorderErrorCode | null>(null);
  /** Recordings repaired after a crash that the user has not been told about yet. */
  const [recoveredCount, setRecoveredCount] = useState(0);
  const [editProgress, setEditProgress] = useState<EditProgress | null>(null);
  const [recentlyCompletedRecording, setRecentlyCompletedRecording] =
    useState<RecordingMetadata | null>(null);
  const completedTimerRef = useRef<number | null>(null);
  const [activeAudioStatus, setActiveAudioStatus] = useState<{
    hasMic: boolean;
    hasInternal: boolean;
  }>({ hasMic: false, hasInternal: false });
  const [events, setEvents] = useState<RecorderLifecycleEvent[]>(() => [
    makeEvent('state', 'Screen recorder engine initialized'),
  ]);

  const dismissCompletedNotice = useCallback(() => {
    if (completedTimerRef.current !== null) {
      window.clearTimeout(completedTimerRef.current);
      completedTimerRef.current = null;
    }
    setRecentlyCompletedRecording(null);
  }, []);

  const markRecentlyCompleted = useCallback((item: RecordingMetadata) => {
    if (completedTimerRef.current !== null) {
      window.clearTimeout(completedTimerRef.current);
    }
    setRecentlyCompletedRecording(item);
    completedTimerRef.current = window.setTimeout(() => {
      setRecentlyCompletedRecording(null);
      completedTimerRef.current = null;
    }, 9000);
  }, []);

  const appendEvent = useCallback(
    (type: RecorderLifecycleEvent['type'], message: string, code?: RecorderErrorCode) => {
      setEvents((prev) => [makeEvent(type, message, code), ...prev].slice(0, MAX_EVENTS));
    },
    [],
  );

  const appendError = useCallback(
    (err: unknown, type: RecorderLifecycleEvent['type'] = 'error') => {
      const mapped = mapRecorderError(err);
      appendEvent(type, mapped.message, mapped.code);
      return mapped.code;
    },
    [appendEvent],
  );

  const dispatch = useCallback((event: RecorderTransitionEvent) => {
    const next = transitionRecorderState(snapshotRef.current, event);
    snapshotRef.current = next;
    setSnapshot(next);
    return next;
  }, []);

  const clearCountdownTimer = useCallback(() => {
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
  }, []);

  const clearElapsedTimer = useCallback(() => {
    if (elapsedTimerRef.current !== null) {
      window.clearInterval(elapsedTimerRef.current);
      elapsedTimerRef.current = null;
    }
  }, []);

  const clearTimers = useCallback(() => {
    clearCountdownTimer();
    clearElapsedTimer();
  }, [clearCountdownTimer, clearElapsedTimer]);

  const syncNativeState = useCallback(
    (
      nextState: string | undefined,
      nextElapsedMs: number | undefined,
      nextBytes: number | undefined,
      hasMic: boolean | undefined,
      hasInternal: boolean | undefined,
    ) => {
      if (typeof hasMic === 'boolean' && (nextState === 'recording' || nextState === 'paused')) {
        setActiveAudioStatus({ hasMic, hasInternal: hasInternal === true });
      }
      if (typeof nextElapsedMs === 'number' && Number.isFinite(nextElapsedMs)) {
        setElapsedMs(Math.max(0, nextElapsedMs));
      }
      const currentState = snapshotRef.current.state;
      if (nextState === 'recording') {
        if (currentState === 'paused') {
          dispatch({ type: 'RESUME', nowMs: Date.now() });
        } else if (currentState !== 'recording') {
          const offsetMs =
            typeof nextElapsedMs === 'number' && Number.isFinite(nextElapsedMs)
              ? Math.max(0, nextElapsedMs)
              : 0;
          dispatch({ type: 'START_RECORDING', nowMs: Date.now() - offsetMs });
        }
        if (typeof nextBytes === 'number' && Number.isFinite(nextBytes)) {
          dispatch({ type: 'UPDATE_BYTES', bytes: nextBytes });
        }
      } else if (nextState === 'paused') {
        if (currentState !== 'paused') {
          // After Activity recreation the UI is idle; START_RECORDING is a no-op if already active.
          const nowMs = Date.now();
          dispatch({ type: 'START_RECORDING', nowMs: nowMs - Math.max(0, nextElapsedMs || 0) });
          dispatch({ type: 'PAUSE', nowMs });
        }
        if (typeof nextBytes === 'number' && Number.isFinite(nextBytes)) {
          dispatch({ type: 'UPDATE_BYTES', bytes: nextBytes });
        }
      } else if (nextState === 'stopping') {
        dispatch({ type: 'BEGIN_STOP' });
      } else if (nextState === 'idle') {
        stopInFlightRef.current = false;
        startInFlightRef.current = false;
        if (currentState !== 'idle' && currentState !== 'error') {
          dispatch({ type: 'COMPLETE' });
          setActiveAudioStatus({ hasMic: false, hasInternal: false });
        }
      }
    },
    [dispatch],
  );

  const refreshTrash = useCallback(async () => {
    const bridge = detectNativeRecorderBridge();
    try {
      if (!bridge.detected) {
        setTrash(await listLocalTrash());
        return;
      }
      const res = await bridge.plugin?.listTrash?.();
      setTrash(
        (res?.files ?? [])
          .map((file) => normalizeNativeRecordingFile(file, bridge.engine!))
          .filter((item): item is RecordingMetadata => item !== null),
      );
    } catch (err) {
      appendError(err, 'storage');
    }
  }, [appendError]);

  const refreshRecordings = useCallback(async () => {
    void refreshTrash();
    setIsLoadingRecordings(true);
    setRecordingsError(null);
    const bridge = detectNativeRecorderBridge();
    if (bridge.detected && bridge.plugin && bridge.engine) {
      try {
        const res = await bridge.plugin.listRecordings();
        const normalized = Array.isArray(res.files)
          ? res.files
              .map((file) => normalizeNativeRecordingFile(file, bridge.engine!))
              .filter((item): item is RecordingMetadata => item !== null)
          : [];
        setRecordings(normalized);
        if (res.recoveredCount) setRecoveredCount(res.recoveredCount);
        return;
      } catch (err) {
        const mapped = mapRecorderError(err);
        setRecordingsError(mapped.code);
        appendEvent('storage', mapped.message, mapped.code);
        return;
      } finally {
        setIsLoadingRecordings(false);
      }
    }

    try {
      const items = await listLocalRecordings();
      setRecordings(items.filter(isValidRecordingMetadata));
    } catch (err) {
      const mapped = mapRecorderError(err);
      setRecordingsError(mapped.code);
      appendEvent('storage', mapped.message, mapped.code);
    } finally {
      setIsLoadingRecordings(false);
    }
  }, [appendEvent, refreshTrash]);

  const refreshStorageAndCapabilities = useCallback(async () => {
    const nativeBridge = detectNativeRecorderBridge();
    if (nativeBridge.detected && nativeBridge.plugin) {
      try {
        const nativeCaps = await nativeBridge.plugin.getCapabilities();
        setCapabilities(
          buildRecorderCapabilities({
            hasDisplayMedia: false,
            hasMediaRecorder: false,
            hasPauseResume: nativeCaps.supportsPauseResume,
            hasGetUserMedia: false,
            hasIndexedDB: false,
            hasShareFiles: true,
            isSecureContext: true,
            userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
            preferredMimeType: 'video/mp4',
            nativeBridge,
            nativeSupportsPauseResume: nativeCaps.supportsPauseResume,
            nativeSupportsInternalAudio: Boolean(nativeCaps.supportsInternalAudio),
            nativeSupportsNoiseReduction: nativeCaps.supportsNoiseReduction,
            storageEstimate: {
              freeBytes: nativeCaps.availableStorageBytes,
              totalBytes: null,
            },
          }),
        );
        // An edit started before the screen was closed goes on without it.
        setEditProgress(nativeCaps.edit ?? null);
        // Re-sync live recording state after Activity recreation or app foregrounding.
        if (nativeCaps.activeState) {
          syncNativeState(
            nativeCaps.activeState,
            nativeCaps.elapsedMs,
            nativeCaps.recordedBytes,
            nativeCaps.hasMicrophone,
            nativeCaps.hasInternalAudio,
          );
        }
        return;
      } catch {
        // Fall through to web probe if native call throws.
      }
    }

    const storageEstimate = await estimateLocalStorage();
    setCapabilities(
      buildRecorderCapabilities({
        hasDisplayMedia:
          typeof navigator !== 'undefined' &&
          Boolean(navigator.mediaDevices?.getDisplayMedia),
        hasMediaRecorder: typeof MediaRecorder !== 'undefined',
        hasPauseResume:
          typeof MediaRecorder !== 'undefined' &&
          typeof MediaRecorder.prototype.pause === 'function',
        hasGetUserMedia:
          typeof navigator !== 'undefined' &&
          Boolean(navigator.mediaDevices?.getUserMedia),
        hasIndexedDB: typeof indexedDB !== 'undefined',
        hasShareFiles:
          typeof navigator !== 'undefined' &&
          typeof navigator.share === 'function' &&
          typeof navigator.canShare === 'function',
        isSecureContext:
          typeof window !== 'undefined' ? window.isSecureContext : true,
        userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
        preferredMimeType: selectSupportedMimeType(),
        nativeBridge,
        storageEstimate,
      }),
    );
  }, [syncNativeState]);

  // Wire real native Capacitor plugin events when hosted in Android/iOS shells.
  useEffect(() => {
    const bridge = detectNativeRecorderBridge();
    const handles: PluginListenerHandle[] = [];
    let disposed = false;

    const addSafe = async (promise: Promise<PluginListenerHandle> | undefined) => {
      if (!promise) return;
      try {
        const handle = await promise;
        if (disposed) {
          void handle.remove().catch(() => {});
        } else {
          handles.push(handle);
        }
      } catch {
        // Ignore optional event registration errors on older plugin versions.
      }
    };

    if (bridge.detected && bridge.plugin?.addListener) {
      const plugin = bridge.plugin;
      void addSafe(
        plugin.addListener?.('stateChange', (payload) => {
          if (disposed) return;
          syncNativeState(
            payload.state,
            payload.elapsedMs,
            payload.recordedBytes,
            payload.hasMicrophone,
            payload.hasInternalAudio,
          );
        }),
      );
      void addSafe(
        plugin.addListener?.('recordingComplete', (payload) => {
          if (disposed) return;
          const valid = normalizeNativeRecordingFile(payload.file, bridge.engine!);
          if (valid) {
            markRecentlyCompleted(valid);
            appendEvent(
              'storage',
              `Saved recording (${valid.width}×${valid.height})`,
            );
          }
          void refreshRecordings();
          void refreshStorageAndCapabilities();
        }),
      );
      void addSafe(
        plugin.addListener?.('interruption', (payload) => {
          if (disposed) return;
          appendEvent('interruption', payload.reason);
          // The service failed before capture began, so no later event leaves this state.
          if (snapshotRef.current.state === 'requesting_consent') {
            const code = classifyInterruption(payload.reason);
            dispatch({ type: 'FAIL', error: mapRecorderError({ code, message: payload.reason }) });
          }
        }),
      );
      void addSafe(
        plugin.addListener?.('audioWarning', (payload) => {
          if (disposed) return;
          appendEvent('audio', payload.message);
        }),
      );
      void addSafe(
        plugin.addListener?.('captionProgress', (payload) => {
          if (!disposed) setCaptionProgress(payload);
        }),
      );
      void addSafe(
        plugin.addListener?.('editProgress', ({ state, percent, kind }) => {
          if (disposed) return;
          setEditProgress(state === 'running' ? { percent, kind } : null);
          // Covers an edit whose request was lost when the screen was closed.
          if (state === 'done' && kind === 'video') void refreshRecordings();
        }),
      );
      void addSafe(
        plugin.addListener?.('gallerySaved', (payload) => {
          if (disposed) return;
          appendEvent(
            payload.saved ? 'storage' : 'error',
            payload.saved
              ? 'Saved recording to the gallery'
              : 'Could not save to the gallery; the recording is still in the app.',
          );
          void refreshRecordings();
          void refreshStorageAndCapabilities();
        }),
      );
      void addSafe(
        plugin.addListener?.('lowStorage', () => {
          if (disposed) return;
          appendEvent('storage', 'Low storage warning from native recorder.');
          void refreshStorageAndCapabilities();
        }),
      );
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void refreshStorageAndCapabilities();
        // The Quick Settings tile can finish a recording while the app is in the background.
        if (bridge.detected) void refreshRecordings();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    void refreshRecordings();
    void refreshStorageAndCapabilities();

    let orphanTimer: number | null = null;
    if (!bridge.detected) {
      // Run non-blocking orphan blob cleanup after initial mount when idle.
      orphanTimer = window.setTimeout(() => {
        if (
          disposed ||
          startInFlightRef.current ||
          stopInFlightRef.current ||
          snapshotRef.current.state !== 'idle'
        ) {
          return;
        }
        void cleanupOrphanedRecordingBlobs()
          .then((removed) => {
            if (!disposed && removed > 0) {
              appendEvent('storage', `Cleaned up ${removed} orphaned recording blob(s)`);
            }
          })
          .catch(() => {
            // Keep startup non-blocking if IndexedDB cleanup fails.
          });
      }, 1500);
    }

    return () => {
      disposed = true;
      if (orphanTimer !== null) {
        window.clearTimeout(orphanTimer);
      }
      if (completedTimerRef.current !== null) {
        window.clearTimeout(completedTimerRef.current);
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      handles.forEach((handle) => void handle.remove().catch(() => {}));
      clearTimers();
      engineRef.current?.cleanupStreams();
    };
  }, [
    appendEvent,
    clearTimers,
    dispatch,
    markRecentlyCompleted,
    refreshRecordings,
    refreshStorageAndCapabilities,
    syncNativeState,
  ]);

  useEffect(() => {
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage errors in private sandboxes.
    }
    void detectNativeRecorderBridge()
      .plugin?.saveSettings?.(settings)
      .catch(() => {});
  }, [settings]);

  const stopRecording = useCallback(async () => {
    if (stopInFlightRef.current) return;

    const currentState = snapshotRef.current.state;
    const bridge = detectNativeRecorderBridge();
    if (bridge.detected && bridge.plugin) {
      if (currentState !== 'recording' && currentState !== 'paused') {
        return;
      }
      stopInFlightRef.current = true;
      dispatch({ type: 'BEGIN_STOP' });
      try {
        await bridge.plugin.stopRecording();
        await refreshRecordings();
        await refreshStorageAndCapabilities();
      } catch (err) {
        const mapped = mapRecorderError(err);
        if (mapped.code === 'stop_in_progress') {
          appendEvent('state', mapped.message, mapped.code);
        } else {
          dispatch({ type: 'FAIL', error: mapped });
          appendEvent('error', mapped.message, mapped.code);
          // Listing the library repairs a recording that could not be finished.
          void refreshRecordings();
        }
      } finally {
        stopInFlightRef.current = false;
      }
      return;
    }

    const engine = engineRef.current;
    if (!engine) return;
    if (currentState !== 'recording' && currentState !== 'paused') {
      return;
    }

    stopInFlightRef.current = true;
    clearElapsedTimer();
    dispatch({ type: 'BEGIN_STOP' });
    appendEvent('state', 'Stopping screen recording');

    try {
      const result = await engine.stop();
      if (previewVideoRef.current) {
        previewVideoRef.current.srcObject = null;
      }

      if (!result.blob || result.blob.size <= 0) {
        throw {
          code: 'recording_finalize_failed',
          message: 'No video data was captured before stopping.',
        };
      }

      dispatch({ type: 'BEGIN_SAVE' });
      const finalizedBlob = await patchWebmDurationIfSafe(
        result.blob,
        result.durationMs,
      );
      const thumbnailDataUrl = await generateVideoThumbnail(finalizedBlob);
      const createdAt = Date.now();
      const id = `rec-${createdAt}-${Math.random().toString(36).slice(2, 7)}`;
      const dateStr = new Date(createdAt).toLocaleString([], {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
      const metadata: RecordingMetadata = {
        id,
        title: `Screen Recording · ${dateStr}`,
        createdAt,
        durationMs: Math.max(0, Math.round(result.durationMs)),
        sizeBytes: finalizedBlob.size,
        width: result.width,
        height: result.height,
        fps: result.fps,
        mimeType: finalizedBlob.type || result.mimeType,
        hasMicrophone: result.hasMicrophone,
        hasInternalAudio: result.hasInternalAudio,
        orientation: result.height > result.width ? 'portrait' : 'landscape',
        engine: capabilities.engine,
        thumbnailDataUrl,
      };

      await saveRecordingLocally(metadata, finalizedBlob);
      await refreshRecordings();
      await refreshStorageAndCapabilities();
      setElapsedMs(0);
      setActiveAudioStatus({ hasMic: false, hasInternal: false });
      dispatch({ type: 'COMPLETE' });
      markRecentlyCompleted(metadata);
      appendEvent(
        'storage',
        `Saved recording locally (${metadata.width}×${metadata.height})`,
      );
    } catch (err) {
      if (previewVideoRef.current) {
        previewVideoRef.current.srcObject = null;
      }
      const mapped = mapRecorderError(err);
      dispatch({ type: 'FAIL', error: mapped });
      appendEvent('error', mapped.message, mapped.code);
    } finally {
      stopInFlightRef.current = false;
    }
  }, [
    appendEvent,
    capabilities.engine,
    clearElapsedTimer,
    dispatch,
    markRecentlyCompleted,
    refreshRecordings,
    refreshStorageAndCapabilities,
  ]);

  const runCountdown = useCallback(
    (seconds: number) =>
      new Promise<void>((resolve, reject) => {
        clearCountdownTimer();
        let remaining = seconds;
        setCountdownRemaining(remaining);
        dispatch({ type: 'START_COUNTDOWN' });
        abortCountdownRef.current = () => {
          const err = new Error('Countdown cancelled.');
          err.name = 'AbortError';
          reject(err);
        };
        countdownTimerRef.current = window.setInterval(() => {
          remaining -= 1;
          setCountdownRemaining(Math.max(0, remaining));
          if (remaining <= 0) {
            clearCountdownTimer();
            resolve();
          }
        }, 1000);
      }),
    [clearCountdownTimer, dispatch],
  );

  const launchCapture = useCallback(async () => {
    if (startInFlightRef.current) return;
    const currentState = snapshotRef.current.state;
    if (
      currentState === 'requesting_consent' ||
      currentState === 'recording' ||
      currentState === 'paused' ||
      currentState === 'stopping' ||
      currentState === 'saving'
    ) {
      return;
    }

    startInFlightRef.current = true;
    const bridge = detectNativeRecorderBridge();
    if (bridge.detected && bridge.plugin) {
      dispatch({ type: 'REQUEST_CONSENT' });
      appendEvent('permission', 'Requesting native system recording consent');
      try {
        let effectiveSettings: ScreenRecorderSettings = {
          ...settings,
          includeInternalAudio: capabilities.supportsInternalAudio
            ? settings.includeInternalAudio
            : false,
        };
        // Android guards device-audio capture with the same permission as the microphone.
        if (effectiveSettings.includeMicrophone || effectiveSettings.includeInternalAudio) {
          const perm = await bridge.plugin.requestMicrophonePermission();
          if (!perm.granted) {
            appendEvent(
              'audio',
              'Audio permission denied; continuing with video only.',
            );
            effectiveSettings = {
              ...effectiveSettings,
              includeMicrophone: false,
              includeInternalAudio: false,
            };
          }
        }
        await bridge.plugin.startRecording(effectiveSettings);
      } catch (err) {
        const mapped = mapRecorderError(err);
        dispatch({ type: 'FAIL', error: mapped });
        appendEvent('error', mapped.message, mapped.code);
      } finally {
        startInFlightRef.current = false;
      }
      return;
    }

    const engine = engineRef.current;
    if (!engine) {
      startInFlightRef.current = false;
      return;
    }

    dispatch({ type: 'REQUEST_CONSENT' });
    appendEvent('permission', 'Requesting screen capture consent');

    try {
      await engine.start(settings, {
        beforeRecord:
          settings.countdownSeconds > 0
            ? () => runCountdown(settings.countdownSeconds)
            : undefined,
        onChunkSize: (totalBytes) => {
          dispatch({ type: 'UPDATE_BYTES', bytes: totalBytes });
        },
        onInterrupted: (reason) => {
          clearElapsedTimer();
          appendEvent('interruption', reason);
          void stopRecording();
        },
        onMicWarning: (msg) => {
          appendEvent('audio', msg);
        },
        onAudioStatus: (hasMic, hasInternal) => {
          setActiveAudioStatus({ hasMic, hasInternal });
          appendEvent(
            'audio',
            `Audio tracks — internal: ${hasInternal ? 'on' : 'off'}, mic: ${hasMic ? 'on' : 'off'}`,
          );
        },
        onStreamStarted: ({ stream, width, height, fps }) => {
          if (previewVideoRef.current) {
            previewVideoRef.current.srcObject = stream;
            void previewVideoRef.current.play().catch(() => {});
          }
          const startNow = Date.now();
          dispatch({ type: 'START_RECORDING', nowMs: startNow });
          setElapsedMs(0);
          appendEvent(
            'state',
            `Recording started (${width}×${height} · ${fps} fps)`,
          );
          clearElapsedTimer();
          elapsedTimerRef.current = window.setInterval(() => {
            const elapsed = computeElapsedDurationMs(snapshotRef.current, Date.now());
            setElapsedMs(elapsed);
            const limitMs = settings.maxDurationMinutes * 60_000;
            if (limitMs > 0 && elapsed >= limitMs) {
              appendEvent('interruption', 'Maximum recording duration reached.');
              void stopRecording();
            }
          }, 250);
        },
      });
    } catch (err) {
      clearTimers();
      setCountdownRemaining(0);
      // cancelCountdown() already returned the UI to idle.
      if (snapshotRef.current.state === 'idle') return;
      const mapped = mapRecorderError(err);
      dispatch({ type: 'FAIL', error: mapped });
      appendEvent('error', mapped.message, mapped.code);
    } finally {
      startInFlightRef.current = false;
    }
  }, [
    appendEvent,
    capabilities.supportsInternalAudio,
    clearElapsedTimer,
    clearTimers,
    dispatch,
    runCountdown,
    settings,
    stopRecording,
  ]);

  const startRecordingFlow = useCallback(() => {
    const currentState = snapshotRef.current.state;
    if (
      startInFlightRef.current ||
      stopInFlightRef.current ||
      currentState === 'countdown' ||
      currentState === 'requesting_consent' ||
      currentState === 'recording' ||
      currentState === 'paused' ||
      currentState === 'stopping' ||
      currentState === 'saving'
    ) {
      return;
    }

    dismissCompletedNotice();

    if (!capabilities.supportsScreenCapture) {
      dispatch({
        type: 'FAIL',
        error: {
          code: capabilities.isSecureContext ? 'not_supported' : 'insecure_context',
          message:
            'Full-device screen capture requires the native Android (MediaProjection) or iOS (ReplayKit) Capacitor build.',
        },
      });
      return;
    }

    // On web the browser prompt must open within the click, so launchCapture counts down after it.
    if (settings.countdownSeconds <= 0 || !capabilities.nativeBridgeDetected) {
      void launchCapture();
      return;
    }
    void runCountdown(settings.countdownSeconds).then(launchCapture, () => {});
  }, [
    capabilities.isSecureContext,
    capabilities.nativeBridgeDetected,
    capabilities.supportsScreenCapture,
    dismissCompletedNotice,
    dispatch,
    launchCapture,
    runCountdown,
    settings.countdownSeconds,
  ]);

  const cancelCountdown = useCallback(() => {
    clearCountdownTimer();
    setCountdownRemaining(0);
    dispatch({ type: 'CANCEL_COUNTDOWN' });
    abortCountdownRef.current?.();
    appendEvent('state', 'Countdown cancelled');
  }, [appendEvent, clearCountdownTimer, dispatch]);

  const pauseRecording = useCallback(() => {
    if (snapshotRef.current.state !== 'recording') return;
    const bridge = detectNativeRecorderBridge();
    if (bridge.detected && bridge.plugin) {
      void bridge.plugin.pauseRecording().catch((err) => {
        const mapped = mapRecorderError(err);
        appendEvent('error', mapped.message, mapped.code);
      });
      return;
    }
    if (engineRef.current?.pause()) {
      dispatch({ type: 'PAUSE', nowMs: Date.now() });
      appendEvent('state', 'Recording paused');
    }
  }, [appendEvent, dispatch]);

  const resumeRecording = useCallback(() => {
    if (snapshotRef.current.state !== 'paused') return;
    const bridge = detectNativeRecorderBridge();
    if (bridge.detected && bridge.plugin) {
      void bridge.plugin.resumeRecording().catch((err) => {
        const mapped = mapRecorderError(err);
        appendEvent('error', mapped.message, mapped.code);
      });
      return;
    }
    if (engineRef.current?.resume()) {
      dispatch({ type: 'RESUME', nowMs: Date.now() });
      appendEvent('state', 'Recording resumed');
    }
  }, [appendEvent, dispatch]);

  const updateSettings = useCallback((patch: Partial<ScreenRecorderSettings>) => {
    setSettings((prev) => sanitizeRecorderSettings({ ...prev, ...patch }));
  }, []);

  const loadRecordingObjectUrl = useCallback(
    async (recording: RecordingMetadata): Promise<string | null> => {
      if (recording.nativeUri) {
        return resolveNativePlaybackUri(recording.nativeUri);
      }
      const blob = await getLocalRecordingBlob(recording.id);
      if (!blob) return null;
      return URL.createObjectURL(blob);
    },
    [],
  );

  const downloadRecording = useCallback(async (meta: RecordingMetadata) => {
    if (meta.nativeUri) return false;
    const blob = await getLocalRecordingBlob(meta.id);
    if (!blob) return false;
    const ext = getFileExtensionForMime(meta.mimeType);
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `alking-screen-${meta.createdAt}.${ext}`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  }, []);

  const shareRecording = useCallback(
    async (meta: RecordingMetadata): Promise<'shared' | 'downloaded' | 'failed'> => {
      const bridge = detectNativeRecorderBridge();
      if (bridge.detected && bridge.plugin) {
        try {
          const res = await bridge.plugin.shareRecording({ id: meta.id });
          return res.shared ? 'shared' : 'failed';
        } catch (err) {
          appendError(err, 'error');
          return 'failed';
        }
      }

      const blob = await getLocalRecordingBlob(meta.id);
      if (!blob) return 'failed';
      const ext = getFileExtensionForMime(meta.mimeType);
      const file = new File([blob], `alking-screen-${meta.createdAt}.${ext}`, {
        type: meta.mimeType,
      });

      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      ) {
        try {
          await navigator.share({ title: meta.title, files: [file] });
          return 'shared';
        } catch {
          return 'failed';
        }
      }

      const downloaded = await downloadRecording(meta);
      return downloaded ? 'downloaded' : 'failed';
    },
    [appendEvent, downloadRecording],
  );

  const shareRecordings = useCallback(
    async (items: RecordingMetadata[]): Promise<'shared' | 'downloaded' | 'failed'> => {
      if (items.length === 1) return shareRecording(items[0]);
      const plugin = detectNativeRecorderBridge().plugin;
      try {
        if (plugin) {
          const res = await plugin.shareRecordings?.({ ids: items.map((item) => item.id) });
          return res?.shared ? 'shared' : 'failed';
        }
        const files: File[] = [];
        for (const item of items) {
          const blob = await getLocalRecordingBlob(item.id);
          const extension = getFileExtensionForMime(item.mimeType);
          if (blob) {
            files.push(
              new File([blob], `alking-screen-${item.createdAt}.${extension}`, { type: item.mimeType }),
            );
          }
        }
        if (navigator.canShare?.({ files })) {
          await navigator.share({ files });
          return 'shared';
        }
        for (const item of items) await downloadRecording(item);
        return 'downloaded';
      } catch (err) {
        appendError(err);
        return 'failed';
      }
    },
    [appendError, downloadRecording, shareRecording],
  );

  /** Runs one library change, refreshes the list, and reports failure to the session log. */
  const mutateLibrary = useCallback(
    async (action: () => Promise<unknown>): Promise<boolean> => {
      try {
        await action();
        await refreshRecordings();
        await refreshStorageAndCapabilities();
        return true;
      } catch (err) {
        appendError(err, 'error');
        return false;
      }
    },
    [appendEvent, refreshRecordings, refreshStorageAndCapabilities],
  );

  const renameRecording = useCallback(
    (id: string, rawTitle: string) =>
      mutateLibrary(async () => {
        const title = rawTitle.trim().slice(0, MAX_TITLE_CHARS);
        if (!title) throw new Error('A title is required.');
        const bridge = detectNativeRecorderBridge();
        if (!bridge.detected) return updateLocalRecording(id, { title });
        if (!bridge.plugin?.renameRecording) throw new Error('Renaming is unavailable.');
        return bridge.plugin.renameRecording({ id, title });
      }),
    [mutateLibrary],
  );

  const restoreRecording = useCallback(
    (id: string) =>
      mutateLibrary(async () => {
        const bridge = detectNativeRecorderBridge();
        if (!bridge.detected) return updateLocalRecording(id, { deletedAt: undefined });
        const res = await bridge.plugin?.restoreRecording?.({ id });
        if (!res?.restored) throw new Error('Unable to restore the recording.');
      }),
    [mutateLibrary],
  );

  const purgeRecording = useCallback(
    (id: string) =>
      mutateLibrary(async () => {
        const bridge = detectNativeRecorderBridge();
        if (!bridge.detected) return deleteLocalRecording(id);
        const res = await bridge.plugin?.purgeRecording?.({ id });
        if (!res?.purged) throw new Error('Unable to delete the recording file.');
      }),
    [mutateLibrary],
  );

  /** Turns an on-screen overlay on only after Android grants what it needs. */
  const setOverlay = useCallback(
    async (key: 'floatingControls' | 'cameraBubble', enabled: boolean): Promise<boolean> => {
      if (enabled) {
        const plugin = detectNativeRecorderBridge().plugin;
        const overlay = await plugin?.requestOverlayPermission?.().catch(() => null);
        if (!overlay?.granted) return false;
        if (key === 'cameraBubble') {
          const camera = await plugin?.requestCameraPermission?.().catch(() => null);
          if (!camera?.granted) return false;
        }
      }
      updateSettings({ [key]: enabled });
      return true;
    },
    [updateSettings],
  );

  /** Null on success, otherwise the reason. */
  const editRecordings = useCallback(
    async (request: EditRequest): Promise<RecorderErrorCode | null> => {
      try {
        const plugin = detectNativeRecorderBridge().plugin;
        if (!plugin?.editRecording) throw new Error('Editing is unavailable.');
        await plugin.editRecording(request);
        await refreshRecordings();
        await refreshStorageAndCapabilities();
        return null;
      } catch (err) {
        return appendError(err);
      }
    },
    [appendError, refreshRecordings, refreshStorageAndCapabilities],
  );

  const cancelEdit = useCallback(() => {
    void detectNativeRecorderBridge().plugin?.cancelEdit?.();
  }, []);

  const voiceoverApi = useMemo<VoiceoverApi>(() => {
    const plugin = () => detectNativeRecorderBridge().plugin;
    return {
      start: async () => {
        const permission = await plugin()?.requestMicrophonePermission();
        if (!permission?.granted) throw { code: 'mic_permission_denied' };
        await plugin()!.startVoiceover!();
      },
      stop: async () => (await plugin()?.stopVoiceover?.({}))?.recorded ?? false,
      discard: () => void plugin()?.stopVoiceover?.({ discard: true }),
    };
  }, []);

  const deleteRecordings = useCallback(
    async (ids: string[]): Promise<boolean> => {
      const plugin = detectNativeRecorderBridge().plugin;
      let complete = true;
      for (const id of ids) {
        try {
          if (!plugin) await updateLocalRecording(id, { deletedAt: Date.now() });
          else if (!(await plugin.deleteRecording({ id })).deleted) throw { code: 'delete_failed' };
        } catch (err) {
          complete = false;
          appendError(err);
        }
      }
      await refreshRecordings();
      await refreshStorageAndCapabilities();
      return complete;
    },
    [appendError, refreshRecordings, refreshStorageAndCapabilities],
  );

  const captionActions = useMemo(() => {
    const plugin = () => {
      const { plugin: native } = detectNativeRecorderBridge();
      if (!native?.transcribeRecording) throw new Error('Captions are unavailable.');
      return native;
    };
    return {
      load: async (id: string) => plugin().getCaptions!({ id }),
      transcribe: async (id: string, language: CaptionLanguage) => {
        setCaptionProgress(null);
        return (await plugin().transcribeRecording!({ id, language })).captions;
      },
      cancel: () => void plugin().cancelCaptions?.(),
      save: async (id: string, captions: Caption[]) => plugin().saveCaptions!({ id, captions }),
      share: async (id: string, captions: Caption[]) =>
        plugin().shareCaptions!({ id, srt: toSrt(captions) }),
    };
  }, []);
  const captionApi = useMemo<CaptionApi>(
    () => ({ ...captionActions, progress: captionProgress }),
    [captionActions, captionProgress],
  );

  const exportGif = useCallback(
    (id: string, startMs: number, endMs: number) =>
      mutateLibrary(async () => {
        const res = await detectNativeRecorderBridge().plugin?.exportGif?.({
          id,
          startMs: Math.round(startMs),
          endMs: Math.round(endMs),
        });
        if (!res?.saved) throw new Error('Unable to save the GIF.');
      }),
    [mutateLibrary],
  );

  const authenticate = useCallback(
    async (title: string): Promise<{ available: boolean; success: boolean }> => {
      const res = await detectNativeRecorderBridge()
        .plugin?.authenticate?.({ title })
        .catch(() => null);
      return res ?? { available: false, success: false };
    },
    [],
  );

  const saveRecordingToGallery = useCallback(
    (id: string) =>
      mutateLibrary(async () => {
        const res = await detectNativeRecorderBridge().plugin?.saveToGallery?.({ id });
        if (!res?.saved) throw new Error('Unable to save to the gallery.');
      }),
    [mutateLibrary],
  );

  const trimRecording = useCallback(
    (id: string, startMs: number, endMs: number) =>
      mutateLibrary(async () => {
        const plugin = detectNativeRecorderBridge().plugin;
        if (!plugin?.trimRecording) throw new Error('Trimming is unavailable.');
        await plugin.trimRecording({
          id,
          startMs: Math.round(startMs),
          endMs: Math.round(endMs),
        });
      }),
    [mutateLibrary],
  );

  const deleteRecording = useCallback(
    async (id: string): Promise<boolean> => {
      if (!id || typeof id !== 'string') {
        appendEvent('error', 'Invalid recording identifier.', 'invalid_recording_id');
        return false;
      }

      const bridge = detectNativeRecorderBridge();
      if (bridge.detected && bridge.plugin) {
        try {
          const res = await bridge.plugin.deleteRecording({ id });
          if (!res?.deleted) {
            appendEvent('error', 'Unable to delete recording file on device.', 'delete_failed');
            return false;
          }
          await refreshRecordings();
          await refreshStorageAndCapabilities();
          appendEvent('storage', 'Moved recording to the trash');
          return true;
        } catch (err) {
          const mapped = mapRecorderError(err);
          appendEvent('error', mapped.message, mapped.code);
          return false;
        }
      }

      try {
        await updateLocalRecording(id, { deletedAt: Date.now() });
        await refreshRecordings();
        await refreshStorageAndCapabilities();
        appendEvent('storage', 'Moved recording to the trash');
        return true;
      } catch (err) {
        const mapped = mapRecorderError(err);
        appendEvent('error', mapped.message, mapped.code);
        return false;
      }
    },
    [appendEvent, refreshRecordings, refreshStorageAndCapabilities],
  );

  return {
    previewVideoRef,
    state: snapshot.state,
    error: snapshot.error,
    recordedBytes: snapshot.recordedBytes,
    elapsedMs,
    countdownRemaining,
    settings,
    capabilities,
    recordings,
    trash,
    isLoadingRecordings,
    recordingsError,
    recoveredCount,
    editProgress,
    recentlyCompletedRecording,
    activeAudioStatus,
    events,
    startRecordingFlow,
    cancelCountdown,
    pauseRecording,
    resumeRecording,
    stopRecording,
    updateSettings,
    loadRecordingObjectUrl,
    downloadRecording,
    shareRecording,
    shareRecordings,
    deleteRecording,
    deleteRecordings,
    renameRecording,
    restoreRecording,
    purgeRecording,
    setOverlay,
    editRecordings,
    cancelEdit,
    voiceoverApi,
    captionApi,
    exportGif,
    authenticate,
    saveRecordingToGallery,
    trimRecording,
    refreshRecordings,
    dismissCompletedNotice,
    refreshStorageAndCapabilities,
  };
}
