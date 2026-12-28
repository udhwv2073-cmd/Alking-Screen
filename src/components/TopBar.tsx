import { LOCALES, type Locale, type TranslationDictionary } from '../i18n/translations';

interface TopBarProps {
  t: TranslationDictionary;
  locale: Locale;
  onChangeLocale: (next: Locale) => void;
}

export function TopBar({ t, locale, onChangeLocale }: TopBarProps) {
  return (
    <header className="fixed inset-x-0 top-0 z-30 border-b border-white/10 bg-[#06070B]/92 backdrop-blur-md pt-safe px-safe">
      <div className="mx-auto flex h-11 max-w-5xl items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/14 bg-[#0E1016]"
          >
            <span className="h-2.5 w-2.5 rounded-[3px] bg-[#E5484D]" />
          </span>
          <div className="flex items-baseline gap-1.5 whitespace-nowrap">
            <span className="text-base font-semibold tracking-tight text-[#F4F5F7]">
              {t.brand}
            </span>
            <span className="text-xs font-medium text-[#98A0AD]">
              {t.brandTag}
            </span>
          </div>
        </div>

        <div
          role="group"
          aria-label={t.actions.language}
          className="flex shrink-0 items-center gap-0.5 rounded-lg border border-white/10 bg-[#0E1016] p-0.5"
        >
          {LOCALES.map((item) => {
            const active = item.code === locale;
            return (
              <button
                key={item.code}
                type="button"
                onClick={() => onChangeLocale(item.code)}
                aria-pressed={active}
                aria-label={item.nativeName}
                className={`min-h-[32px] min-w-[36px] rounded-md px-2 text-xs font-semibold transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5A93C] ${
                  active
                    ? 'bg-[#F4F5F7] text-[#06070B]'
                    : 'text-[#98A0AD] hover:text-[#F4F5F7]'
                }`}
              >
                {item.shortLabel}
              </button>
            );
          })}
        </div>
      </div>
    </header>
  );
}
