"use client";

import { Eye, EyeOff, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useSession } from "@/components/providers";
import { fieldClass } from "@/components/ui";
import { ApiError, api } from "@/lib/api";
import { cn } from "@/lib/format";

function safeNext(): string {
  if (typeof window === "undefined") return "/";
  const n = new URLSearchParams(window.location.search).get("next") || "/";
  return n.startsWith("/") && !n.startsWith("//") ? n : "/";
}

export default function LoginPage() {
  const router = useRouter();
  const { user, loading, setUser } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && user?.role === "admin") router.replace(safeNext());
  }, [loading, user, router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { user: u } = await api.login(email.trim(), password);
      if (u.role !== "admin") {
        await api.logout().catch(() => {});
        setError("That account isn't an admin. Ask the site owner to promote it.");
        return;
      }
      setUser(u);
      router.replace(safeNext());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't sign in. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-[380px]">
        <div className="mb-6 flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-[var(--ink-cta)] text-[var(--ink-cta-text)]">
            <span
              aria-hidden="true"
              className="inline-block h-3.5 w-7 bg-current"
              style={{ WebkitMask: 'url("/logo-get.svg") center / contain no-repeat', mask: 'url("/logo-get.svg") center / contain no-repeat' }}
            />
          </span>
          <div>
            <h1 className="text-lg font-extrabold tracking-tight">
              <span translate="no">GET Hub</span> Admin
            </h1>
            <p className="text-xs text-[var(--text-muted)]">Sign in with your admin account</p>
          </div>
        </div>

        <form onSubmit={submit} className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5">
          <label htmlFor="email" className="text-xs font-semibold text-[var(--text-secondary)]">
            Email
          </label>
          <input
            id="email"
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={cn(fieldClass, "mt-1.5 w-full")}
          />

          <label htmlFor="password" className="mt-4 block text-xs font-semibold text-[var(--text-secondary)]">
            Password
          </label>
          <div className="relative mt-1.5">
            <input
              id="password"
              type={show ? "text" : "password"}
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={cn(fieldClass, "w-full pr-11")}
            />
            <button
              type="button"
              onClick={() => setShow((s) => !s)}
              aria-label={show ? "Hide password" : "Show password"}
              className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[10px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              {show ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
            </button>
          </div>

          {error && (
            <p role="alert" className="mt-4 rounded-[12px] bg-[var(--danger-soft)] px-3 py-2 text-sm text-[var(--danger)]">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="pressable mt-5 flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-[12px] bg-[var(--ink-cta)] text-sm font-semibold text-[var(--ink-cta-text)] hover:opacity-90 disabled:opacity-60"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            Sign in
          </button>
        </form>
        <p className="mt-4 text-center text-xs text-[var(--text-muted)]">
          Signed up with Google? Give the account a password with{" "}
          <code className="font-mono">go run ./cmd/seed-admin -email … -password …</code>
        </p>
      </div>
    </div>
  );
}
