import { useEffect, useRef, useState } from 'react';
import { Captions, Check, Download, EyeOff, Images, Minimize2, Pencil, Scissors, Share2, Trash2, X } from 'lucide-react';
import { formatBytes, formatDuration, formatRecordingDate } from '../recorder/config';
import type { CaptionApi, EditRequest, HiddenRegion, RecordingMetadata } from '../recorder/types';
import { CaptionsPanel } from './CaptionsPanel';
import { EditActions, RegionPicker } from './EditPanels';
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
  onRename: (id: string, title: string) => void;
  /** Undefined where the platform cannot trim or has no gallery. */
  onTrim?: (id: string, startMs: number, endMs: number) => Promise<void>;
  onSaveToGallery?: (id: string) => void;
  onEdit?: (request: EditRequest) => Promise<void>;
  onExportGif?: (id: string, startMs: number, endMs: number) => Promise<void>;
  captionApi?: CaptionApi;
}

const COMPRESS_PRESETS = [
  { shortSide: 720, bitrate: 2_500_000 },
  { shortSide: 480, bitrate: 1_200_000 },
];

const MIN_TRIM_MS = 500;

export function RecordingsPlaybackModal({
  recording,
  t,
  locale,
  onClose,
  onLoadUrl,
  onShare,
  onDownload,
  onDelete,
  onRename,
  onTrim,
  onSaveToGallery,
  onEdit,
  onExportGif,
  captionApi,
}: RecordingsPlaybackModalProps) {
  const [tool, setTool] = useState<'hide' | 'compress' | 'captions' | null>(null);
  const [region, setRegion] = useState<HiddenRegion | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [draftTitle, setDraftTitle] = useState<string | null>(null);
  const [trimRange, setTrimRange] = useState<{ startMs: number; endMs: number } | null>(null);
  const [isTrimming, setIsTrimming] = useState(false);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [loadAttempted, setLoadAttempted] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setConfirmDelete(false);
    setLoadAttempted(false);
    setDraftTitle(null);
    setTrimRange(null);
    setTool(null);
    setRegion(null);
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
    // Keyed by id so a rename or gallery refresh does not restart playback.
  }, [onLoadUrl, recording?.id]);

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

  const saveTitle = () => {
    if (draftTitle?.trim() && draftTitle.trim() !== recording.title) {
      onRename(recording.id, draftTitle);
    }
    setDraftTitle(null);
  };

  const updateTrim = (next: { startMs: number; endMs: number }, seekMs: number) => {
    setTrimRange(next);
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.currentTime = seekMs / 1000;
    }
  };

  const runEdit = async (action: () => Promise<void> | undefined) => {
    setIsTrimming(true);
    await action();
    setIsTrimming(false);
  };

  const closeTool = () => {
    setTool(null);
    setRegion(null);
  };

  const secondaryButton =
    'inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-white/10 bg-[#151821] px-4 text-xs font-medium text-[#F4F5F7] hover:bg-white/12 disabled:opacity-50';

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
          <div className="min-w-0 flex-1">
            {draftTitle === null ? (
              <button
                type="button"
                onClick={() => setDraftTitle(recording.title)}
                aria-label={`${t.actions.rename} ${recording.title}`}
                className="flex min-h-[32px] max-w-full items-center gap-2 text-start"
              >
                <h2 className="truncate text-sm font-semibold">{recording.title}</h2>
                <Pencil className="h-3.5 w-3.5 shrink-0 text-[#98A0AD]" strokeWidth={1.85} />
              </button>
            ) : (
              <form
                className="flex items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  saveTitle();
                }}
              >
                <input
                  autoFocus
                  dir="auto"
                  value={draftTitle}
                  maxLength={80}
                  aria-label={t.actions.rename}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  className="min-h-[40px] w-full min-w-0 rounded-lg border border-white/14 bg-[#06070B] px-3 text-sm text-[#F4F5F7]"
                />
                <button
                  type="submit"
                  aria-label={t.actions.save}
                  className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg bg-[#F4F5F7] text-[#06070B]"
                >
                  <Check className="h-4 w-4" strokeWidth={2} />
                </button>
              </form>
            )}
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
          <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-white/10 bg-[#06070B]">
            {objectUrl ? (
              <video
                ref={videoRef}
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
            {tool === 'hide' && !isTrimming && (
              <RegionPicker
                label={t.recordings.hideHint}
                videoWidth={recording.width || 16}
                videoHeight={recording.height || 9}
                region={region}
                onChange={setRegion}
              />
            )}
          </div>

          {tool === 'hide' && onEdit && (
            <EditActions
              t={t}
              hint={t.recordings.hideHint}
              busy={isTrimming}
              onCancel={closeTool}
              actions={[
                {
                  label: t.recordings.hideSave,
                  disabled: !region,
                  run: () =>
                    void runEdit(() =>
                      onEdit({
                        ids: [recording.id],
                        title: `${recording.title} (${t.actions.hideArea})`,
                        region: region ?? undefined,
                      }),
                    ),
                },
              ]}
            />
          )}

          {tool === 'captions' && onEdit && captionApi && (
            <CaptionsPanel
              t={t}
              locale={locale}
              recordingId={recording.id}
              api={captionApi}
              onSeek={(ms) => {
                if (videoRef.current) videoRef.current.currentTime = ms / 1000;
              }}
              onBurn={(captions) =>
                onEdit({
                  ids: [recording.id],
                  title: `${recording.title} (${t.captions.title})`,
                  captions,
                })
              }
              onClose={closeTool}
            />
          )}

          {tool === 'compress' && onEdit && (
            <EditActions
              t={t}
              hint={t.recordings.compressHint}
              busy={isTrimming}
              onCancel={closeTool}
              actions={COMPRESS_PRESETS.map((preset) => ({
                label: `${preset.shortSide}p`,
                run: () =>
                  void runEdit(() =>
                    onEdit({
                      ids: [recording.id],
                      title: `${recording.title} (${preset.shortSide}p)`,
                      ...preset,
                    }),
                  ),
              }))}
            />
          )}

          {trimRange && (
            <div className="mt-4 space-y-3 rounded-xl border border-white/10 bg-[#151821] p-4">
              {(
                [
                  ['startMs', t.recordings.trimStart],
                  ['endMs', t.recordings.trimEnd],
                ] as const
              ).map(([edge, label]) => (
                <label key={edge} className="block text-xs text-[#98A0AD]">
                  <span className="flex justify-between">
                    <span>{label}</span>
                    <span dir="ltr" className="font-mono tabular-nums text-[#F4F5F7]">
                      {formatDuration(trimRange[edge])}
                    </span>
                  </span>
                  <input
                    type="range"
                    dir="ltr"
                    min={0}
                    max={recording.durationMs}
                    step={100}
                    value={trimRange[edge]}
                    onChange={(e) => {
                      const value = Number(e.target.value);
                      const next =
                        edge === 'startMs'
                          ? {
                              ...trimRange,
                              startMs: Math.min(value, trimRange.endMs - MIN_TRIM_MS),
                            }
                          : {
                              ...trimRange,
                              endMs: Math.max(value, trimRange.startMs + MIN_TRIM_MS),
                            };
                      updateTrim(next, next[edge]);
                    }}
                    className="mt-1 h-10 w-full accent-[#E5A93C]"
                  />
                </label>
              ))}
              <p className="text-xs leading-relaxed text-[#98A0AD]">{t.recordings.trimHint}</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={isTrimming}
                  onClick={() => void runEdit(() => onTrim?.(recording.id, trimRange.startMs, trimRange.endMs))}
                  className="min-h-[42px] rounded-xl bg-[#E5A93C] px-4 text-xs font-semibold text-[#06070B] disabled:opacity-50"
                >
                  {isTrimming ? t.recordings.trimming : t.recordings.trimSave}
                </button>
                {onExportGif && (
                  <button
                    type="button"
                    disabled={isTrimming}
                    onClick={() =>
                      void runEdit(() =>
                        onExportGif(recording.id, trimRange.startMs, trimRange.endMs),
                      )
                    }
                    className={secondaryButton}
                  >
                    {t.actions.saveGif}
                  </button>
                )}
                <button
                  type="button"
                  disabled={isTrimming}
                  onClick={() => setTrimRange(null)}
                  className={secondaryButton}
                >
                  {t.actions.cancel}
                </button>
              </div>
            </div>
          )}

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
          <div className="flex flex-wrap items-center gap-2">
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
            {onSaveToGallery && (
              <button
                type="button"
                disabled={recording.savedToGallery}
                onClick={() => onSaveToGallery(recording.id)}
                className={secondaryButton}
              >
                <Images className="h-3.5 w-3.5" strokeWidth={2} />
                <span>
                  {recording.savedToGallery ? t.recordings.inGallery : t.actions.saveToGallery}
                </span>
              </button>
            )}
            {onEdit && !trimRange && !tool && (
              <>
                <button
                  type="button"
                  onClick={() => setTool('compress')}
                  className={secondaryButton}
                >
                  <Minimize2 className="h-3.5 w-3.5" strokeWidth={2} />
                  <span>{t.actions.compress}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    videoRef.current?.pause();
                    setTool('hide');
                  }}
                  className={secondaryButton}
                >
                  <EyeOff className="h-3.5 w-3.5" strokeWidth={2} />
                  <span>{t.actions.hideArea}</span>
                </button>
                {captionApi && recording.hasAudioTrack && (
                  <button
                    type="button"
                    onClick={() => setTool('captions')}
                    className={secondaryButton}
                  >
                    <Captions className="h-3.5 w-3.5" strokeWidth={2} />
                    <span>{t.captions.title}</span>
                  </button>
                )}
              </>
            )}
            {onTrim && !trimRange && !tool && recording.durationMs > MIN_TRIM_MS * 2 && (
              <button
                type="button"
                onClick={() => setTrimRange({ startMs: 0, endMs: recording.durationMs })}
                className={secondaryButton}
              >
                <Scissors className="h-3.5 w-3.5" strokeWidth={2} />
                <span>{t.actions.trim}</span>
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
