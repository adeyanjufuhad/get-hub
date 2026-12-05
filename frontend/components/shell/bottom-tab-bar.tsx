"use client";

import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";

export interface BottomTab {
  href: string;
  label: string;
  icon: LucideIcon;
}

/** Pixels the finger must travel before a press turns into a drag. */
const DRAG_THRESHOLD = 6;
/** Inner padding of the pill (matches p-1.5). */
const PAD = 6;

/**
 * Phone tab bar: a floating frosted-glass pill. Tap a tab, or press anywhere on the pill
 * and slide the highlight across the tabs; it snaps to the nearest tab on release.
 *
 * Kept cheap so scrolling stays smooth on low-end phones: the frost is one CSS backdrop
 * blur (see .tab-pill in globals.css), tabs are equal width so nothing is measured, and
 * while dragging the highlight is moved directly on the element instead of re-rendering
 * on every finger movement.
 */
export function BottomTabBar({ tabs, activeIndex }: { tabs: BottomTab[]; activeIndex: number }) {
  const router = useRouter();
  const trackRef = useRef<HTMLDivElement>(null);
  const lensRef = useRef<HTMLSpanElement>(null);
  const drag = useRef<{ id: number; startX: number; moved: boolean; index: number; from: number } | null>(null);
  const suppressClick = useRef(false);
  const [pending, setPending] = useState<number | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);

  // Once navigation lands, the real active index takes over again.
  useEffect(() => setPending(null), [activeIndex]);

  const hrefKey = tabs.map((t) => t.href).join("|");

  // Warm the tab routes once the phone is idle, so switching tabs feels instant.
  useEffect(() => {
    const prefetchAll = () => {
      for (const href of hrefKey.split("|")) router.prefetch(href);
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
  }, [router, hrefKey]);

  const shownIndex = pending ?? activeIndex;
  const count = tabs.length;

  /** Finger position along the tabs: x inside the padding, and the tab under it. */
  function locate(clientX: number) {
    const track = trackRef.current!;
    const rect = track.getBoundingClientRect();
    const inner = rect.width - PAD * 2;
    const tabW = inner / count;
    const x = Math.min(inner - tabW / 2, Math.max(tabW / 2, clientX - rect.left - PAD));
    return { x, tabW, index: Math.min(count - 1, Math.max(0, Math.floor(x / tabW))) };
  }

  function onPointerDown(e: React.PointerEvent) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    suppressClick.current = false;
    drag.current = { id: e.pointerId, startX: e.clientX, moved: false, index: shownIndex, from: shownIndex };
  }

  function onPointerMove(e: React.PointerEvent) {
    const d = drag.current;
    const lens = lensRef.current;
    if (!d || d.id !== e.pointerId || !lens) return;
    if (!d.moved) {
      if (Math.abs(e.clientX - d.startX) < DRAG_THRESHOLD) return;
      d.moved = true;
      trackRef.current?.setPointerCapture(e.pointerId);
      lens.dataset.dragging = "true";
    }
    const { x, tabW, index } = locate(e.clientX);
    // The highlight rests at tab `from` (its translate); move it by the difference.
    lens.style.transform = `translateX(${x - tabW / 2 - d.from * tabW}px) scale(1.06)`;
    if (index !== d.index) {
      d.index = index;
      setDragIndex(index);
    }
  }

  function endDrag(e: React.PointerEvent, cancelled = false) {
    const d = drag.current;
    drag.current = null;
    if (!d || d.id !== e.pointerId || !d.moved) return;
    // A finished drag's pointerup would otherwise also click the tab under the finger.
    suppressClick.current = !cancelled;
    const lens = lensRef.current;
    if (lens) {
      delete lens.dataset.dragging;
      lens.style.transform = "";
    }
    setDragIndex(null);
    const target = cancelled ? shownIndex : d.index;
    if (target !== activeIndex && tabs[target]) {
      setPending(target);
      router.push(tabs[target].href);
    }
  }

  function onClickCapture(e: React.MouseEvent) {
    if (suppressClick.current) {
      suppressClick.current = false;
      e.preventDefault();
      e.stopPropagation();
    }
  }

  const litIndex = dragIndex ?? shownIndex;

  return (
    <div
      ref={trackRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => endDrag(e)}
      onPointerCancel={(e) => endDrag(e, true)}
      onClickCapture={onClickCapture}
      className="tab-pill translucent-chrome relative flex h-16 touch-none select-none items-stretch rounded-full p-1.5 [-webkit-tap-highlight-color:transparent]"
    >
      {/* Sliding highlight behind the current tab. */}
      {shownIndex >= 0 && (
        <span
          ref={lensRef}
          aria-hidden="true"
          className="tab-pill-active tab-pill-lens pointer-events-none absolute inset-y-1.5 left-1.5 rounded-full"
          style={{
            width: `calc((100% - ${PAD * 2}px) / ${count})`,
            translate: `${shownIndex * 100}% 0`,
          }}
        />
      )}

      {tabs.map((tab, i) => {
        const Icon = tab.icon;
        const lit = i === litIndex;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            draggable={false}
            aria-current={i === activeIndex ? "page" : undefined}
            onClick={() => i !== activeIndex && setPending(i)}
            className={cn(
              "relative z-[1] flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-semibold outline-none",
              "focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--accent)]",
              lit ? "text-[var(--accent)]" : "text-[var(--text-primary)]/75"
            )}
          >
            <Icon className="h-[22px] w-[22px] shrink-0" strokeWidth={lit ? 2.4 : 2} aria-hidden="true" />
            <span className="truncate">{tab.label}</span>
          </Link>
        );
      })}
    </div>
  );
}
