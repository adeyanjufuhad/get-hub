"use client";

export function OfflineRetryButton() {
  return (
    <button
      type="button"
      onClick={() => window.location.reload()}
      className="pressable inline-flex min-h-[44px] w-full items-center justify-center rounded-[12px] bg-[var(--ink-cta)] px-4 text-sm font-semibold text-[var(--ink-cta-text)] hover:opacity-90 cursor-pointer"
    >
      Try again
    </button>
  );
}
