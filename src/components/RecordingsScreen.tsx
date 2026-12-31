import { useState } from 'react';
import {
  AlertTriangle,
  CircleDot,
  Download,
  Film,
  Images,
  Play,
  RefreshCw,
  Share2,
  Trash2,
} from 'lucide-react';
import {
  computeTotalRecordingsBytes,
  filterAndSortRecordings,
  formatBytes,
  formatDuration,
  formatRecordingDate,
} from '../recorder/config';
import { TrashPanel } from './TrashPanel';
import type { EditRequest, RecordingMetadata, RecordingSort } from '../recorder/types';
import type { Locale, TranslationDictionary } from '../i18n/translations';

interface RecordingsScreenProps {
  t: TranslationDictionary;
  locale: Locale;
  recordings: RecordingMetadata[];
  trash: RecordingMetadata[];
  /** Set only while finished recordings leave the app for the gallery. */
  onKeepInApp?: () => void;
  /** Undefined where the platform cannot merge clips. */
  onMerge?: (request: EditRequest) => Promise<void>;
  onShareMany: (items: RecordingMetadata[]) => Promise<void>;
  onDeleteMany: (ids: string[]) => Promise<void>;
  onRestore: (id: string) => void;
  onPurge: (id: string) => void;
  isLoading: boolean;
  loadError: string | null;
  onRetryLoad: () => void;
  onGoToRecord: () => void;
  onPlay: (meta: RecordingMetadata) => void;
  onShare: (meta: RecordingMetadata) => void;
  onDownload: (meta: RecordingMetadata) => void;
  onDelete: (id: string) => void;
  /** Undefined on platforms without a gallery. */
  onSaveToGallery?: (id: string) => void;
}

export function RecordingsScreen({
  t,
  locale,
  recordings,
  trash,
  onKeepInApp,
  onMerge,
  onShareMany,
  onDeleteMany,
  onRestore,
  onPurge,
  isLoading,
  loadError,
  onRetryLoad,
  onGoToRecord,
  onPlay,
  onShare,
  onDownload,
  onDelete,
  onSaveToGallery,
}: RecordingsScreenProps) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<RecordingSort>('newest');
  // In the order they were tapped, which is also the order for merging; null means selection is off.
  const [selectedIds, setSelectedIds] = useState<string[] | null>(null);
  const [confirmDeleteMany, setConfirmDeleteMany] = useState(false);
  const selected = (selectedIds ?? [])
    .map((id) => recordings.find((item) => item.id === id))
    .filter((item): item is RecordingMetadata => item !== undefined);

  const endSelection = () => {
    setSelectedIds(null);
    setConfirmDeleteMany(false);
  };

  const toggleSelected = (id: string) => {
    setConfirmDeleteMany(false);
    setSelectedIds((ids) =>
      ids?.includes(id) ? ids.filter((other) => other !== id) : [...(ids ?? []), id],
    );
  };

  const runForSelection = (action: (items: RecordingMetadata[]) => Promise<void>) => {
    void action(selected);
    endSelection();
  };
  const visibleRecordings = filterAndSortRecordings(recordings, query, sort);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const totalBytes = computeTotalRecordingsBytes(recordings);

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
      className="mx-auto flex min-h-full w-full max-w-4xl flex-col px-4 pt-20 pb-24 sm:px-6"
    >
      <div className="mb-6 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-[#F4F5F7]">
              {t.recordings.title}
            </h1>
            {recordings.length > 0 && (
              <span
                dir="ltr"
                className="font-mono text-xs font-medium tabular-nums text-[#98A0AD]"
              >
                {recordings.length} {t.recordings.countLabel} · {formatBytes(totalBytes)}
              </span>
            )}
          </div>
          <p className="mt-1.5 text-sm text-[#98A0AD]">{t.recordings.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={onRetryLoad}
          disabled={isLoading}
          aria-label={t.actions.refresh}
          className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#0E1016] text-[#98A0AD] transition-colors hover:border-white/16 hover:text-[#F4F5F7] disabled:opacity-50"
        >
          <RefreshCw
            className={`h-4 w-4 ${isLoading ? 'motion-safe:animate-spin' : ''}`}
            strokeWidth={1.85}
          />
        </button>
      </div>

      {onKeepInApp && (
        <div
          role="note"
          className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5A93C]/35 bg-[#E5A93C]/8 px-4 py-3"
        >
          <p className="min-w-0 flex-1 basis-56 text-xs leading-relaxed text-[#F4F5F7]">
            {t.recordings.galleryOnlyNotice}
          </p>
          <button
            type="button"
            onClick={onKeepInApp}
            className="min-h-[44px] rounded-xl bg-[#E5A93C] px-4 text-xs font-semibold text-[#06070B]"
          >
            {t.recordings.keepInApp}
          </button>
        </div>
      )}

      {/* Loading state */}
      {isLoading && recordings.length === 0 ? (
        <div
          role="status"
          aria-live="polite"
          className="grid grid-cols-1 gap-5 sm:grid-cols-2"
        >
          <span className="sr-only">{t.recordings.loadingTitle}</span>
          {[0, 1].map((idx) => (
            <div
              key={idx}
              className="overflow-hidden rounded-2xl border border-white/10 bg-[#0E1016]"
            >
              <div className="aspect-video w-full bg-[#151821] motion-safe:animate-pulse" />
              <div className="space-y-3 p-4">
                <div className="h-4 w-2/3 rounded bg-[#151821]" />
                <div className="h-3 w-1/2 rounded bg-[#151821]" />
              </div>
            </div>
          ))}
        </div>
      ) : loadError && recordings.length === 0 ? (
        /* Error state */
        <div
          role="alert"
          className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-[#E5484D]/30 bg-[#0E1016] px-6 py-14 text-center"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#E5484D]/30 bg-[#E5484D]/10">
            <AlertTriangle className="h-5 w-5 text-[#E5484D]" strokeWidth={1.8} />
          </div>
          <h2 className="mt-4 text-base font-semibold text-[#F4F5F7]">
            {t.recordings.errorTitle}
          </h2>
          <p className="mt-1.5 max-w-sm text-balance text-sm leading-relaxed text-[#98A0AD]">
            {loadError}
          </p>
          <button
            type="button"
            onClick={onRetryLoad}
            className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#F4F5F7] px-5 text-xs font-semibold text-[#06070B] hover:bg-white"
          >
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={2} />
            <span>{t.actions.retry}</span>
          </button>
        </div>
      ) : recordings.length === 0 ? (
        /* Empty state */
        <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-white/10 bg-[#0E1016] px-6 py-16 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-[#151821]">
            <Film className="h-6 w-6 text-[#98A0AD]" strokeWidth={1.65} />
          </div>
          <h2 className="mt-4 text-base font-semibold text-[#F4F5F7]">
            {t.recordings.emptyTitle}
          </h2>
          <p className="mt-2 max-w-sm text-balance text-sm leading-relaxed text-[#98A0AD]">
            {t.recordings.emptyBody}
          </p>
          <button
            type="button"
            onClick={onGoToRecord}
            className="mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/14 bg-[#151821] px-5 text-xs font-semibold text-[#F4F5F7] transition-colors hover:bg-white/10"
          >
            <CircleDot className="h-3.5 w-3.5 text-[#E5484D]" strokeWidth={2} />
            <span>{t.actions.startFirstRecording}</span>
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {loadError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5484D]/30 bg-[#E5484D]/10 px-4 py-3 text-xs text-[#F4F5F7]"
            >
              <span>{loadError}</span>
              <button
                type="button"
                onClick={onRetryLoad}
                className="min-h-[36px] rounded-lg bg-white/10 px-3 font-medium hover:bg-white/16"
              >
                {t.actions.retry}
              </button>
            </div>
          )}

          <div className="flex gap-2">
            <input
              type="search"
              dir="auto"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.recordings.searchLabel}
              aria-label={t.recordings.searchLabel}
              className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-white/10 bg-[#0E1016] px-3.5 text-sm text-[#F4F5F7] placeholder:text-[#98A0AD]"
            />
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as RecordingSort)}
              aria-label={t.recordings.sortLabel}
              className="min-h-[44px] rounded-xl border border-white/10 bg-[#0E1016] px-3 text-xs font-medium text-[#F4F5F7]"
            >
              <option value="newest">{t.recordings.sortNewest}</option>
              <option value="oldest">{t.recordings.sortOldest}</option>
              <option value="largest">{t.recordings.sortLargest}</option>
              <option value="name">{t.recordings.sortName}</option>
            </select>
          </div>

          {recordings.length > 1 && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#98A0AD]">
              {selectedIds === null ? (
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="min-h-[44px] rounded-xl border border-white/10 bg-[#0E1016] px-4 font-medium text-[#F4F5F7]"
                >
                  {t.actions.select}
                </button>
              ) : confirmDeleteMany ? (
                <>
                  <p role="alert" className="w-full text-[#F4F5F7]">
                    {t.recordings.deleteManyConfirm} <span dir="ltr">({selected.length})</span>
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      runForSelection((items) => onDeleteMany(items.map((item) => item.id)))
                    }
                    className="min-h-[44px] rounded-xl bg-[#E5484D] px-4 font-semibold text-white"
                  >
                    {t.actions.delete}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteMany(false)}
                    className="min-h-[44px] rounded-xl px-4 font-medium text-[#F4F5F7]"
                  >
                    {t.actions.cancel}
                  </button>
                </>
              ) : (
                <>
                  <p role="status" className="w-full">
                    {t.recordings.selectHint} <span dir="ltr">({selected.length})</span>
                  </p>
                  <button
                    type="button"
                    disabled={selected.length === 0}
                    onClick={() => runForSelection(onShareMany)}
                    className="min-h-[44px] rounded-xl bg-[#F4F5F7] px-4 font-semibold text-[#06070B] disabled:opacity-50"
                  >
                    {t.actions.share}
                  </button>
                  {onMerge && (
                    <button
                      type="button"
                      disabled={selected.length < 2}
                      onClick={() =>
                        runForSelection((items) =>
                          onMerge({
                            ids: items.map((item) => item.id),
                            title: `${items[0].title} +${items.length - 1}`,
                          }),
                        )
                      }
                      className="min-h-[44px] rounded-xl bg-[#E5A93C] px-4 font-semibold text-[#06070B] disabled:opacity-50"
                    >
                      {t.actions.merge}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={selected.length === 0}
                    onClick={() => setConfirmDeleteMany(true)}
                    className="min-h-[44px] rounded-xl border border-[#E5484D]/40 px-4 font-semibold text-[#E5484D] disabled:opacity-50"
                  >
                    {t.actions.delete}
                  </button>
                  <button
                    type="button"
                    onClick={endSelection}
                    className="min-h-[44px] rounded-xl px-4 font-medium text-[#F4F5F7]"
                  >
                    {t.actions.cancel}
                  </button>
                </>
              )}
            </div>
          )}

          {visibleRecordings.length === 0 && (
            <p role="status" className="py-10 text-center text-sm text-[#98A0AD]">
              {t.recordings.noMatches}
            </p>
          )}

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            {visibleRecordings.map((item) => {
              const isConfirming = confirmDeleteId === item.id;
              const dateLabel = formatRecordingDate(item.createdAt, locale);
              return (
                <article
                  key={item.id}
                  className="flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0E1016]"
                >
                  {/* Thumbnail frame */}
                  <button
                    type="button"
                    onClick={() => (selectedIds ? toggleSelected(item.id) : onPlay(item))}
                    aria-pressed={selectedIds ? selectedIds.includes(item.id) : undefined}
                    aria-label={`${selectedIds ? t.actions.select : t.actions.play} ${item.title}`}
                    className="group relative aspect-video w-full overflow-hidden bg-[#06070B]"
                  >
                    {item.thumbnailDataUrl ? (
                      <img
                        src={item.thumbnailDataUrl}
                        alt={item.title}
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[#98A0AD]">
                        <Film className="h-8 w-8" strokeWidth={1.4} />
                      </div>
                    )}
                    <div className="absolute inset-0 flex items-center justify-center bg-black/25 transition-colors group-hover:bg-black/40">
                      <span className="flex h-12 w-12 items-center justify-center rounded-full border border-white/25 bg-[#06070B]/85 text-[#F4F5F7]">
                        {selectedIds ? (
                          <span className="font-mono text-lg">
                            {selectedIds.includes(item.id) ? selectedIds.indexOf(item.id) + 1 : '+'}
                          </span>
                        ) : (
                          <Play className="h-4 w-4 ms-0.5" strokeWidth={2.1} />
                        )}
                      </span>
                    </div>
                    <span
                      dir="ltr"
                      className="absolute bottom-2.5 end-2.5 rounded-md bg-[#06070B]/88 px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-[#F4F5F7] ring-1 ring-white/10"
                    >
                      {formatDuration(item.durationMs)}
                    </span>
                  </button>

                  <div className="flex flex-1 flex-col p-4">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="truncate text-sm font-semibold text-[#F4F5F7]">
                        {item.title}
                      </h2>
                      {item.savedToGallery && (
                        <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-[#34D399]">
                          <Images className="h-3 w-3" strokeWidth={2} />
                          {t.recordings.inGallery}
                        </span>
                      )}
                    </div>

                    {dateLabel && (
                      <p className="mt-1 text-xs text-[#98A0AD]">{dateLabel}</p>
                    )}

                    <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#98A0AD]">
                      <span dir="ltr" className="font-mono tabular-nums text-[#F4F5F7]/90">
                        {item.width}×{item.height}
                      </span>
                      <span aria-hidden="true" className="text-white/25">
                        ·
                      </span>
                      <span dir="ltr" className="font-mono tabular-nums">
                        {formatBytes(item.sizeBytes)}
                      </span>
                      <span aria-hidden="true" className="text-white/25">
                        ·
                      </span>
                      <span>{audioText(item)}</span>
                      <span aria-hidden="true" className="text-white/25">
                        ·
                      </span>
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
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/10 bg-[#151821] px-3 text-xs font-medium text-[#F4F5F7] transition-colors hover:bg-white/12"
                        >
                          <Share2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                          <span>{t.actions.share}</span>
                        </button>
                        {!item.nativeUri && (
                          <button
                            type="button"
                            onClick={() => onDownload(item)}
                            aria-label={`${t.actions.download} ${item.title}`}
                            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-white/10 bg-[#151821] text-[#F4F5F7] transition-colors hover:bg-white/12"
                          >
                            <Download className="h-3.5 w-3.5" strokeWidth={1.8} />
                          </button>
                        )}
                        {onSaveToGallery && !item.savedToGallery && (
                          <button
                            type="button"
                            onClick={() => onSaveToGallery(item.id)}
                            aria-label={`${t.actions.saveToGallery} ${item.title}`}
                            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-white/10 bg-[#151821] text-[#F4F5F7] transition-colors hover:bg-white/12"
                          >
                            <Images className="h-3.5 w-3.5" strokeWidth={1.8} />
                          </button>
                        )}
                      </div>

                      {isConfirming ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[40px] rounded-lg px-2.5 text-xs text-[#98A0AD] hover:text-[#F4F5F7]"
                          >
                            {t.actions.cancel}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onDelete(item.id);
                              setConfirmDeleteId(null);
                            }}
                            className="min-h-[40px] rounded-lg bg-[#E5484D] px-3 text-xs font-semibold text-white hover:bg-[#d93d42]"
                          >
                            {t.actions.delete}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(item.id)}
                          aria-label={`${t.actions.delete} ${item.title}`}
                          className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-[#98A0AD] transition-colors hover:bg-[#E5484D]/12 hover:text-[#E5484D]"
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
        </div>
      )}

      <TrashPanel t={t} items={trash} onRestore={onRestore} onPurge={onPurge} />
    </main>
  );
}
