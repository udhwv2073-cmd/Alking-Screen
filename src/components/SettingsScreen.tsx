import { Check, Minus } from 'lucide-react';
import type {
  CountdownSeconds,
  RecorderLifecycleEvent,
  RecordingFps,
  RecordingResolution,
  ScreenRecorderCapabilities,
  ScreenRecorderSettings,
  VideoQualityPreset,
} from '../recorder/types';
import type { TranslationDictionary } from '../i18n/translations';

interface SettingsScreenProps {
  t: TranslationDictionary;
  settings: ScreenRecorderSettings;
  capabilities: ScreenRecorderCapabilities;
  events: RecorderLifecycleEvent[];
  onUpdateSettings: (patch: Partial<ScreenRecorderSettings>) => void;
}

const RESOLUTIONS: readonly RecordingResolution[] = ['720p', '1080p', '1440p', 'auto'];
const FPS_OPTIONS: readonly RecordingFps[] = [24, 30, 60];
const QUALITY_OPTIONS: readonly VideoQualityPreset[] = ['standard', 'high', 'ultra'];
const COUNTDOWN_OPTIONS: readonly CountdownSeconds[] = [0, 3, 5, 10];

export function SettingsScreen({
  t,
  settings,
  capabilities,
  events,
  onUpdateSettings,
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

  return (
    <main
      data-testid="settings-screen"
      className="mx-auto w-full max-w-2xl px-6 pt-24 pb-28 space-y-8"
    >
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[#F5F5F2]">
          {t.settings.title}
        </h1>
        <p className="mt-1.5 text-sm text-[#9A9A96]">{t.settings.subtitle}</p>
      </div>

      {/* Video section */}
      <section className="space-y-5">
        <h2 className="text-xs font-semibold text-[#9A9A96]">
          {t.settings.videoSection}
        </h2>

        <div>
          <p className="mb-2 text-sm font-medium text-[#F5F5F2]">
            {t.settings.resolution}
          </p>
          <div className="grid grid-cols-4 gap-1 rounded-lg bg-[#0E0E11] p-1 ring-1 ring-white/10">
            {RESOLUTIONS.map((res) => {
              const active = settings.resolution === res;
              return (
                <button
                  key={res}
                  type="button"
                  onClick={() => onUpdateSettings({ resolution: res })}
                  aria-pressed={active}
                  className={`min-h-[38px] rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#F5F5F2] text-[#050506]'
                      : 'text-[#9A9A96] hover:text-[#F5F5F2]'
                  }`}
                >
                  {res === 'auto' ? t.settings.auto : res}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <p className="mb-2 text-sm font-medium text-[#F5F5F2]">
            {t.settings.fps}
          </p>
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#0E0E11] p-1 ring-1 ring-white/10">
            {FPS_OPTIONS.map((fps) => {
              const active = settings.fps === fps;
              return (
                <button
                  key={fps}
                  type="button"
                  onClick={() => onUpdateSettings({ fps })}
                  aria-pressed={active}
                  dir="ltr"
                  className={`min-h-[38px] rounded-md font-mono text-xs font-medium tabular-nums transition-colors ${
                    active
                      ? 'bg-[#F5F5F2] text-[#050506]'
                      : 'text-[#9A9A96] hover:text-[#F5F5F2]'
                  }`}
                >
                  {fps} fps
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <p className="mb-2 text-sm font-medium text-[#F5F5F2]">
            {t.settings.quality}
          </p>
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#0E0E11] p-1 ring-1 ring-white/10">
            {QUALITY_OPTIONS.map((q) => {
              const active = settings.quality === q;
              return (
                <button
                  key={q}
                  type="button"
                  onClick={() => onUpdateSettings({ quality: q })}
                  aria-pressed={active}
                  className={`min-h-[38px] rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#F5F5F2] text-[#050506]'
                      : 'text-[#9A9A96] hover:text-[#F5F5F2]'
                  }`}
                >
                  {qualityLabel(q)}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <p className="mb-2 text-sm font-medium text-[#F5F5F2]">
            {t.settings.countdown}
          </p>
          <div className="grid grid-cols-4 gap-1 rounded-lg bg-[#0E0E11] p-1 ring-1 ring-white/10">
            {COUNTDOWN_OPTIONS.map((sec) => {
              const active = settings.countdownSeconds === sec;
              return (
                <button
                  key={sec}
                  type="button"
                  onClick={() => onUpdateSettings({ countdownSeconds: sec })}
                  aria-pressed={active}
                  className={`min-h-[38px] rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#F5F5F2] text-[#050506]'
                      : 'text-[#9A9A96] hover:text-[#F5F5F2]'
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
      </section>

      {/* Audio section */}
      <section className="space-y-4 border-t border-white/10 pt-6">
        <h2 className="text-xs font-semibold text-[#9A9A96]">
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

        <ToggleRow
          label={t.settings.internalAudio}
          description={
            capabilities.supportsInternalAudio
              ? t.settings.internalAudioDesc
              : `${t.settings.unavailable} — ${t.settings.internalAudioDesc}`
          }
          checked={capabilities.supportsInternalAudio && settings.includeInternalAudio}
          disabled={!capabilities.supportsInternalAudio}
          onToggle={() =>
            onUpdateSettings({
              includeInternalAudio: !settings.includeInternalAudio,
            })
          }
        />
      </section>

      {/* Capabilities matrix */}
      <section className="border-t border-white/10 pt-6">
        <h2 className="mb-3 text-xs font-semibold text-[#9A9A96]">
          {t.settings.capabilitiesSection}
        </h2>
        <dl className="divide-y divide-white/8 text-sm">
          <div className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-[#9A9A96]">{t.settings.engineLabel}</dt>
            <dd dir="ltr" className="font-mono text-xs text-[#F5F5F2] text-end">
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

      {/* Recorder log */}
      <section className="border-t border-white/10 pt-6">
        <h2 className="mb-3 text-xs font-semibold text-[#9A9A96]">
          {t.settings.logSection}
        </h2>
        {events.length === 0 ? (
          <p className="text-xs text-[#9A9A96]">{t.settings.emptyLog}</p>
        ) : (
          <ul className="divide-y divide-white/8 text-xs">
            {events.map((event) => (
              <li key={event.id} className="flex items-baseline gap-3 py-2">
                <span
                  dir="ltr"
                  className="shrink-0 font-mono tabular-nums text-[#9A9A96]"
                >
                  {event.timestamp}
                </span>
                <span className="leading-relaxed text-[#F5F5F2]/90">
                  {event.message}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="border-t border-white/10 pt-5 text-xs leading-relaxed text-[#9A9A96]">
        {t.settings.privacyNote}
      </p>
    </main>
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
      className="flex w-full items-start justify-between gap-4 text-start disabled:opacity-50"
    >
      <div>
        <p className="text-sm font-medium text-[#F5F5F2]">{label}</p>
        <p className="mt-0.5 text-xs leading-relaxed text-[#9A9A96]">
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
          className={`h-5 w-5 rounded-full bg-[#050506] transition-transform ${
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
      <dt className="text-[#9A9A96]">{label}</dt>
      <dd
        className={`inline-flex shrink-0 items-center gap-1 text-xs font-medium ${
          supported ? 'text-[#E5A93C]' : 'text-[#9A9A96]'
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
