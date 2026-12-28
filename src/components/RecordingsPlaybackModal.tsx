import { useEffect, useState } from 'react';
import { Download, Share2, Trash2, X } from 'lucide-react';
import { formatBytes, formatDuration } from '../recorder/config';
import type { RecordingMetadata } from '../recorder/types';
import type { TranslationDictionary } from '../i18n/translations';

interface RecordingsPlaybackModalProps {
  recording: RecordingMetadata | null;
  t: TranslationDictionary;
  onClose: () => void;
  onLoadUrl: (meta: RecordingMetadata) => Promise<string | null>;
  onShare: (meta: RecordingMetadata) => void;
  onDownload: (meta: RecordingMetadata) => void;
  onDelete: (id: string) => void;
}

export function RecordingsPlaybackModal({
  recording,
  t,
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

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={recording.title}
    >
      <div
        onClick={onClose}
        className="fixed inset-0 bg-black/80 backdrop-blur-sm"
        aria-hidden="true"
      />

      <div className="animate-subtle-in relative z-10 flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-[#0E0E11] text-[#F5F5F2] ring-1 ring-white/12">
        <div className="flex items-center justify-between gap-4 border-b border-white/10 px-5 py-4">
          <h2 className="truncate text-sm font-semibold">{recording.title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.actions.close}
            className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-full bg-white/5 text-[#F5F5F2] hover:bg-white/10"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          <div className="aspect-video w-full overflow-hidden rounded-xl bg-[#050506] ring-1 ring-white/10">
            {objectUrl ? (
              <video
                src={objectUrl}
                controls
                playsInline
                className="h-full w-full object-contain"
              />
            ) : loadAttempted ? (
              <div className="flex h-full w-full items-center justify-center px-6 text-center text-xs text-[#9A9A96]">
                {t.recordings.playbackUnavailable}
              </div>
            ) : null}
          </div>

          <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2.5 text-xs sm:grid-cols-4">
            <div>
              <dt className="text-[#9A9A96]">{t.recordings.metaResolution}</dt>
              <dd dir="ltr" className="mt-0.5 font-mono tabular-nums text-[#F5F5F2]">
                {recording.width}×{recording.height} · {recording.fps}fps
              </dd>
            </div>
            <div>
              <dt className="text-[#9A9A96]">{t.recordings.metaDuration}</dt>
              <dd dir="ltr" className="mt-0.5 font-mono tabular-nums text-[#F5F5F2]">
                {formatDuration(recording.durationMs)}
              </dd>
            </div>
            <div>
              <dt className="text-[#9A9A96]">{t.recordings.metaSize}</dt>
              <dd dir="ltr" className="mt-0.5 font-mono tabular-nums text-[#F5F5F2]">
                {formatBytes(recording.sizeBytes)}
              </dd>
            </div>
            <div>
              <dt className="text-[#9A9A96]">{t.recordings.metaAudio}</dt>
              <dd className="mt-0.5 text-[#F5F5F2]">{audioSummary}</dd>
            </div>
          </dl>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 px-5 py-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onShare(recording)}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#F5F5F2] px-4 text-xs font-medium text-[#050506] hover:bg-white"
            >
              <Share2 className="h-3.5 w-3.5" strokeWidth={2} />
              <span>{t.actions.share}</span>
            </button>
            {!recording.nativeUri && (
              <button
                type="button"
                onClick={() => onDownload(recording)}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-white/8 px-4 text-xs font-medium text-[#F5F5F2] hover:bg-white/14"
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
                className="min-h-[40px] rounded-lg px-3 text-xs text-[#9A9A96] hover:text-[#F5F5F2]"
              >
                {t.actions.cancel}
              </button>
              <button
                type="button"
                onClick={() => {
                  onDelete(recording.id);
                  onClose();
                }}
                className="min-h-[40px] rounded-lg bg-[#E5484D] px-4 text-xs font-medium text-white hover:bg-[#d93d42]"
              >
                {t.actions.delete}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg px-3 text-xs font-medium text-[#E5484D] hover:bg-[#E5484D]/10"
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
