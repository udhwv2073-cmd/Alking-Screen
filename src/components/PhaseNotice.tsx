interface PhaseNoticeProps {
  message: string | null;
}

export function PhaseNotice({ message }: PhaseNoticeProps) {
  if (!message) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="animate-subtle-in pointer-events-none fixed inset-x-4 top-16 z-40 mx-auto max-w-sm rounded-xl border border-white/15 bg-[#151821]/95 px-4 py-2.5 text-center text-xs font-medium text-[#F4F5F7] backdrop-blur-md"
    >
      {message}
    </div>
  );
}
