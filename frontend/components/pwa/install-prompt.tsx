"use client";

import { Download, Share, SquarePlus, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { BrandLogo } from "@/components/ui/brand-logo";
import { cn } from "@/lib/cn";
import { APP_NAME } from "@/lib/config";
import { isInstalledApp } from "@/lib/pwa";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "gethub:install-dismissed-at";
const SNOOZE_MS = 14 * 24 * 60 * 60 * 1000;
// Don't interrupt a timed test, practice session or sign-in.
const QUIET_PREFIXES = ["/mock-exams/", "/practice/", "/login", "/signup", "/offline"];
// Pages inside the app shell have a floating tab bar on phones; sit above it there.
const SHELL_PREFIXES = ["/dashboard", "/courses", "/tests", "/progress", "/profile", "/library", "/admin"];

function recentlyDismissed(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) || 0);
    return Date.now() - at < SNOOZE_MS;
  } catch {
    return false;
  }
}

function isIosSafari(): boolean {
  const ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
  return ios && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
}

/**
 * A small card offering to install GET Hub on the device. Chrome, Edge and Android get
 * the native install dialog; iPhone and iPad Safari get the Share → Add to Home Screen
 * steps, since Safari has no install prompt.
 */
export function InstallPrompt() {
  const pathname = usePathname();
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    if (isInstalledApp() || recentlyDismissed()) return;

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
      setHidden(false);
    };
    const onInstalled = () => {
      setDeferred(null);
      setHidden(true);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);

    let timer: number | undefined;
    if (isIosSafari()) {
      setIos(true);
      timer = window.setTimeout(() => setHidden(false), 4000);
    }
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  if (hidden || (!deferred && !ios)) return null;
  if (QUIET_PREFIXES.some((p) => pathname?.startsWith(p))) return null;

  function dismiss() {
    setHidden(true);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // ignore
    }
  }

  async function install() {
    if (!deferred) return;
    await deferred.prompt();
    const { outcome } = await deferred.userChoice;
    setDeferred(null);
    if (outcome === "accepted") setHidden(true);
    else dismiss();
  }

  const inShell = SHELL_PREFIXES.some((p) => pathname?.startsWith(p));

  return (
    <div
      role="dialog"
      aria-label={`Install ${APP_NAME}`}
      className={cn(
        "safe-bottom fixed inset-x-0 z-50 flex justify-center px-4 md:bottom-6 md:justify-end md:px-6",
        inShell ? "bottom-[92px]" : "bottom-4"
      )}
    >
      <div className="install-card w-full max-w-[400px] rounded-[20px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 shadow-[0_16px_40px_rgba(20,20,19,0.14)] dark:shadow-[0_16px_40px_rgba(0,0,0,0.5)]">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-[var(--accent)] text-[#FFF7ED]">
            <BrandLogo size="sm" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-[var(--text-primary)]">
              Install <span translate="no">{APP_NAME}</span>
            </p>
            {ios ? (
              <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                Tap <Share className="inline h-3.5 w-3.5 -translate-y-px" aria-label="Share" /> then{" "}
                <span className="whitespace-nowrap font-semibold">
                  <SquarePlus className="inline h-3.5 w-3.5 -translate-y-px" aria-hidden="true" /> Add to Home Screen
                </span>
                .
              </p>
            ) : (
              <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                Open it from your home screen like an app. Loads faster and works on weak data.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={dismiss}
            aria-label="Not now"
            className="pressable -mr-1 -mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        {!ios && (
          <button
            type="button"
            onClick={install}
            className="pressable mt-3 inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-[12px] bg-[var(--ink-cta)] text-sm font-semibold text-[var(--ink-cta-text)] hover:opacity-90 cursor-pointer"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Install app
          </button>
        )}
      </div>
    </div>
  );
}
