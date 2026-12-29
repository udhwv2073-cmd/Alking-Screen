import { useState } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import { formatBytes, trashDaysLeft } from '../recorder/config';
import type { RecordingMetadata } from '../recorder/types';
import type { TranslationDictionary } from '../i18n/translations';

interface TrashPanelProps {
  t: TranslationDictionary;
  items: RecordingMetadata[];
  onRestore: (id: string) => void;
  onPurge: (id: string) => void;
}

export function TrashPanel({ t, items, onRestore, onPurge }: TrashPanelProps) {
  const [confirmId, setConfirmId] = useState<string | null>(null);
  if (items.length === 0) return null;

  return (
    <details className="mt-6 rounded-2xl border border-white/10 bg-[#0E1016] px-4 py-1">
      <summary className="flex min-h-[48px] cursor-pointer items-center gap-2 text-sm font-medium text-[#F4F5F7]">
        <Trash2 className="h-4 w-4 text-[#98A0AD]" strokeWidth={1.75} />
        {t.recordings.trashTitle} ({items.length})
      </summary>
      <p className="pb-2 text-xs leading-relaxed text-[#98A0AD]">{t.recordings.trashHint}</p>
      <ul className="divide-y divide-white/8">
        {items.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
            <div className="min-w-0">
              <p className="break-words text-sm text-[#F4F5F7]">{item.title}</p>
              <p className="mt-0.5 text-xs text-[#98A0AD]">
                <span dir="ltr">{formatBytes(item.sizeBytes)}</span> ·{' '}
                {trashDaysLeft(item.deletedAt ?? Date.now(), Date.now())} {t.recordings.daysLeft}
              </p>
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => onRestore(item.id)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/10 bg-[#151821] px-3 text-xs font-medium text-[#F4F5F7]"
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.8} />
                {t.actions.restore}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (confirmId === item.id) onPurge(item.id);
                  setConfirmId(confirmId === item.id ? null : item.id);
                }}
                className={`min-h-[40px] rounded-lg px-3 text-xs font-medium ${
                  confirmId === item.id ? 'bg-[#E5484D] text-white' : 'text-[#E5484D]'
                }`}
              >
                {confirmId === item.id ? t.actions.confirmDelete : t.actions.deleteForever}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </details>
  );
}
