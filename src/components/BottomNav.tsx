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
    count?: number;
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
      count: recordingsCount > 0 ? recordingsCount : undefined,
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
      className="fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-[#06070B]/94 backdrop-blur-md pb-safe px-safe"
    >
      <div className="mx-auto grid h-14 max-w-md grid-cols-3 items-stretch">
        {items.map((item) => {
          const Icon = item.icon;
          const active = item.key === activeTab;
          const showLiveCapture = item.key === 'record' && isRecording;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onSelectTab(item.key)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex min-h-[48px] flex-col items-center justify-center gap-1 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-[#E5A93C] ${
                active ? 'text-[#E5A93C]' : 'text-[#98A0AD] hover:text-[#F4F5F7]'
              }`}
            >
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 h-[2px] w-10 rounded-full bg-[#E5A93C]"
                />
              )}
              <span className="relative flex items-center justify-center gap-1">
                <Icon
                  className={`h-[19px] w-[19px] shrink-0 ${
                    showLiveCapture ? 'text-[#E5484D]' : ''
                  }`}
                  strokeWidth={active ? 2.1 : 1.75}
                />
                {item.count !== undefined && (
                  <span
                    dir="ltr"
                    className={`font-mono text-[11px] font-medium tabular-nums ${
                      active ? 'text-[#E5A93C]' : 'text-[#98A0AD]'
                    }`}
                  >
                    {item.count}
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
