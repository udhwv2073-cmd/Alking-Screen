import { Check, Info, Minus } from 'lucide-react';
import { computeTotalRecordingsBytes, formatBytes, MAX_VOLUME } from '../recorder/config';
import type {
  CountdownSeconds,
  MaxDurationMinutes,
  RecorderLifecycleEvent,
  RecordingFps,
  RecordingMetadata,
  RecordingResolution,
  ScreenRecorderCapabilities,
  ScreenRecorderSettings,
  VideoOrientation,
  VideoQualityPreset,
} from '../recorder/types';
import { describeEvent } from '../i18n/messages';
import type { Locale, TranslationDictionary } from '../i18n/translations';

interface SettingsScreenProps {
  t: TranslationDictionary;
  locale: Locale;
  settings: ScreenRecorderSettings;
  capabilities: ScreenRecorderCapabilities;
  recordings: RecordingMetadata[];
  events: RecorderLifecycleEvent[];
  onUpdateSettings: (patch: Partial<ScreenRecorderSettings>) => void;
  onToggleOverlay: (key: 'floatingControls' | 'cameraBubble') => void;
  onToggleLibraryLock: () => void;
  /** Null where it is unknown or does not apply. */
  batteryUnrestricted: boolean | null;
  onOpenBatterySettings: () => void;
  appVersion: string | null;
  /** Undefined where the app cannot update itself. */
  onCheckForUpdate?: () => void;
  onShowWelcome: () => void;
}

const RESOLUTIONS: readonly RecordingResolution[] = ['720p', '1080p', '1440p', 'auto'];
const FPS_OPTIONS: readonly RecordingFps[] = [24, 30, 60];
const QUALITY_OPTIONS: readonly VideoQualityPreset[] = ['standard', 'high', 'ultra'];
const COUNTDOWN_OPTIONS: readonly CountdownSeconds[] = [0, 3, 5, 10];
const ORIENTATIONS: readonly VideoOrientation[] = ['auto', 'portrait', 'landscape'];
const MAX_DURATION_OPTIONS: readonly MaxDurationMinutes[] = [0, 5, 15, 30, 60];

export function SettingsScreen({
  t,
  locale,
  settings,
  capabilities,
  recordings,
  events,
  onUpdateSettings,
  onToggleOverlay,
  onToggleLibraryLock,
  batteryUnrestricted,
  onOpenBatterySettings,
  appVersion,
  onCheckForUpdate,
  onShowWelcome,
}: SettingsScreenProps) {
  const qualityLabel = (q: VideoQualityPreset) => {
    if (q === 'standard') return t.settings.qualityStandard;
    if (q === 'ultra') return t.settings.qualityUltra;
    return t.settings.qualityHigh;
  };

  const engineDisplay =
    capabilities.engine === 'android_media_projection'
      ? 'Android MediaProjection'
      : capabilities.engine === 'ios_replaykit'
        ? 'iOS ReplayKit'
        : 'Web getDisplayMedia / MediaRecorder';

  const isAndroidNative =
    capabilities.nativeBridgeDetected && capabilities.platform === 'android';
  const orientationLabel: Record<VideoOrientation, string> = {
    auto: t.settings.orientationAuto,
    portrait: t.recordings.portrait,
    landscape: t.recordings.landscape,
  };
  // Android can only change levels with the encoder that also records device audio.
  const supportsVolume = isAndroidNative
    ? capabilities.supportsInternalAudio
    : capabilities.supportsScreenCapture;
  const libraryBytes = computeTotalRecordingsBytes(recordings);

  return (
    <main
      data-testid="settings-screen"
      className="mx-auto w-full max-w-2xl space-y-5 px-4 pt-20 pb-24 sm:px-6"
    >
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[#F4F5F7]">
          {t.settings.title}
        </h1>
        <p className="mt-1.5 text-sm text-[#98A0AD]">{t.settings.subtitle}</p>
      </div>

      {/* Video capture settings */}
      <section className="space-y-5 rounded-2xl border border-white/10 bg-[#0E1016] p-5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[#98A0AD]">
          {t.settings.videoSection}
        </h2>

        <div>
          <p className="mb-2 text-sm font-medium text-[#F4F5F7]">
            {t.settings.resolution}
          </p>
          <div className="grid grid-cols-4 gap-1 rounded-xl border border-white/10 bg-[#06070B] p-1">
            {RESOLUTIONS.map((res) => {
              const active = settings.resolution === res;
              return (
                <button
                  key={res}
                  type="button"
                  onClick={() => onUpdateSettings({ resolution: res })}
                  aria-pressed={active}
                  className={`min-h-[42px] rounded-lg px-2 text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#F4F5F7] text-[#06070B] font-semibold'
                      : 'text-[#98A0AD] hover:text-[#F4F5F7]'
                  }`}
                >
                  {res === 'auto' ? t.settings.auto : res}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <p className="mb-2 text-sm font-medium text-[#F4F5F7]">
            {t.settings.fps}
          </p>
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-white/10 bg-[#06070B] p-1">
            {FPS_OPTIONS.map((fps) => {
              const active = settings.fps === fps;
              return (
                <button
                  key={fps}
                  type="button"
                  onClick={() => onUpdateSettings({ fps })}
                  aria-pressed={active}
                  dir="ltr"
                  className={`min-h-[42px] rounded-lg font-mono text-xs font-medium tabular-nums transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#F4F5F7] text-[#06070B] font-semibold'
                      : 'text-[#98A0AD] hover:text-[#F4F5F7]'
                  }`}
                >
                  {fps} fps
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <p className="mb-2 text-sm font-medium text-[#F4F5F7]">
            {t.settings.quality}
          </p>
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-white/10 bg-[#06070B] p-1">
            {QUALITY_OPTIONS.map((q) => {
              const active = settings.quality === q;
              return (
                <button
                  key={q}
                  type="button"
                  onClick={() => onUpdateSettings({ quality: q })}
                  aria-pressed={active}
                  className={`min-h-[42px] rounded-lg px-2 text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#F4F5F7] text-[#06070B] font-semibold'
                      : 'text-[#98A0AD] hover:text-[#F4F5F7]'
                  }`}
                >
                  {qualityLabel(q)}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <p className="mb-2 text-sm font-medium text-[#F4F5F7]">
            {t.settings.countdown}
          </p>
          <div className="grid grid-cols-4 gap-1 rounded-xl border border-white/10 bg-[#06070B] p-1">
            {COUNTDOWN_OPTIONS.map((sec) => {
              const active = settings.countdownSeconds === sec;
              return (
                <button
                  key={sec}
                  type="button"
                  onClick={() => onUpdateSettings({ countdownSeconds: sec })}
                  aria-pressed={active}
                  className={`min-h-[42px] rounded-lg px-2 text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#F4F5F7] text-[#06070B] font-semibold'
                      : 'text-[#98A0AD] hover:text-[#F4F5F7]'
                  }`}
                >
                  {sec === 0
                    ? t.settings.countdownOff
                    : `${sec}${t.settings.secondsSuffix}`}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <p className="mb-2 text-sm font-medium text-[#F4F5F7]">
            {t.settings.maxDuration}
          </p>
          <div className="grid grid-cols-5 gap-1 rounded-xl border border-white/10 bg-[#06070B] p-1">
            {MAX_DURATION_OPTIONS.map((minutes) => {
              const active = settings.maxDurationMinutes === minutes;
              return (
                <button
                  key={minutes}
                  type="button"
                  onClick={() => onUpdateSettings({ maxDurationMinutes: minutes })}
                  aria-pressed={active}
                  className={`min-h-[42px] rounded-lg px-1 text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#F4F5F7] text-[#06070B] font-semibold'
                      : 'text-[#98A0AD] hover:text-[#F4F5F7]'
                  }`}
                >
                  {minutes === 0
                    ? t.settings.countdownOff
                    : `${minutes} ${t.settings.minutesSuffix}`}
                </button>
              );
            })}
          </div>
        </div>

        {isAndroidNative && (
          <div>
            <p className="mb-2 text-sm font-medium text-[#F4F5F7]">{t.settings.orientation}</p>
            <div className="grid grid-cols-3 gap-1 rounded-xl border border-white/10 bg-[#06070B] p-1">
              {ORIENTATIONS.map((orientation) => {
                const active = settings.orientation === orientation;
                return (
                  <button
                    key={orientation}
                    type="button"
                    onClick={() => onUpdateSettings({ orientation })}
                    aria-pressed={active}
                    className={`min-h-[42px] rounded-lg px-2 text-xs font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#F4F5F7] text-[#06070B] font-semibold'
                        : 'text-[#98A0AD] hover:text-[#F4F5F7]'
                    }`}
                  >
                    {orientationLabel[orientation]}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#98A0AD]">
              {t.settings.orientationHint}
            </p>
          </div>
        )}
      </section>

      {/* Audio & consent */}
      <section className="space-y-4 rounded-2xl border border-white/10 bg-[#0E1016] p-5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[#98A0AD]">
          {t.settings.audioSection}
        </h2>

        <ToggleRow
          label={t.settings.microphone}
          description={t.settings.microphoneDesc}
          checked={settings.includeMicrophone}
          disabled={!capabilities.supportsMicrophone}
          onToggle={() =>
            onUpdateSettings({ includeMicrophone: !settings.includeMicrophone })
          }
        />
        {settings.includeMicrophone && capabilities.supportsMicrophone && (
          <>
            {supportsVolume && (
              <VolumeRow
                label={t.settings.microphoneVolume}
                value={settings.microphoneVolume}
                onChange={(microphoneVolume) => onUpdateSettings({ microphoneVolume })}
              />
            )}
            <ToggleRow
              label={t.settings.noiseReduction}
              description={
                capabilities.supportsNoiseReduction
                  ? t.settings.noiseReductionDesc
                  : t.settings.noiseReductionUnavailable
              }
              checked={capabilities.supportsNoiseReduction && settings.noiseReduction}
              disabled={!capabilities.supportsNoiseReduction}
              onToggle={() => onUpdateSettings({ noiseReduction: !settings.noiseReduction })}
            />
          </>
        )}

        <div className="border-t border-white/8 pt-4">
          <ToggleRow
            label={t.settings.internalAudio}
            description={
              capabilities.supportsInternalAudio
                ? t.settings.internalAudioDesc
                : `${t.settings.unavailable} — ${
                    isAndroidNative
                      ? t.settings.androidInternalHint
                      : t.settings.internalAudioDesc
                  }`
            }
            checked={capabilities.supportsInternalAudio && settings.includeInternalAudio}
            disabled={!capabilities.supportsInternalAudio}
            onToggle={() =>
              onUpdateSettings({
                includeInternalAudio: !settings.includeInternalAudio,
              })
            }
          />
          {capabilities.supportsInternalAudio && settings.includeInternalAudio && (
            <VolumeRow
              label={t.settings.deviceVolume}
              value={settings.deviceVolume}
              onChange={(deviceVolume) => onUpdateSettings({ deviceVolume })}
            />
          )}
        </div>
      </section>

      {isAndroidNative && (
        <section className="space-y-4 rounded-2xl border border-white/10 bg-[#0E1016] p-5">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#98A0AD]">
            {t.settings.controlsSection}
          </h2>
          <ToggleRow
            label={t.settings.floatingControls}
            description={t.settings.floatingControlsDesc}
            checked={settings.floatingControls}
            disabled={false}
            onToggle={() => onToggleOverlay('floatingControls')}
          />
          <ToggleRow
            label={t.settings.cameraBubble}
            description={t.settings.cameraBubbleDesc}
            checked={settings.cameraBubble}
            disabled={false}
            onToggle={() => onToggleOverlay('cameraBubble')}
          />
          <ToggleRow
            label={t.settings.stopOnShake}
            description={t.settings.stopOnShakeDesc}
            checked={settings.stopOnShake}
            disabled={false}
            onToggle={() => onUpdateSettings({ stopOnShake: !settings.stopOnShake })}
          />
          <ToggleRow
            label={t.settings.stopOnScreenOff}
            description={t.settings.stopOnScreenOffDesc}
            checked={settings.stopOnScreenOff}
            disabled={false}
            onToggle={() => onUpdateSettings({ stopOnScreenOff: !settings.stopOnScreenOff })}
          />
          <ToggleRow
            label={t.settings.lockLibrary}
            description={t.settings.lockLibraryDesc}
            checked={settings.lockLibrary}
            disabled={false}
            onToggle={() => onToggleLibraryLock()}
          />
          {batteryUnrestricted !== null && (
            <div className="border-t border-white/8 pt-4">
              <p className="text-sm font-medium text-[#F4F5F7]">{t.settings.battery}</p>
              <p className="mt-1 text-xs leading-relaxed text-[#98A0AD]">
                {batteryUnrestricted ? t.settings.batteryOk : t.settings.batteryDesc}
              </p>
              {!batteryUnrestricted && (
                <button
                  type="button"
                  onClick={onOpenBatterySettings}
                  className="mt-3 min-h-[44px] w-full rounded-xl border border-white/10 bg-[#151821] px-4 text-sm font-medium text-[#F4F5F7] hover:bg-white/12"
                >
                  {t.settings.batteryOpen}
                </button>
              )}
            </div>
          )}
        </section>
      )}

      {/* Storage summary */}
      <section className="rounded-2xl border border-white/10 bg-[#0E1016] p-5">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#98A0AD]">
          {t.settings.storageSection}
        </h2>
        {isAndroidNative && (
          <div className="mb-3 space-y-4 border-b border-white/8 pb-4">
            <ToggleRow
              label={t.settings.saveToGallery}
              description={t.settings.saveToGalleryDesc}
              checked={settings.saveToGallery}
              disabled={false}
              onToggle={() => onUpdateSettings({ saveToGallery: !settings.saveToGallery })}
            />
            <ToggleRow
              label={t.settings.deleteAppCopy}
              description={t.settings.deleteAppCopyDesc}
              checked={settings.saveToGallery && !settings.keepAppCopy}
              disabled={!settings.saveToGallery}
              onToggle={() => onUpdateSettings({ keepAppCopy: !settings.keepAppCopy })}
            />
          </div>
        )}
        <dl className="divide-y divide-white/8 text-sm">
          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-[#98A0AD]">{t.settings.availableSpaceLabel}</dt>
            <dd
              dir="ltr"
              className={`font-mono text-xs font-medium tabular-nums ${
                capabilities.lowStorageWarning ? 'text-[#E5A93C]' : 'text-[#F4F5F7]'
              }`}
            >
              {capabilities.estimatedFreeBytes !== null
                ? formatBytes(capabilities.estimatedFreeBytes)
                : t.home.storageUnknown}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-[#98A0AD]">{t.settings.libraryUsageLabel}</dt>
            <dd
              dir="ltr"
              className="font-mono text-xs font-medium tabular-nums text-[#F4F5F7]"
            >
              {formatBytes(libraryBytes)} ({recordings.length})
            </dd>
          </div>
        </dl>
      </section>

      {/* Capabilities matrix */}
      <section className="rounded-2xl border border-white/10 bg-[#0E1016] p-5">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#98A0AD]">
          {t.settings.capabilitiesSection}
        </h2>
        <dl className="divide-y divide-white/8 text-sm">
          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-[#98A0AD]">{t.settings.engineLabel}</dt>
            <dd dir="ltr" className="text-end font-mono text-xs text-[#F4F5F7]">
              {engineDisplay}
            </dd>
          </div>
          <CapabilityRow
            label={t.settings.fullDeviceLabel}
            supported={capabilities.supportsFullDeviceCapture}
            detail={
              capabilities.supportsFullDeviceCapture
                ? t.settings.supported
                : t.settings.nativeRequired
            }
          />
          <CapabilityRow
            label={t.settings.pauseResumeLabel}
            supported={capabilities.supportsPauseResume}
            detail={
              capabilities.supportsPauseResume
                ? t.settings.supported
                : t.settings.unavailable
            }
          />
          <CapabilityRow
            label={t.settings.internalAudioSupportLabel}
            supported={capabilities.supportsInternalAudio}
            detail={
              capabilities.supportsInternalAudio
                ? t.settings.supported
                : t.settings.unavailable
            }
          />
          <CapabilityRow
            label={t.settings.localStorageLabel}
            supported={capabilities.supportsLocalStorage}
            detail={
              capabilities.supportsLocalStorage
                ? t.settings.supported
                : t.settings.unavailable
            }
          />
        </dl>
      </section>

      {/* Session event log */}
      <section className="rounded-2xl border border-white/10 bg-[#0E1016] p-5">
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-wider text-[#98A0AD]">
          {t.settings.logSection}
        </h2>
        {events.length === 0 ? (
          <p className="text-xs text-[#98A0AD]">{t.settings.emptyLog}</p>
        ) : (
          <ul className="divide-y divide-white/8 text-xs">
            {events.map((event) => (
              <li key={event.id} className="flex items-baseline gap-3 py-2">
                <span
                  dir="ltr"
                  className="shrink-0 font-mono tabular-nums text-[#98A0AD]"
                >
                  {event.timestamp}
                </span>
                <span className="leading-relaxed text-[#F4F5F7]/90">
                  {describeEvent(event, t, locale)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* App info & privacy guarantee */}
      <section className="space-y-4 rounded-2xl border border-white/10 bg-[#0E1016] p-5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[#98A0AD]">
          {t.settings.appInfoSection}
        </h2>
        <dl className="divide-y divide-white/8 text-sm">
          <div className="flex items-center justify-between gap-4 py-2">
            <dt className="text-[#98A0AD]">{t.settings.companyLabel}</dt>
            <dd dir="ltr" className="font-mono text-xs text-[#F4F5F7]">
              Rashid
            </dd>
          </div>
          <div className="flex items-center justify-between gap-4 py-2">
            <dt className="text-[#98A0AD]">{t.settings.studioLabel}</dt>
            <dd dir="ltr" className="font-mono text-xs text-[#F4F5F7]">
              Alkinggame STUDIO
            </dd>
          </div>
          <div className="flex items-center justify-between gap-4 py-2">
            <dt className="text-[#98A0AD]">{t.settings.appVersionLabel}</dt>
            <dd dir="ltr" className="font-mono text-xs text-[#F4F5F7]">
              {appVersion ?? 'Phase 2.1.2'}
            </dd>
          </div>
        </dl>
        {onCheckForUpdate && (
          <button
            type="button"
            onClick={onCheckForUpdate}
            className="min-h-[44px] w-full rounded-xl border border-white/10 bg-[#151821] px-4 text-sm font-medium text-[#F4F5F7] hover:bg-white/12"
          >
            {t.update.check}
          </button>
        )}
        <button
          type="button"
          onClick={onShowWelcome}
          className="min-h-[44px] w-full rounded-xl px-4 text-sm font-medium text-[#98A0AD] hover:text-[#F4F5F7]"
        >
          {t.settings.showWelcome}
        </button>
        <p className="flex items-start gap-2.5 border-t border-white/8 pt-3.5 text-xs leading-relaxed text-[#98A0AD]">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#E5A93C]" strokeWidth={1.85} />
          <span>{t.settings.privacyNote}</span>
        </p>
      </section>
    </main>
  );
}

function VolumeRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="mt-3 block text-xs text-[#98A0AD]">
      <span className="flex justify-between">
        <span>{label}</span>
        <span dir="ltr" className="font-mono tabular-nums text-[#F4F5F7]">
          {value}%
        </span>
      </span>
      <input
        type="range"
        dir="ltr"
        min={0}
        max={MAX_VOLUME}
        step={10}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="mt-1 h-10 w-full accent-[#E5A93C]"
      />
    </label>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  disabled,
  onToggle,
}: {
  label: string;
  description: string;
  checked: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={onToggle}
      className="flex min-h-[48px] w-full items-start justify-between gap-4 text-start disabled:opacity-50"
    >
      <div>
        <p className="text-sm font-medium text-[#F4F5F7]">{label}</p>
        <p className="mt-1 text-xs leading-relaxed text-[#98A0AD]">
          {description}
        </p>
      </div>
      <span
        aria-hidden="true"
        className={`mt-1 flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors ${
          checked ? 'bg-[#E5A93C]' : 'bg-white/15'
        }`}
      >
        <span
          className={`h-5 w-5 rounded-full bg-[#06070B] transition-transform ${
            checked ? 'translate-x-5 rtl:-translate-x-5' : 'translate-x-0'
          }`}
        />
      </span>
    </button>
  );
}

function CapabilityRow({
  label,
  supported,
  detail,
}: {
  label: string;
  supported: boolean;
  detail: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <dt className="text-[#98A0AD]">{label}</dt>
      <dd
        className={`inline-flex shrink-0 items-center gap-1.5 text-xs font-medium ${
          supported ? 'text-[#34D399]' : 'text-[#98A0AD]'
        }`}
      >
        {supported ? (
          <Check className="h-3.5 w-3.5" strokeWidth={2.2} />
        ) : (
          <Minus className="h-3.5 w-3.5" strokeWidth={2} />
        )}
        <span>{detail}</span>
      </dd>
    </div>
  );
}
