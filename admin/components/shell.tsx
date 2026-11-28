"use client";

import { ClipboardCheck, Download, ExternalLink, LayoutDashboard, LogOut, Moon, Radio, Sun, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { useSession } from "@/components/providers";
import { Avatar } from "@/components/ui";
import { cn } from "@/lib/format";

const NAV = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/online", label: "Online now", icon: Radio },
  { href: "/users", label: "Users", icon: Users },
  { href: "/tests", label: "Tests", icon: ClipboardCheck },
];

const STUDENT_SITE = process.env.NEXT_PUBLIC_STUDENT_SITE_URL || "https://get-hub-lyart.vercel.app";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function isActive(href: string, pathname: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

function Logo({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn("inline-block h-4 w-[33px] shrink-0 bg-current", className)}
      style={{ WebkitMask: 'url("/logo-get.svg") center / contain no-repeat', mask: 'url("/logo-get.svg") center / contain no-repeat' }}
    />
  );
}

/** Install button: shown only when the browser offers to install the console. */
function useInstall() {
  const [evt, setEvt] = useState<BeforeInstallPromptEvent | null>(null);
  useEffect(() => {
    const on = (e: Event) => {
      e.preventDefault();
      setEvt(e as BeforeInstallPromptEvent);
    };
    const done = () => setEvt(null);
    window.addEventListener("beforeinstallprompt", on);
    window.addEventListener("appinstalled", done);
    return () => {
      window.removeEventListener("beforeinstallprompt", on);
      window.removeEventListener("appinstalled", done);
    };
  }, []);
  if (!evt) return null;
  return async () => {
    await evt.prompt();
    await evt.userChoice;
    setEvt(null);
  };
}

function ThemeButton({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const dark = mounted && resolvedTheme === "dark";
  return (
    <button
      type="button"
      onClick={() => setTheme(dark ? "light" : "dark")}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      title={dark ? "Light mode" : "Dark mode"}
      className={cn(
        "pressable flex h-9 w-9 cursor-pointer items-center justify-center rounded-[10px] text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]",
        className
      )}
    >
      {dark ? <Sun className="h-4 w-4" aria-hidden="true" /> : <Moon className="h-4 w-4" aria-hidden="true" />}
    </button>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, signOut } = useSession();
  const install = useInstall();

  return (
    <div className="min-h-dvh bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[232px] flex-col justify-between border-r border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-4 lg:flex">
        <div>
          <Link href="/" className="flex items-center gap-2.5 rounded-[12px] px-2 py-1.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[var(--ink-cta)] text-[var(--ink-cta-text)]">
              <Logo className="h-3 w-6" />
            </span>
            <span className="min-w-0">
              <span translate="no" className="block text-sm font-extrabold tracking-tight">
                GET Hub
              </span>
              <span className="block font-mono text-[10px] font-medium uppercase tracking-wider text-[var(--accent)]">Admin console</span>
            </span>
          </Link>

          <nav className="mt-6 flex flex-col gap-1" aria-label="Admin navigation">
            {NAV.map(({ href, label, icon: Icon }) => {
              const active = isActive(href, pathname);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "pressable flex h-10 items-center gap-3 rounded-[12px] px-3 text-sm font-semibold",
                    active
                      ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  {label}
                </Link>
              );
            })}
            <a
              href={`${STUDENT_SITE}/admin`}
              target="_blank"
              rel="noreferrer"
              className="pressable flex h-10 items-center gap-3 rounded-[12px] px-3 text-sm font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              Question bank
            </a>
          </nav>
        </div>

        <div className="flex flex-col gap-2">
          {install && (
            <button
              type="button"
              onClick={install}
              className="pressable flex h-10 cursor-pointer items-center gap-3 rounded-[12px] border border-[var(--border-hairline)] px-3 text-sm font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Install app
            </button>
          )}
          {user && (
            <div className="flex items-center gap-2 rounded-[14px] border border-[var(--border-hairline)] p-2">
              <Avatar name={user.full_name} color={user.avatar_color} url={user.avatar_url} className="h-8 w-8" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold">{user.full_name}</p>
                <p className="truncate text-[11px] text-[var(--text-muted)]">{user.email}</p>
              </div>
              <ThemeButton />
              <button
                type="button"
                onClick={signOut}
                aria-label="Sign out"
                title="Sign out"
                className="pressable flex h-9 w-9 cursor-pointer items-center justify-center rounded-[10px] text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile / tablet top bar */}
      <header className="safe-top sticky top-0 z-20 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]/90 backdrop-blur-md lg:hidden">
        <div className="flex h-14 items-center justify-between gap-2 px-4">
          <Link href="/" className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-[9px] bg-[var(--ink-cta)] text-[var(--ink-cta-text)]">
              <Logo className="h-2.5 w-5" />
            </span>
            <span className="text-sm font-extrabold tracking-tight">
              <span translate="no">GET Hub</span> <span className="font-medium text-[var(--text-muted)]">Admin</span>
            </span>
          </Link>
          <div className="flex items-center gap-1">
            {install && (
              <button
                type="button"
                onClick={install}
                aria-label="Install app"
                className="pressable flex h-9 w-9 cursor-pointer items-center justify-center rounded-[10px] text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
            <ThemeButton />
            <button
              type="button"
              onClick={signOut}
              aria-label="Sign out"
              className="pressable flex h-9 w-9 cursor-pointer items-center justify-center rounded-[10px] text-[var(--text-muted)] hover:bg-[var(--bg-subtle)]"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1240px] px-4 pb-28 pt-5 sm:px-6 lg:pb-12 lg:pl-[calc(232px+2rem)] lg:pr-8 lg:pt-8">
        {children}
      </main>

      {/* Mobile bottom navigation */}
      <nav
        aria-label="Admin navigation"
        className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 backdrop-blur-md lg:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-4">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = isActive(href, pathname);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-[58px] flex-col items-center justify-center gap-1 text-[11px] font-semibold",
                  active ? "text-[var(--accent)]" : "text-[var(--text-muted)]"
                )}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                {label === "Online now" ? "Online" : label}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
