import { useEffect, useState } from 'react';
import { formatBytes, formatDuration } from '../recorder/config';
import type { Caption, CaptionApi, CaptionLanguage } from '../recorder/types';
import type { Locale, TranslationDictionary } from '../i18n/translations';

interface CaptionsPanelProps {
  t: TranslationDictionary;
  locale: Locale;
  recordingId: string;
  api: CaptionApi;
  onSeek: (ms: number) => void;
  onBurn: (captions: Caption[]) => Promise<void>;
  onClose: () => void;
}

const LANGUAGES: readonly CaptionLanguage[] = ['ar', 'de', 'en', ''];
const primaryButton =
  'min-h-[42px] rounded-xl bg-[#E5A93C] px-4 text-xs font-semibold text-[#06070B] disabled:opacity-50';
const secondaryButton =
  'min-h-[42px] rounded-xl border border-white/10 px-4 text-xs font-medium text-[#F4F5F7] disabled:opacity-50';

export function CaptionsPanel({
  t,
  locale,
  recordingId,
  api,
  onSeek,
  onBurn,
  onClose,
}: CaptionsPanelProps) {
  const [language, setLanguage] = useState<CaptionLanguage>(locale);
  const [captions, setCaptions] = useState<Caption[] | null>(null);
  const [modelBytesNeeded, setModelBytesNeeded] = useState(0);
  const [busy, setBusy] = useState<'transcribe' | 'burn' | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void api
      .load(recordingId)
      .then((saved) => {
        if (!active) return;
        setCaptions(saved.captions.length > 0 ? saved.captions : null);
        setModelBytesNeeded(saved.modelReady ? 0 : saved.modelBytes);
      })
      .catch(() => active && setMessage(t.captions.failed));
    return () => {
      active = false;
    };
    // Loading again when only the language of the UI changes would discard edits.
  }, [api.load, recordingId]);

  const transcribe = async () => {
    setBusy('transcribe');
    setMessage(null);
    try {
      const result = await api.transcribe(recordingId, language);
      setCaptions(result.length > 0 ? result : null);
      setModelBytesNeeded(0);
      if (result.length === 0) setMessage(t.captions.noSpeech);
    } catch {
      setMessage(t.captions.failed);
    }
    setBusy(null);
  };

  const withSaved = async (action: (current: Caption[]) => Promise<void>) => {
    if (!captions) return;
    try {
      await api.save(recordingId, captions);
      await action(captions);
    } catch {
      setMessage(t.captions.failed);
    }
  };

  const burn = async () => {
    setBusy('burn');
    await withSaved(onBurn);
    setBusy(null);
  };

  const languageLabel = (code: CaptionLanguage) =>
    ({ ar: 'العربية', de: 'Deutsch', en: 'English', '': t.captions.autoDetect })[code];

  return (
    <div className="mt-4 space-y-3 rounded-xl border border-white/10 bg-[#151821] p-4">
      <p className="text-xs leading-relaxed text-[#98A0AD]">{t.captions.hint}</p>

      {captions ? (
        <ul className="max-h-64 space-y-2 overflow-y-auto">
          {captions.map((caption, index) => (
            <li key={`${caption.startMs}-${index}`} className="flex items-center gap-2">
              <button
                type="button"
                dir="ltr"
                onClick={() => onSeek(caption.startMs)}
                aria-label={`${t.actions.play} ${formatDuration(caption.startMs)}`}
                className="min-h-[40px] shrink-0 px-1 font-mono text-xs tabular-nums text-[#E5A93C]"
              >
                {formatDuration(caption.startMs)}
              </button>
              <input
                dir="auto"
                value={caption.text}
                disabled={busy !== null}
                aria-label={`${t.captions.title} ${formatDuration(caption.startMs)}`}
                onChange={(event) =>
                  setCaptions(
                    captions.map((item, other) =>
                      other === index ? { ...item, text: event.target.value } : item,
                    ),
                  )
                }
                className="min-h-[40px] w-full min-w-0 rounded-lg border border-white/14 bg-[#06070B] px-3 text-sm text-[#F4F5F7]"
              />
            </li>
          ))}
        </ul>
      ) : (
        <label className="block text-xs text-[#98A0AD]">
          {t.captions.language}
          <select
            value={language}
            disabled={busy !== null}
            onChange={(event) => setLanguage(event.target.value as CaptionLanguage)}
            className="mt-1 min-h-[44px] w-full rounded-xl border border-white/10 bg-[#06070B] px-3 text-sm text-[#F4F5F7]"
          >
            {LANGUAGES.map((code) => (
              <option key={code} value={code}>
                {languageLabel(code)}
              </option>
            ))}
          </select>
        </label>
      )}

      {modelBytesNeeded > 0 && busy === null && (
        <p className="text-xs leading-relaxed text-[#E5A93C]">
          {t.captions.downloadNote} <span dir="ltr">({formatBytes(modelBytesNeeded)})</span>
        </p>
      )}

      {busy === 'transcribe' && api.progress && (
        <div role="status" className="text-xs text-[#98A0AD]">
          <progress
            className="h-2 w-full accent-[#E5A93C]"
            max={100}
            value={api.progress.percent}
          />
          {api.progress.stage === 'download' ? t.captions.downloading : t.captions.listening}{' '}
          <span dir="ltr">{api.progress.percent}%</span>
        </div>
      )}
      {busy === 'burn' && (
        <p role="status" className="text-xs text-[#98A0AD]">
          {t.recordings.editing}
        </p>
      )}
      {message && (
        <p role="alert" className="text-xs text-[#E5A93C]">
          {message}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {captions ? (
          <>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void burn()}
              className={primaryButton}
            >
              {t.captions.burn}
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void withSaved((current) => api.share(recordingId, current))}
              className={secondaryButton}
            >
              {t.captions.shareFile}
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => setCaptions(null)}
              className={secondaryButton}
            >
              {t.captions.redo}
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => void transcribe()}
            className={primaryButton}
          >
            {t.captions.create}
          </button>
        )}
        <button
          type="button"
          disabled={busy === 'burn'}
          onClick={busy === 'transcribe' ? api.cancel : onClose}
          className={secondaryButton}
        >
          {t.actions.cancel}
        </button>
      </div>
    </div>
  );
}
