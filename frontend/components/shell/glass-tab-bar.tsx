"use client";

import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";

export interface GlassTab {
  href: string;
  label: string;
  icon: LucideIcon;
}

/**
 * Lightweight, low-end-device-friendly floating bottom tab bar.
 *
 * Uses a solid warm-surface pill with pure GPU transform sliding (zero SVG
 * displacement filters, zero backdrop-blur passes, zero ResizeObserver reflows,
 * and zero pointer-capture drag hijacking) so taps register instantaneously on
 * budget Android phones and scrolling stays locked at 60fps.
 */
export function GlassTabBar({ tabs, activeIndex }: { tabs: GlassTab[]; activeIndex: number }) {
  const router = useRouter();
  const tabRefs = useRef<(HTMLAnchorElement | null)[]>([]);
  const [pending, setPending] = useState<number | null>(null);

  // Clear optimistic tab highlight once the route settles.
  useEffect(() => {
    setPending(null);
  }, [activeIndex]);

  // Warm the main tab routes once idle so switching tabs feels instant.
  useEffect(() => {
    const prefetchAll = () => {
      for (const tab of tabs) {
        router.prefetch(tab.href);
      }
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(prefetchAll, { timeout: 1500 });
      return () => w.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(prefetchAll, 400);
    return () => window.clearTimeout(timer);
  }, [router, tabs]);

  const shownIndex = pending ?? activeIndex;
  const hasActive = shownIndex >= 0 && shownIndex < tabs.length;

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const current = tabRefs.current.findIndex((el) => el === document.activeElement);
    if (current < 0) return;
    e.preventDefault();
    const next = (current + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
    tabRefs.current[next]?.focus();
  }

  return (
    <div
      onKeyDown={onKeyDown}
      className={cn(
        "relative flex h-[60px] w-full select-none items-stretch rounded-full p-1",
        "border border-[var(--border-hairline)] bg-[var(--bg-surface)]/95",
        "shadow-[0_8px_24px_-8px_rgba(20,20,19,0.22)] dark:shadow-[0_10px_28px_-8px_rgba(0,0,0,0.65)]",
        "[-webkit-tap-highlight-color:transparent]"
      )}
    >
      {/* Pure-transform active pill: zero layout reads, zero backdrop-filter */}
      {hasActive && tabs.length > 0 && (
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-y-1 left-1 rounded-full",
            "bg-[var(--accent-soft)] ring-1 ring-inset ring-[var(--accent-border)]/50",
            "transition-transform duration-200 ease-[var(--ease-out)] motion-reduce:transition-none"
          )}
          style={{
            width: `calc((100% - 8px) / ${tabs.length})`,
            transform: `translate3d(${shownIndex * 100}%, 0, 0)`,
          }}
        />
      )}

      {tabs.map((tab, i) => {
        const Icon = tab.icon;
        const lit = shownIndex === i;
        return (
          <Link
            key={tab.href}
            ref={(el) => {
              tabRefs.current[i] = el;
            }}
            href={tab.href}
            prefetch
            draggable={false}
            aria-current={i === activeIndex ? "page" : undefined}
            onClick={() => {
              if (i !== activeIndex) setPending(i);
            }}
            className={cn(
              "relative z-[1] flex min-h-[52px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-semibold tracking-tight outline-none transition-colors duration-150 active:scale-[0.96]",
              "focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-inset",
              lit ? "text-[var(--accent)]" : "text-[var(--text-muted)]"
            )}
          >
            <Icon className="h-[20px] w-[20px] shrink-0" strokeWidth={lit ? 2.4 : 2} aria-hidden="true" />
            <span className="truncate leading-none">{tab.label}</span>
          </Link>
        );
      })}
    </div>
  );
}
