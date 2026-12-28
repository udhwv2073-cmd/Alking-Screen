import { LOCALES, type Locale, type TranslationDictionary } from '../i18n/translations';

interface TopBarProps {
  t: TranslationDictionary;
  locale: Locale;
  onChangeLocale: (next: Locale) => void;
}

export function TopBar({ t, locale, onChangeLocale }: TopBarProps) {
  return (
    <header className="fixed inset-x-0 top-0 z-30 border-b border-white/8 bg-[#050506]/85 backdrop-blur-md pt-safe px-safe">
      <div className="mx-auto flex h-12 max-w-5xl items-center justify-between gap-4">
        <span className="text-lg font-semibold tracking-tight text-[#F5F5F2] whitespace-nowrap shrink-0">
          {t.brand}
        </span>

        <div
          role="group"
          aria-label={t.actions.language}
          className="flex items-center gap-0.5 rounded-lg bg-[#0E0E11] p-1 ring-1 ring-white/10"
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
                className={`min-h-[32px] min-w-[36px] rounded-md px-2 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E5A93C] ${
                  active
                    ? 'bg-[#F5F5F2] text-[#050506]'
                    : 'text-[#9A9A96] hover:text-[#F5F5F2]'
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
