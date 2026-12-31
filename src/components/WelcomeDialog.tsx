import { useState } from 'react';
import { Images, MousePointerClick, ShieldCheck } from 'lucide-react';
import type { TranslationDictionary } from '../i18n/translations';

const SEEN_KEY = 'alking_welcome_seen';

export function shouldShowWelcome(): boolean {
  try {
    return window.localStorage.getItem(SEEN_KEY) === null;
  } catch {
    // Without storage it would come back on every start.
    return false;
  }
}

export function markWelcomeSeen() {
  try {
    window.localStorage.setItem(SEEN_KEY, '1');
  } catch {
    // Ignore storage access errors.
  }
}

export function WelcomeDialog({
  t,
  isAndroidApp,
  onClose,
}: {
  t: TranslationDictionary;
  isAndroidApp: boolean;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(0);
  const steps = [
    { icon: ShieldCheck, title: t.welcome.consentTitle, body: t.welcome.consentBody },
    {
      icon: Images,
      title: t.welcome.savedTitle,
      body: isAndroidApp ? t.welcome.savedBodyAndroid : t.welcome.savedBodyWeb,
    },
    ...(isAndroidApp
      ? [{ icon: MousePointerClick, title: t.welcome.panelTitle, body: t.welcome.panelBody }]
      : []),
  ];
  const step = steps[index];
  const isLast = index === steps.length - 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-title"
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/80 p-4 sm:items-center"
    >
      <div className="w-full max-w-md rounded-2xl border border-white/14 bg-[#0E1016] p-6 text-[#F4F5F7]">
        <div className="flex items-baseline justify-between gap-4">
          <p className="text-xs text-[#98A0AD]">{t.welcome.title}</p>
          <p dir="ltr" className="font-mono text-xs tabular-nums text-[#98A0AD]">
            {index + 1} / {steps.length}
          </p>
        </div>
        <div aria-live="polite" className="min-h-[13rem]">
          <step.icon className="mt-5 h-8 w-8 text-[#E5A93C]" strokeWidth={1.6} />
          <h2 id="welcome-title" className="mt-4 text-xl font-semibold">
            {step.title}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#98A0AD]">{step.body}</p>
        </div>
        <button
          type="button"
          autoFocus
          onClick={() => (isLast ? onClose() : setIndex(index + 1))}
          className="mt-4 min-h-[48px] w-full rounded-xl bg-[#E5A93C] px-4 text-sm font-semibold text-[#06070B]"
        >
          {isLast ? t.welcome.done : t.welcome.next}
        </button>
      </div>
    </div>
  );
}
