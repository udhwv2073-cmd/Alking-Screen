import type { EditProgress } from '../recorder/types';
import type { TranslationDictionary } from '../i18n/translations';

/** Stays visible on every tab, because the work goes on while the user does something else. */
export function EditProgressBar({
  t,
  progress,
  onCancel,
}: {
  t: TranslationDictionary;
  progress: EditProgress;
  onCancel: () => void;
}) {
  return (
    <div className="fixed inset-x-4 bottom-24 z-50 mx-auto max-w-md rounded-xl border border-white/15 bg-[#151821] p-4 text-[#F4F5F7]">
      <div className="flex items-center justify-between gap-3">
        <p role="status" className="min-w-0 text-xs leading-relaxed">
          {progress.kind === 'captions' ? t.tools.listening : t.tools.processing}{' '}
          <span dir="ltr" className="font-mono tabular-nums">
            {progress.percent}%
          </span>
        </p>
        <button
          type="button"
          onClick={onCancel}
          className="min-h-[44px] shrink-0 rounded-xl border border-white/14 px-4 text-xs font-medium"
        >
          {t.actions.cancel}
        </button>
      </div>
      <progress className="mt-2 h-2 w-full accent-[#E5A93C]" max={100} value={progress.percent} />
    </div>
  );
}
