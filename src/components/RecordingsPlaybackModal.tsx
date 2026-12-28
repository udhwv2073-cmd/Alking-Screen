import { useEffect, useState } from 'react';
import { Download, Share2, Trash2, X } from 'lucide-react';
import { formatBytes, formatDuration, formatRecordingDate } from '../recorder/config';
import type { RecordingMetadata } from '../recorder/types';
import type { Locale, TranslationDictionary } from '../i18n/translations';

interface RecordingsPlaybackModalProps {
  recording: RecordingMetadata | null;
  t: TranslationDictionary;
  locale: Locale;
  onClose: () => void;
  onLoadUrl: (meta: RecordingMetadata) => Promise<string | null>;
  onShare: (meta: RecordingMetadata) => void;
  onDownload: (meta: RecordingMetadata) => void;
  onDelete: (id: string) => void;
}

export function RecordingsPlaybackModal({
  recording,
  t,
  locale,
  onClose,
  onLoadUrl,
  onShare,
  onDownload,
  onDelete,
}: RecordingsPlaybackModalProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [loadAttempted, setLoadAttempted] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setConfirmDelete(false);
    setLoadAttempted(false);
    if (!recording) {
      setObjectUrl(null);
      return;
    }
    let active = true;
    let createdBlobUrl: string | null = null;
    void onLoadUrl(recording)
      .then((url) => {
        if (!active) {
          if (url && url.startsWith('blob:')) URL.revokeObjectURL(url);
          return;
        }
        if (url && url.startsWith('blob:')) createdBlobUrl = url;
        setObjectUrl(url);
        setLoadAttempted(true);
      })
      .catch(() => {
        if (!active) return;
        setObjectUrl(null);
        setLoadAttempted(true);
      });
    return () => {
      active = false;
      if (createdBlobUrl) {
        URL.revokeObjectURL(createdBlobUrl);
      }
    };
  }, [onLoadUrl, recording]);

  useEffect(() => {
    if (!recording) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose, recording]);

  if (!recording) return null;

  const audioSummary =
    recording.hasMicrophone && recording.hasInternalAudio
      ? t.home.audioBoth
      : recording.hasInternalAudio
        ? t.home.audioInternal
        : recording.hasMicrophone
          ? t.home.audioMic
          : recording.hasAudioTrack || recording.audioSource === 'unknown'
            ? t.home.audioRecorded
            : t.home.audioNone;

  const dateLabel = formatRecordingDate(recording.createdAt, locale);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={recording.title}
    >
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/82 backdrop-blur-sm"
        aria-hidden="true"
      />

      <div className="animate-subtle-in relative z-10 flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/14 bg-[#0E1016] text-[#F4F5F7]">
        <div className="flex items-center justify-between gap-4 border-b border-white/10 px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="truncate text-sm font-semibold">{recording.title}</h2>
            {dateLabel && (
              <p className="mt-0.5 text-xs text-[#98A0AD]">{dateLabel}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.actions.close}
            className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#151821] text-[#F4F5F7] hover:bg-white/12"
          >
            <X className="h-4 w-4" strokeWidth={1.85} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          <div className="aspect-video w-full overflow-hidden rounded-xl border border-white/10 bg-[#06070B]">
            {objectUrl ? (
              <video
                src={objectUrl}
                controls
                playsInline
                className="h-full w-full object-contain"
              />
            ) : loadAttempted ? (
              <div className="flex h-full w-full items-center justify-center px-6 text-center text-xs text-[#98A0AD]">
                {t.recordings.playbackUnavailable}
              </div>
            ) : (
              <div className="flex h-full w-full items-center justify-center px-6 text-center text-xs text-[#98A0AD]">
                {t.recordings.loadingPlayback}
              </div>
            )}
          </div>

          <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 text-xs sm:grid-cols-4">
            <div>
              <dt className="text-[#98A0AD]">{t.recordings.metaResolution}</dt>
              <dd dir="ltr" className="mt-0.5 font-mono tabular-nums text-[#F4F5F7]">
                {recording.width}×{recording.height} · {recording.fps}fps
              </dd>
            </div>
            <div>
              <dt className="text-[#98A0AD]">{t.recordings.metaDuration}</dt>
              <dd dir="ltr" className="mt-0.5 font-mono tabular-nums text-[#F4F5F7]">
                {formatDuration(recording.durationMs)}
              </dd>
            </div>
            <div>
              <dt className="text-[#98A0AD]">{t.recordings.metaSize}</dt>
              <dd dir="ltr" className="mt-0.5 font-mono tabular-nums text-[#F4F5F7]">
                {formatBytes(recording.sizeBytes)}
              </dd>
            </div>
            <div>
              <dt className="text-[#98A0AD]">{t.recordings.metaAudio}</dt>
              <dd className="mt-0.5 text-[#F4F5F7]">{audioSummary}</dd>
            </div>
          </dl>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onShare(recording)}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#F4F5F7] px-4 text-xs font-semibold text-[#06070B] hover:bg-white"
            >
              <Share2 className="h-3.5 w-3.5" strokeWidth={2} />
              <span>{t.actions.share}</span>
            </button>
            {!recording.nativeUri && (
              <button
                type="button"
                onClick={() => onDownload(recording)}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-white/10 bg-[#151821] px-4 text-xs font-medium text-[#F4F5F7] hover:bg-white/12"
              >
                <Download className="h-3.5 w-3.5" strokeWidth={2} />
                <span>{t.actions.download}</span>
              </button>
            )}
          </div>

          {confirmDelete ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="min-h-[42px] rounded-xl px-3 text-xs text-[#98A0AD] hover:text-[#F4F5F7]"
              >
                {t.actions.cancel}
              </button>
              <button
                type="button"
                onClick={() => {
                  onDelete(recording.id);
                  onClose();
                }}
                className="min-h-[42px] rounded-xl bg-[#E5484D] px-4 text-xs font-semibold text-white hover:bg-[#d93d42]"
              >
                {t.actions.delete}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-xl px-3 text-xs font-medium text-[#E5484D] hover:bg-[#E5484D]/12"
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={2} />
              <span>{t.actions.delete}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
