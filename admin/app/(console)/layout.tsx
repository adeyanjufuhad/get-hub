"use client";

import { ShieldAlert } from "lucide-react";
import { useSession } from "@/components/providers";
import { Shell } from "@/components/shell";

export default function ConsoleLayout({ children }: { children: React.ReactNode }) {
  const { user, loading, signOut } = useSession();

  if (loading || !user) {
    return (
      <div className="flex min-h-dvh items-center justify-center" aria-busy="true">
        <span className="h-6 w-6 animate-spin rounded-full border-2 border-[var(--border-strong)] border-t-[var(--accent)]" />
        <span className="sr-only">Loading</span>
      </div>
    );
  }

  if (user.role !== "admin") {
    return (
      <div className="flex min-h-dvh items-center justify-center px-4">
        <div className="w-full max-w-sm rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 text-center">
          <ShieldAlert className="mx-auto h-6 w-6 text-[var(--danger)]" aria-hidden="true" />
          <h1 className="mt-3 text-lg font-extrabold tracking-tight">Admins only</h1>
          <p className="mt-1.5 text-sm text-[var(--text-secondary)]">
            {user.email} is a student account. Sign in with an admin account to see analytics.
          </p>
          <button
            type="button"
            onClick={signOut}
            className="pressable mt-5 min-h-[44px] w-full cursor-pointer rounded-[12px] bg-[var(--ink-cta)] text-sm font-semibold text-[var(--ink-cta-text)] hover:opacity-90"
          >
            Use another account
          </button>
        </div>
      </div>
    );
  }

  return <Shell>{children}</Shell>;
}
