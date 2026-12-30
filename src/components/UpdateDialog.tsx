import { ArrowDownToLine } from 'lucide-react';
import type { AppUpdate } from '../recorder/appUpdate';
import { formatBytes } from '../recorder/config';
import type { TranslationDictionary } from '../i18n/translations';

interface UpdateDialogProps {
  t: TranslationDictionary;
  update: AppUpdate;
  /** Null until the download starts. */
  percent: number | null;
  onUpdate: () => void;
  onLater: () => void;
}

export function UpdateDialog({ t, update, percent, onUpdate, onLater }: UpdateDialogProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="update-title"
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/80 p-4 sm:items-center"
    >
      <div className="w-full max-w-md rounded-2xl border border-white/14 bg-[#0E1016] p-5 text-[#F4F5F7]">
        <ArrowDownToLine className="h-6 w-6 text-[#E5A93C]" strokeWidth={1.75} />
        <h2 id="update-title" className="mt-3 text-lg font-semibold">
          {t.update.title} <span dir="ltr">{update.version}</span>
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[#98A0AD]">
          {t.update.body} <span dir="ltr">({formatBytes(update.sizeBytes)})</span>
        </p>
        {percent !== null && (
          <div className="mt-4" role="status">
            <progress className="h-2 w-full accent-[#E5A93C]" max={100} value={percent} />
            <p className="mt-1 text-xs text-[#98A0AD]">
              {t.update.downloading} <span dir="ltr">{percent}%</span>
            </p>
          </div>
        )}
        <div className="mt-5 flex gap-2">
          <button
            type="button"
            autoFocus
            disabled={percent !== null}
            onClick={onUpdate}
            className="min-h-[44px] flex-1 rounded-xl bg-[#E5A93C] px-4 text-sm font-semibold text-[#06070B] disabled:opacity-50"
          >
            {t.update.now}
          </button>
          <button
            type="button"
            disabled={percent !== null}
            onClick={onLater}
            className="min-h-[44px] rounded-xl border border-white/14 px-5 text-sm font-medium disabled:opacity-50"
          >
            {t.update.later}
          </button>
        </div>
      </div>
    </div>
  );
}
