import type { RefObject } from 'react';
import {
  AlertTriangle,
  Monitor,
  Pause,
  Play,
  ShieldAlert,
  Smartphone,
  Square,
  X,
} from 'lucide-react';
import { formatBytes, formatDuration } from '../recorder/config';
import type {
  RecorderError,
  ScreenRecorderCapabilities,
  ScreenRecorderSettings,
  ScreenRecorderState,
} from '../recorder/types';
import type { TranslationDictionary } from '../i18n/translations';

interface RecorderHomeScreenProps {
  previewVideoRef: RefObject<HTMLVideoElement | null>;
  state: ScreenRecorderState;
  error: RecorderError | null;
  elapsedMs: number;
  recordedBytes: number;
  countdownRemaining: number;
  settings: ScreenRecorderSettings;
  capabilities: ScreenRecorderCapabilities;
  activeAudioStatus: { hasMic: boolean; hasInternal: boolean };
  t: TranslationDictionary;
  onStartRecording: () => void;
  onStopRecording: () => void;
  onPauseRecording: () => void;
  onResumeRecording: () => void;
  onCancelCountdown: () => void;
  onOpenSettings: () => void;
}

export function RecorderHomeScreen({
  previewVideoRef,
  state,
  error,
  elapsedMs,
  recordedBytes,
  countdownRemaining,
  settings,
  capabilities,
  activeAudioStatus,
  t,
  onStartRecording,
  onStopRecording,
  onPauseRecording,
  onResumeRecording,
  onCancelCountdown,
  onOpenSettings,
}: RecorderHomeScreenProps) {
  const isActive = state === 'recording' || state === 'paused';
  const isCountdown = state === 'countdown';
  const isBusy =
    state === 'requesting_consent' ||
    state === 'stopping' ||
    state === 'saving';
  const canStart = capabilities.supportsScreenCapture && !isBusy && !isActive && !isCountdown;
  const isIosNative =
    capabilities.nativeBridgeDetected && capabilities.platform === 'ios';

  const audioLabel = (() => {
    const hasMic = isActive ? activeAudioStatus.hasMic : settings.includeMicrophone;
    const hasInternal = isActive
      ? activeAudioStatus.hasInternal
      : capabilities.supportsInternalAudio && settings.includeInternalAudio;
    if (hasMic && hasInternal) return t.home.audioBoth;
    if (hasInternal) return t.home.audioInternal;
    if (hasMic) return t.home.audioMic;
    return t.home.audioNone;
  })();

  const resolutionLabel =
    settings.resolution === 'auto' ? t.settings.auto : settings.resolution;

  return (
    <main
      data-testid="recorder-home"
      data-recorder-state={state}
      className="relative flex min-h-[100dvh] w-full flex-col items-center justify-center bg-[#050506] px-6 pt-20 pb-28 select-none"
    >
      {/* Active live preview (only rendered visually when real capture stream is running) */}
      <video
        ref={previewVideoRef}
        autoPlay
        playsInline
        muted
        aria-label={t.home.previewLabel}
        className={`mb-6 w-full max-w-2xl rounded-2xl bg-[#0E0E11] object-contain ring-1 ring-white/10 transition-opacity duration-200 ${
          isActive && !capabilities.nativeBridgeDetected
            ? 'max-h-[42dvh] opacity-100'
            : 'hidden opacity-0'
        }`}
      />

      {/* Countdown view */}
      {isCountdown && (
        <div
          role="status"
          aria-live="assertive"
          className="animate-subtle-in flex flex-col items-center text-center"
        >
          <p className="text-xs font-medium text-[#9A9A96]">
            {t.states.countdown}
          </p>
          <div
            dir="ltr"
            className="mt-2 font-mono text-8xl font-semibold tabular-nums text-[#E5A93C]"
          >
            {countdownRemaining}
          </div>
          <p className="mt-3 max-w-xs text-balance text-xs text-[#9A9A96]">
            {t.home.countdownLabel}
          </p>
          <button
            type="button"
            onClick={onCancelCountdown}
            className="mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-white/10 px-6 text-sm font-medium text-[#F5F5F2] transition-colors hover:bg-white/16 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5A93C]"
          >
            <X className="h-4 w-4" strokeWidth={1.8} />
            <span>{t.actions.cancel}</span>
          </button>
        </div>
      )}

      {/* Main Recorder Surface */}
      {!isCountdown && (
        <div className="animate-subtle-in flex w-full max-w-md flex-col items-center text-center">
          {/* Icon & status header when idle/error/busy */}
          {!isActive && (
            <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-[#0E0E11] ring-1 ring-white/12">
              {state === 'error' ? (
                <ShieldAlert className="h-6 w-6 text-[#E5484D]" strokeWidth={1.6} />
              ) : capabilities.isMobileBrowser ? (
                <Smartphone className="h-6 w-6 text-[#E5A93C]" strokeWidth={1.6} />
              ) : (
                <Monitor className="h-6 w-6 text-[#F5F5F2]" strokeWidth={1.5} />
              )}
            </div>
          )}

          {/* Status line */}
          <div className="flex items-center gap-2.5">
            {isActive && (
              <span
                aria-hidden="true"
                className={`h-2.5 w-2.5 rounded-full ${
                  state === 'recording' ? 'bg-[#E5484D] animate-pulse' : 'bg-[#E5A93C]'
                }`}
              />
            )}
            <h1 className="text-balance text-2xl font-semibold tracking-tight text-[#F5F5F2]">
              {state === 'idle' ? t.home.title : t.states[state]}
            </h1>
          </div>

          <p className="mt-2 max-w-sm text-balance text-sm leading-relaxed text-[#9A9A96]">
            {state === 'error' && error?.message
              ? error.message
              : t.home.subtitle}
          </p>

          {/* Live elapsed duration & real encoded bytes during active session */}
          {isActive && (
            <div className="mt-6 flex items-baseline gap-4">
              <span
                dir="ltr"
                className="font-mono text-4xl font-semibold tabular-nums text-[#F5F5F2]"
              >
                {formatDuration(elapsedMs)}
              </span>
              <span aria-hidden="true" className="text-white/25">
                ·
              </span>
              <span
                dir="ltr"
                className="font-mono text-sm tabular-nums text-[#9A9A96]"
              >
                {formatBytes(recordedBytes)}
              </span>
            </div>
          )}

          {/* Unboxed active config readout */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-xs text-[#9A9A96]">
            <span dir="ltr" className="font-mono tabular-nums text-[#F5F5F2]">
              {resolutionLabel}
            </span>
            <span aria-hidden="true" className="text-white/25">
              ·
            </span>
            <span dir="ltr" className="font-mono tabular-nums text-[#F5F5F2]">
              {settings.fps} fps
            </span>
            <span aria-hidden="true" className="text-white/25">
              ·
            </span>
            <span>{audioLabel}</span>
            {capabilities.estimatedFreeBytes !== null && (
              <>
                <span aria-hidden="true" className="text-white/25">
                  ·
                </span>
                <span className="inline-flex items-center gap-1">
                  <span dir="ltr" className="font-mono tabular-nums">
                    {formatBytes(capabilities.estimatedFreeBytes)}
                  </span>
                  <span>{t.home.freeStorageLabel}</span>
                </span>
              </>
            )}
          </div>

          {/* Primary tactile Start / Stop / Pause controls */}
          <div className="mt-8 flex items-center justify-center gap-5">
            {isActive ? (
              <>
                {capabilities.supportsPauseResume && (
                  <button
                    type="button"
                    onClick={
                      state === 'paused' ? onResumeRecording : onPauseRecording
                    }
                    aria-label={
                      state === 'paused' ? t.actions.resume : t.actions.pause
                    }
                    className="flex h-14 w-14 items-center justify-center rounded-full bg-[#0E0E11] text-[#F5F5F2] ring-1 ring-white/15 transition-colors hover:bg-[#17171C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5A93C]"
                  >
                    {state === 'paused' ? (
                      <Play className="h-5 w-5" strokeWidth={2} />
                    ) : (
                      <Pause className="h-5 w-5" strokeWidth={2} />
                    )}
                  </button>
                )}

                {!isIosNative && (
                  <button
                    type="button"
                    onClick={onStopRecording}
                    aria-label={t.actions.stop}
                    className="group relative flex h-[88px] w-[88px] items-center justify-center rounded-full ring-2 ring-[#E5484D] transition-transform duration-150 active:scale-[0.95] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#E5A93C]"
                  >
                    <span className="flex h-[68px] w-[68px] items-center justify-center rounded-full bg-[#E5484D]/15">
                      <Square className="h-7 w-7 fill-[#E5484D] text-[#E5484D]" />
                    </span>
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                onClick={onStartRecording}
                disabled={!canStart}
                aria-label={state === 'error' ? t.actions.retry : t.actions.start}
                className={`group relative flex h-[96px] w-[96px] items-center justify-center rounded-full ring-2 transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#E5A93C] ${
                  canStart
                    ? 'ring-[#F5F5F2] active:scale-[0.94]'
                    : 'cursor-not-allowed ring-white/20'
                }`}
              >
                <span
                  className={`h-[76px] w-[76px] rounded-full bg-[#E5484D] transition-transform duration-150 group-active:scale-90 ${
                    canStart ? 'opacity-100' : 'opacity-40'
                  }`}
                />
              </button>
            )}
          </div>

          <p className="mt-3 text-xs font-medium text-[#9A9A96]">
            {isActive && isIosNative
              ? t.home.iosBroadcastNote
              : isActive
                ? t.actions.stop
                : state === 'error'
                  ? t.actions.retry
                  : t.actions.start}
          </p>

          {/* Honest browser / native bridge limitation notices */}
          {capabilities.isMobileBrowser && (
            <div className="mt-7 w-full rounded-xl bg-[#0E0E11] px-4 py-3.5 text-start ring-1 ring-[#E5A93C]/25">
              <p className="text-xs font-semibold text-[#E5A93C]">
                {t.home.mobileBrowserTitle}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#9A9A96]">
                {t.home.mobileBrowserBody}
              </p>
            </div>
          )}

          {!capabilities.isMobileBrowser && !capabilities.supportsScreenCapture && (
            <div className="mt-7 w-full rounded-xl bg-[#0E0E11] px-4 py-3.5 text-start ring-1 ring-white/12">
              <p className="text-xs font-semibold text-[#F5F5F2]">
                {t.home.unsupportedTitle}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#9A9A96]">
                {t.home.unsupportedBody}
              </p>
            </div>
          )}

          {capabilities.lowStorageWarning && (
            <div className="mt-4 flex w-full items-start gap-2.5 rounded-xl bg-[#0E0E11] px-4 py-3 text-start ring-1 ring-[#E5A93C]/30">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-[#E5A93C]"
                strokeWidth={1.75}
              />
              <p className="text-xs leading-relaxed text-[#E5A93C]">
                {t.home.lowStorageWarning}
              </p>
            </div>
          )}

          {!isActive && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="mt-6 inline-flex min-h-[40px] items-center justify-center rounded-full bg-white/8 px-5 text-xs font-medium text-[#F5F5F2] transition-colors hover:bg-white/14 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5A93C]"
            >
              {t.actions.openSettings}
            </button>
          )}
        </div>
      )}
    </main>
  );
}
