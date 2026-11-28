import type { Metadata } from "next";
import { OfflineRetryButton } from "@/components/pwa/offline-retry-button";

export const metadata: Metadata = { title: "Offline" };

// Shown by the service worker when a page isn't cached and there's no connection.
export default function OfflinePage() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[var(--bg-canvas)] px-4 text-center">
      <div className="w-full max-w-sm rounded-[28px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:rounded-[32px] sm:p-5">
        <p className="font-mono text-xs font-bold text-[var(--accent)]">OFFLINE</p>
        <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
          You&apos;re not connected
        </h1>
        <p className="mt-2 text-sm text-[var(--text-secondary)] text-pretty">
          This page hasn&apos;t been saved on your phone yet. Pages you&apos;ve opened before still work.
          Check your data or Wi-Fi and try again.
        </p>
        <div className="mt-5">
          <OfflineRetryButton />
        </div>
      </div>
    </div>
  );
}
