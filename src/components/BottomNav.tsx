import { CircleDot, Film, SlidersHorizontal } from 'lucide-react';
import type { TranslationDictionary } from '../i18n/translations';

export type AppTab = 'record' | 'recordings' | 'settings';

interface BottomNavProps {
  t: TranslationDictionary;
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  recordingsCount: number;
  isRecording: boolean;
}

export function BottomNav({
  t,
  activeTab,
  onSelectTab,
  recordingsCount,
  isRecording,
}: BottomNavProps) {
  const items: Array<{
    key: AppTab;
    label: string;
    icon: typeof CircleDot;
    badge?: string;
  }> = [
    {
      key: 'record',
      label: t.nav.record,
      icon: CircleDot,
    },
    {
      key: 'recordings',
      label: t.nav.recordings,
      icon: Film,
      badge: recordingsCount > 0 ? String(recordingsCount) : undefined,
    },
    {
      key: 'settings',
      label: t.nav.settings,
      icon: SlidersHorizontal,
    },
  ];

  return (
    <nav
      aria-label={t.nav.label}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-white/8 bg-[#050506]/92 backdrop-blur-md pb-safe px-safe"
    >
      <div className="mx-auto grid h-16 max-w-md grid-cols-3 items-center">
        {items.map((item) => {
          const Icon = item.icon;
          const active = item.key === activeTab;
          const showLiveDot = item.key === 'record' && isRecording;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onSelectTab(item.key)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex min-h-[48px] flex-col items-center justify-center gap-1 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-[#E5A93C] ${
                active ? 'text-[#E5A93C]' : 'text-[#9A9A96] hover:text-[#F5F5F2]'
              }`}
            >
              <span className="relative flex items-center justify-center">
                <Icon
                  className={`h-[20px] w-[20px] ${
                    showLiveDot ? 'text-[#E5484D]' : ''
                  }`}
                  strokeWidth={active ? 2 : 1.65}
                />
                {item.badge && (
                  <span
                    dir="ltr"
                    className="ms-1 font-mono text-[10px] font-medium tabular-nums text-[#9A9A96]"
                  >
                    {item.badge}
                  </span>
                )}
              </span>
              <span className="text-[11px] font-medium whitespace-nowrap">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
