interface PhaseNoticeProps {
  message: string | null;
}

export function PhaseNotice({ message }: PhaseNoticeProps) {
  if (!message) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="animate-subtle-in pointer-events-none fixed inset-x-4 top-20 z-40 mx-auto max-w-sm rounded-xl bg-[#0E0E11]/92 px-4 py-2.5 text-center text-xs font-medium text-[#F5F5F2] backdrop-blur-md ring-1 ring-white/15"
    >
      {message}
    </div>
  );
}
