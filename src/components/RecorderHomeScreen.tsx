import type { RefObject } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  HardDrive,
  Mic,
  MicOff,
  Monitor,
  Pause,
  Play,
  ShieldAlert,
  Smartphone,
  Square,
  Timer,
  Video,
  X,
} from 'lucide-react';
import {
  activePreset,
  estimateRemainingMs,
  formatBytes,
  formatDuration,
  RECORDING_PRESETS,
  type PresetId,
} from '../recorder/config';
import type {
  RecorderError,
  RecordingMetadata,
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
  recentlyCompletedRecording: RecordingMetadata | null;
  t: TranslationDictionary;
  onStartRecording: () => void;
  onStopRecording: () => void;
  onPauseRecording: () => void;
  onResumeRecording: () => void;
  onCancelCountdown: () => void;
  onToggleMicrophone: () => void;
  onSelectPreset: (preset: PresetId) => void;
  onOpenSettings: () => void;
  onOpenRecordings: () => void;
  onDismissCompleted: () => void;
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
  recentlyCompletedRecording,
  t,
  onStartRecording,
  onStopRecording,
  onPauseRecording,
  onResumeRecording,
  onCancelCountdown,
  onToggleMicrophone,
  onSelectPreset,
  onOpenSettings,
  onOpenRecordings,
  onDismissCompleted,
}: RecorderHomeScreenProps) {
  const isActive = state === 'recording' || state === 'paused';
  const isCountdown = state === 'countdown';
  const isBusy =
    state === 'requesting_consent' ||
    state === 'stopping' ||
    state === 'saving';
  const canStart =
    capabilities.supportsScreenCapture && !isBusy && !isActive && !isCountdown;
  const isIosNative =
    capabilities.nativeBridgeDetected && capabilities.platform === 'ios';
  const isAndroidNative =
    capabilities.nativeBridgeDetected && capabilities.platform === 'android';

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

  const statusTone = (() => {
    if (state === 'recording') return 'text-[#E5484D] border-[#E5484D]/35 bg-[#E5484D]/10';
    if (state === 'paused') return 'text-[#E5A93C] border-[#E5A93C]/35 bg-[#E5A93C]/10';
    if (state === 'stopping' || state === 'saving' || state === 'requesting_consent') {
      return 'text-[#E5A93C] border-white/14 bg-[#151821]';
    }
    if (state === 'error') return 'text-[#E5484D] border-[#E5484D]/35 bg-[#E5484D]/10';
    if (recentlyCompletedRecording) {
      return 'text-[#34D399] border-[#34D399]/35 bg-[#34D399]/10';
    }
    return 'text-[#98A0AD] border-white/12 bg-[#151821]';
  })();

  const statusText = (() => {
    if (state === 'idle' && recentlyCompletedRecording) return t.home.completedTitle;
    if (state === 'idle') return t.home.readyBadge;
    return t.states[state];
  })();

  return (
    <main
      data-testid="recorder-home"
      data-recorder-state={state}
      className="mx-auto flex min-h-full w-full max-w-2xl flex-col items-center justify-center px-4 pt-20 pb-24 select-none sm:px-6"
    >
      {/* Active live preview (desktop browser capture) */}
      <video
        ref={previewVideoRef}
        autoPlay
        playsInline
        muted
        aria-label={t.home.previewLabel}
        className={`mb-5 w-full max-w-2xl rounded-2xl border border-white/12 bg-[#0E1016] object-contain transition-opacity duration-200 ${
          isActive && !capabilities.nativeBridgeDetected
            ? 'max-h-[38dvh] opacity-100'
            : 'hidden opacity-0'
        }`}
      />

      {/* Countdown view */}
      {isCountdown && (
        <section
          role="status"
          aria-live="assertive"
          className="animate-subtle-in flex w-full max-w-md flex-col items-center rounded-2xl border border-white/10 bg-[#0E1016] px-6 py-10 text-center"
        >
          <p className="text-xs font-medium text-[#98A0AD]">{t.states.countdown}</p>
          <div
            dir="ltr"
            className="mt-3 font-mono text-7xl font-semibold tabular-nums text-[#E5A93C] sm:text-8xl"
          >
            {countdownRemaining}
          </div>
          <p className="mt-3 max-w-xs text-balance text-xs leading-relaxed text-[#98A0AD]">
            {t.home.countdownLabel}
          </p>
          <button
            type="button"
            onClick={onCancelCountdown}
            className="mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/14 bg-[#151821] px-6 text-sm font-medium text-[#F4F5F7] transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5A93C]"
          >
            <X className="h-4 w-4" strokeWidth={1.85} />
            <span>{t.actions.cancel}</span>
          </button>
        </section>
      )}

      {/* Primary Studio Capture Module */}
      {!isCountdown && (
        <section className="animate-subtle-in flex w-full max-w-md flex-col items-center rounded-2xl border border-white/10 bg-[#0E1016] p-5 text-center sm:p-6">
          {/* Status indicator row */}
          <div className="flex w-full items-center justify-between gap-3">
            <span
              className={`inline-flex min-h-[28px] items-center gap-2 rounded-lg border px-2.5 py-1 text-xs font-medium ${statusTone}`}
            >
              {state === 'recording' && (
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full bg-[#E5484D] motion-safe:animate-pulse"
                />
              )}
              {state === 'paused' && (
                <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[#E5A93C]" />
              )}
              {state === 'idle' && recentlyCompletedRecording && (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
              )}
              <span>{statusText}</span>
            </span>

            {!isActive && (
              <span
                dir="ltr"
                className="font-mono text-xs font-medium tabular-nums text-[#98A0AD]"
              >
                {resolutionLabel} · {settings.fps} fps
              </span>
            )}
          </div>

          {/* Idle / Error / Busy Headline */}
          {!isActive && (
            <div className="mt-5 flex flex-col items-center">
              <div className="mb-3.5 flex h-12 w-12 items-center justify-center rounded-xl border border-white/10 bg-[#151821]">
                {state === 'error' ? (
                  <ShieldAlert className="h-5 w-5 text-[#E5484D]" strokeWidth={1.75} />
                ) : capabilities.isMobileBrowser ? (
                  <Smartphone className="h-5 w-5 text-[#E5A93C]" strokeWidth={1.75} />
                ) : (
                  <Monitor className="h-5 w-5 text-[#F4F5F7]" strokeWidth={1.65} />
                )}
              </div>

              <h1 className="text-balance text-xl font-semibold tracking-tight text-[#F4F5F7] sm:text-2xl">
                {state === 'idle' ? t.home.title : t.states[state]}
              </h1>

              <p className="mt-1.5 max-w-sm text-balance text-xs leading-relaxed text-[#98A0AD] sm:text-sm">
                {state === 'error' && error ? t.errors[error.code] : t.home.subtitle}
              </p>
            </div>
          )}

          {/* Active recording telemetry */}
          {isActive && (
            <div className="mt-5 flex flex-col items-center">
              <div
                dir="ltr"
                className="font-mono text-4xl font-semibold tabular-nums tracking-tight text-[#F4F5F7] sm:text-5xl"
              >
                {formatDuration(elapsedMs)}
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-[#98A0AD]">
                <span dir="ltr" className="font-mono tabular-nums text-[#F4F5F7]">
                  {formatBytes(recordedBytes)}
                </span>
                <span aria-hidden="true" className="text-white/20">
                  ·
                </span>
                <span>{audioLabel}</span>
                <span aria-hidden="true" className="text-white/20">
                  ·
                </span>
                <span dir="ltr" className="font-mono tabular-nums">
                  {resolutionLabel} · {settings.fps} fps
                </span>
              </div>
            </div>
          )}

          {/* Tactile Record / Pause / Stop Controls */}
          <div className="mt-6 flex items-center justify-center gap-5">
            {isActive ? (
              <>
                {capabilities.supportsPauseResume ? (
                  <button
                    type="button"
                    onClick={
                      state === 'paused' ? onResumeRecording : onPauseRecording
                    }
                    aria-label={
                      state === 'paused' ? t.actions.resume : t.actions.pause
                    }
                    className="flex h-14 w-14 items-center justify-center rounded-full border border-white/15 bg-[#151821] text-[#F4F5F7] transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5A93C]"
                  >
                    {state === 'paused' ? (
                      <Play className="h-5 w-5" strokeWidth={2} />
                    ) : (
                      <Pause className="h-5 w-5" strokeWidth={2} />
                    )}
                  </button>
                ) : (
                  <span className="sr-only">{t.home.pauseUnavailable}</span>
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
                className={`group relative flex h-[92px] w-[92px] items-center justify-center rounded-full ring-2 transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#E5A93C] ${
                  canStart
                    ? 'ring-[#F4F5F7] active:scale-[0.94]'
                    : 'cursor-not-allowed ring-white/20'
                }`}
              >
                <span
                  className={`h-[72px] w-[72px] rounded-full bg-[#E5484D] transition-transform duration-150 group-active:scale-90 ${
                    canStart ? 'opacity-100' : 'opacity-35'
                  }`}
                />
              </button>
            )}
          </div>

          <p className="mt-3 text-xs font-medium text-[#98A0AD]">
            {isActive && isIosNative
              ? t.home.iosBroadcastNote
              : isActive
                ? t.actions.stop
                : state === 'error'
                  ? t.actions.retry
                  : t.actions.start}
          </p>

          {/* Completed status banner */}
          {!isActive && recentlyCompletedRecording && (
            <div className="mt-5 flex w-full items-center justify-between gap-3 rounded-xl border border-[#34D399]/30 bg-[#34D399]/8 px-3.5 py-2.5 text-start">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#34D399]">
                  {t.home.completedTitle}
                </p>
                <p className="truncate text-xs text-[#F4F5F7]/85">
                  {t.home.completedSaved}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    onDismissCompleted();
                    onOpenRecordings();
                  }}
                  className="inline-flex min-h-[38px] items-center rounded-lg bg-[#34D399]/16 px-3 text-xs font-semibold text-[#34D399] hover:bg-[#34D399]/24"
                >
                  {t.actions.viewRecordings}
                </button>
                <button
                  type="button"
                  onClick={onDismissCompleted}
                  aria-label={t.actions.close}
                  className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg text-[#98A0AD] hover:text-[#F4F5F7]"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={2} />
                </button>
              </div>
            </div>
          )}

          {!isActive && capabilities.supportsScreenCapture && (
            <div className="mt-5 w-full text-start">
              <p className="mb-2 text-[11px] text-[#98A0AD]">{t.presets.label}</p>
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(RECORDING_PRESETS) as PresetId[]).map((id) => {
                  const active = activePreset(settings) === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      disabled={isBusy}
                      aria-pressed={active}
                      onClick={() => onSelectPreset(id)}
                      className={`min-h-[44px] rounded-xl border px-2 text-xs font-medium transition-colors disabled:opacity-50 ${
                        active
                          ? 'border-[#E5A93C] bg-[#E5A93C]/12 text-[#F4F5F7]'
                          : 'border-white/10 bg-[#151821] text-[#98A0AD] hover:text-[#F4F5F7]'
                      }`}
                    >
                      {t.presets[id]}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Quick setup summary & interactive mic switch */}
          {!isActive && (
            <div className="mt-5 w-full overflow-hidden rounded-xl border border-white/10 bg-[#151821] text-start">
              <div className="grid grid-cols-2 gap-px bg-white/8">
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="flex min-h-[56px] min-w-0 items-center justify-between gap-2 bg-[#151821] px-3 py-2.5 text-start transition-colors hover:bg-[#1B1F2B]"
                >
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-[11px] text-[#98A0AD]">
                      <Video className="h-3 w-3 shrink-0" strokeWidth={1.8} />
                      <span className="truncate">{t.home.quickResLabel}</span>
                    </p>
                    <p
                      dir="ltr"
                      className="mt-0.5 truncate font-mono text-xs font-medium tabular-nums text-[#F4F5F7]"
                    >
                      {resolutionLabel} · {settings.fps}fps
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={onToggleMicrophone}
                  disabled={!capabilities.supportsMicrophone}
                  className="flex min-h-[56px] min-w-0 items-center justify-between gap-2 bg-[#151821] px-3 py-2.5 text-start transition-colors hover:bg-[#1B1F2B] disabled:opacity-50"
                >
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-[11px] text-[#98A0AD]">
                      {settings.includeMicrophone ? (
                        <Mic className="h-3 w-3 shrink-0 text-[#E5A93C]" strokeWidth={1.8} />
                      ) : (
                        <MicOff className="h-3 w-3 shrink-0" strokeWidth={1.8} />
                      )}
                      <span className="truncate">{t.home.micToggleLabel}</span>
                    </p>
                    <p className="mt-0.5 truncate text-xs font-medium text-[#F4F5F7]">
                      {settings.includeMicrophone ? t.home.micOn : t.home.micOff}
                    </p>
                  </div>
                  <span
                    aria-hidden="true"
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      settings.includeMicrophone ? 'bg-[#E5A93C]' : 'bg-white/20'
                    }`}
                  />
                </button>

                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="flex min-h-[56px] min-w-0 items-center justify-between gap-2 bg-[#151821] px-3 py-2.5 text-start transition-colors hover:bg-[#1B1F2B]"
                >
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-[11px] text-[#98A0AD]">
                      <Timer className="h-3 w-3 shrink-0" strokeWidth={1.8} />
                      <span className="truncate">{t.home.quickCountdownLabel}</span>
                    </p>
                    <p className="mt-0.5 truncate text-xs font-medium text-[#F4F5F7]">
                      {settings.countdownSeconds === 0
                        ? t.settings.countdownOff
                        : `${settings.countdownSeconds}${t.settings.secondsSuffix}`}
                    </p>
                  </div>
                </button>

                <div className="flex min-h-[56px] min-w-0 items-center justify-between gap-2 bg-[#151821] px-3 py-2.5 text-start">
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 text-[11px] text-[#98A0AD]">
                      <HardDrive className="h-3 w-3 shrink-0" strokeWidth={1.8} />
                      <span className="truncate">{t.home.quickStorageLabel}</span>
                    </p>
                    <p
                      dir="ltr"
                      className={`mt-0.5 truncate font-mono text-xs font-medium tabular-nums ${
                        capabilities.lowStorageWarning
                          ? 'text-[#E5A93C]'
                          : 'text-[#F4F5F7]'
                      }`}
                    >
                      {capabilities.estimatedFreeBytes !== null
                        ? `${formatBytes(capabilities.estimatedFreeBytes)} ${t.home.freeStorageLabel}`
                        : t.home.storageUnknown}
                    </p>
                    {capabilities.estimatedFreeBytes !== null && (
                      <p className="mt-0.5 truncate text-[11px] text-[#98A0AD]">
                        <span dir="ltr">
                          ≈{' '}
                          {formatDuration(
                            estimateRemainingMs(
                              capabilities.estimatedFreeBytes,
                              settings,
                              isAndroidNative && settings.saveToGallery ? 2 : 1,
                            ),
                          )}
                        </span>{' '}
                        {t.home.remainingTimeLabel}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={onOpenSettings}
                className="flex min-h-[44px] w-full items-center justify-center border-t border-white/8 bg-[#151821] px-4 text-xs font-medium text-[#E5A93C] transition-colors hover:bg-[#1B1F2B]"
              >
                {t.actions.openSettings}
              </button>
            </div>
          )}

          {/* Honest capability / storage notices */}
          {isAndroidNative && !capabilities.supportsInternalAudio && (
            <p className="mt-4 w-full text-start text-xs leading-relaxed text-[#98A0AD]">
              {t.home.androidInternalNote}
            </p>
          )}

          {capabilities.isMobileBrowser && (
            <div className="mt-4 w-full rounded-xl border border-[#E5A93C]/30 bg-[#151821] px-4 py-3 text-start">
              <p className="text-xs font-semibold text-[#E5A93C]">
                {t.home.mobileBrowserTitle}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#98A0AD]">
                {t.home.mobileBrowserBody}
              </p>
            </div>
          )}

          {!capabilities.isMobileBrowser && !capabilities.supportsScreenCapture && (
            <div className="mt-4 w-full rounded-xl border border-white/12 bg-[#151821] px-4 py-3 text-start">
              <p className="text-xs font-semibold text-[#F4F5F7]">
                {t.home.unsupportedTitle}
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#98A0AD]">
                {t.home.unsupportedBody}
              </p>
            </div>
          )}

          {capabilities.lowStorageWarning && (
            <div className="mt-4 flex w-full items-start gap-2.5 rounded-xl border border-[#E5A93C]/35 bg-[#E5A93C]/8 px-4 py-3 text-start">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-[#E5A93C]"
                strokeWidth={1.85}
              />
              <p className="text-xs leading-relaxed text-[#E5A93C]">
                {t.home.lowStorageWarning}
              </p>
            </div>
          )}
        </section>
      )}
    </main>
  );
}
