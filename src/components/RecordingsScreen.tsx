import { useState } from 'react';
import { Download, Film, Play, Share2, Trash2 } from 'lucide-react';
import { formatBytes, formatDuration } from '../recorder/config';
import type { RecordingMetadata } from '../recorder/types';
import type { TranslationDictionary } from '../i18n/translations';

interface RecordingsScreenProps {
  t: TranslationDictionary;
  recordings: RecordingMetadata[];
  onPlay: (meta: RecordingMetadata) => void;
  onShare: (meta: RecordingMetadata) => void;
  onDownload: (meta: RecordingMetadata) => void;
  onDelete: (id: string) => void;
}

export function RecordingsScreen({
  t,
  recordings,
  onPlay,
  onShare,
  onDownload,
  onDelete,
}: RecordingsScreenProps) {
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const audioText = (item: RecordingMetadata) => {
    if (item.hasMicrophone && item.hasInternalAudio) return t.home.audioBoth;
    if (item.hasInternalAudio) return t.home.audioInternal;
    if (item.hasMicrophone) return t.home.audioMic;
    if (item.hasAudioTrack || item.audioSource === 'unknown') return t.home.audioRecorded;
    return t.home.audioNone;
  };

  return (
    <main
      data-testid="recordings-screen"
      className="mx-auto flex min-h-[100dvh] w-full max-w-4xl flex-col px-6 pt-24 pb-28"
    >
      <div className="mb-8">
        <h1 className="text-2xl font-semibold tracking-tight text-[#F5F5F2]">
          {t.recordings.title}
        </h1>
        <p className="mt-1.5 text-sm text-[#9A9A96]">{t.recordings.subtitle}</p>
      </div>

      {recordings.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center py-16 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0E0E11] ring-1 ring-white/10">
            <Film className="h-6 w-6 text-[#9A9A96]" strokeWidth={1.6} />
          </div>
          <h2 className="mt-4 text-base font-semibold text-[#F5F5F2]">
            {t.recordings.emptyTitle}
          </h2>
          <p className="mt-2 max-w-sm text-balance text-sm leading-relaxed text-[#9A9A96]">
            {t.recordings.emptyBody}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          {recordings.map((item) => {
            const isConfirming = confirmDeleteId === item.id;
            return (
              <article
                key={item.id}
                className="flex flex-col overflow-hidden rounded-2xl bg-[#0E0E11] ring-1 ring-white/10"
              >
                {/* Real thumbnail frame (or clean minimal film fallback) */}
                <button
                  type="button"
                  onClick={() => onPlay(item)}
                  aria-label={`${t.actions.play} ${item.title}`}
                  className="group relative aspect-video w-full overflow-hidden bg-[#050506]"
                >
                  {item.thumbnailDataUrl ? (
                    <img
                      src={item.thumbnailDataUrl}
                      alt={item.title}
                      className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[#9A9A96]">
                      <Film className="h-8 w-8" strokeWidth={1.4} />
                    </div>
                  )}
                  <div className="absolute inset-0 flex items-center justify-center bg-black/25 transition-colors group-hover:bg-black/40">
                    <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#050506]/80 text-[#F5F5F2] ring-1 ring-white/20">
                      <Play className="h-4 w-4 ms-0.5" strokeWidth={2} />
                    </span>
                  </div>
                  <span
                    dir="ltr"
                    className="absolute bottom-2.5 end-2.5 rounded-md bg-[#050506]/85 px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-[#F5F5F2]"
                  >
                    {formatDuration(item.durationMs)}
                  </span>
                </button>

                <div className="flex flex-1 flex-col p-4">
                  <h2 className="truncate text-sm font-semibold text-[#F5F5F2]">
                    {item.title}
                  </h2>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#9A9A96]">
                    <span dir="ltr" className="font-mono tabular-nums">
                      {item.width}×{item.height}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span dir="ltr" className="font-mono tabular-nums">
                      {formatBytes(item.sizeBytes)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{audioText(item)}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {item.orientation === 'portrait'
                        ? t.recordings.portrait
                        : t.recordings.landscape}
                    </span>
                  </p>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-white/8 pt-3">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onShare(item)}
                        aria-label={`${t.actions.share} ${item.title}`}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-white/8 px-3 text-xs font-medium text-[#F5F5F2] hover:bg-white/14"
                      >
                        <Share2 className="h-3.5 w-3.5" strokeWidth={1.8} />
                        <span>{t.actions.share}</span>
                      </button>
                      {!item.nativeUri && (
                        <button
                          type="button"
                          onClick={() => onDownload(item)}
                          aria-label={`${t.actions.download} ${item.title}`}
                          className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg bg-white/8 text-[#F5F5F2] hover:bg-white/14"
                        >
                          <Download className="h-3.5 w-3.5" strokeWidth={1.8} />
                        </button>
                      )}
                    </div>

                    {isConfirming ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[36px] rounded-lg px-2 text-xs text-[#9A9A96] hover:text-[#F5F5F2]"
                        >
                          {t.actions.cancel}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onDelete(item.id);
                            setConfirmDeleteId(null);
                          }}
                          className="min-h-[36px] rounded-lg bg-[#E5484D] px-3 text-xs font-medium text-white hover:bg-[#d93d42]"
                        >
                          {t.actions.delete}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(item.id)}
                        aria-label={`${t.actions.delete} ${item.title}`}
                        className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-[#9A9A96] hover:bg-[#E5484D]/12 hover:text-[#E5484D]"
                      >
                        <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </main>
  );
}
