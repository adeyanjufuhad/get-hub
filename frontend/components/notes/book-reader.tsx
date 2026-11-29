"use client";

import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  List,
  ScrollText,
  Type,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Drawer } from "vaul";
import { MathText } from "@/components/ui/math-text";
import { cn } from "@/lib/cn";

export interface BookHeading {
  id: string;
  text: string;
  level: number;
}

type ReaderMode = "book" | "scroll";

const MODE_KEY = "gethub:reader-mode";
const FONT_KEY = "gethub:book-font";
const PLACE_PREFIX = "gethub:book-place:";
const FONT_STEPS = [0.94, 1.02, 1.12] as const;
/** Phones and small tablets open notes as a book unless the student chose otherwise. */
const BOOK_DEFAULT_MAX_WIDTH = 767;
const SWIPE_MIN_PX = 48;
/** Length of one page-turn fold. */
const TURN_MS = 520;

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage blocked: the reader still works, it just won't remember.
  }
}

/** True when the touch began on something that scrolls sideways (wide equations, tables). */
function startsInHorizontalScroller(target: EventTarget | null, stopAt: HTMLElement): boolean {
  let el = target instanceof HTMLElement ? target : null;
  while (el && el !== stopAt) {
    if (el.scrollWidth > el.clientWidth + 2) {
      const ox = window.getComputedStyle(el).overflowX;
      if (ox === "auto" || ox === "scroll") return true;
    }
    el = el.parentElement;
  }
  return false;
}

function isInteractive(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest("a, button, input, select, textarea, summary, label, [role='button']"));
}

const FIT_ATTR = "data-book-fit";
/** Below this shrink factor a formula would be too small to read, so it scrolls instead. */
const MIN_MATH_ZOOM = 0.6;

function contentWidth(el: HTMLElement): number {
  const cs = window.getComputedStyle(el);
  return el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
}

/**
 * Formulas can't break inside a fraction, matrix or bracket group, so on a narrow phone
 * one can be wider than its line and spill past the page edge onto the next page. Each
 * formula wider than its line is shrunk to fit, or, if that would make it unreadably
 * small, given its own sideways scroll. Reads and writes are batched (reset, measure,
 * apply) so a topic with ~1,000 formulas costs a couple of layouts, not one each.
 * `key` changes with page size and text size, which re-fits everything.
 */
function fitWideMath(root: HTMLElement, key: string) {
  const pending = Array.from(root.querySelectorAll<HTMLElement>(".katex")).filter(
    (k) => k.getAttribute(FIT_ATTR) !== key && !k.parentElement?.closest(".katex")
  );
  if (pending.length === 0) return;

  // 1. Reset anything fitted for a previous size.
  for (const k of pending) {
    k.style.removeProperty("zoom");
    k.classList.remove("book-math-scroll");
  }

  // 2. Measure.
  const plans: Array<{ el: HTMLElement; ratio: number }> = [];
  for (const k of pending) {
    const display = k.parentElement?.classList.contains("katex-display") ? k.parentElement : null;
    let avail: number;
    let widest: number;
    if (display) {
      const cs = window.getComputedStyle(display);
      const pad = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
      avail = display.clientWidth - pad;
      widest = display.scrollWidth - pad;
    } else {
      const box = k.parentElement?.closest<HTMLElement>("p, li, td, th, figcaption, button, .math-scroll-x, div");
      if (!box) continue;
      avail = contentWidth(box);
      widest = 0;
      k.querySelectorAll<HTMLElement>(":scope > .katex-html > .base").forEach((b) => {
        widest = Math.max(widest, b.getBoundingClientRect().width);
      });
    }
    if (!(avail > 0 && widest > avail + 0.5)) continue;
    const ratio = avail / widest;
    // Display equations already scroll inside their own box; only shrink those that
    // fit with a modest reduction.
    if (display && ratio < MIN_MATH_ZOOM) continue;
    plans.push({ el: k, ratio });
  }

  // 3. Apply.
  for (const k of pending) k.setAttribute(FIT_ATTR, key);
  for (const { el, ratio } of plans) {
    if (ratio >= MIN_MATH_ZOOM) el.style.setProperty("zoom", String(Math.floor(ratio * 100) / 100));
    else el.classList.add("book-math-scroll");
  }
}

interface BookReaderProps {
  topicId: string;
  courseCode: string;
  courseHref: string;
  title: string;
  readMins: number;
  headings: BookHeading[];
  /** Title page: topic title and learning outcomes. */
  cover: React.ReactNode;
  /** The notes themselves. */
  body: React.ReactNode;
  /** Mark-as-read and practice actions, shown after the notes in both views. */
  endMatter: React.ReactNode;
  nextTopic: { href: string; title: string } | null;
  // Pieces used only by the classic scrolling sheet (desktop, or when a student prefers it).
  scrollTop: React.ReactNode;
  scrollToc: React.ReactNode;
  scrollSheetFooter: React.ReactNode;
  scrollAfter: React.ReactNode;
}

function ScrollView({
  cover,
  body,
  endMatter,
  scrollTop,
  scrollToc,
  scrollSheetFooter,
  scrollAfter,
}: BookReaderProps) {
  return (
    <>
      {scrollTop}
      <div className="notebook-sheet overflow-hidden rounded-[20px] sm:rounded-[24px] sm:rounded-tl-none">
        <header className="border-b-2 border-[var(--border-hairline)] bg-[var(--paper-bg)] px-4 pb-5 pt-4 sm:px-10 sm:pb-6 sm:pt-7">
          {cover}
        </header>
        <div className="notebook-ruled-surface relative flex">
          <div
            aria-hidden="true"
            className="hidden w-12 shrink-0 flex-col items-center justify-around border-r border-transparent py-12 sm:flex"
          >
            {[1, 2, 3, 4, 5, 6].map((hole) => (
              <span
                key={hole}
                className="h-3.5 w-3.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-canvas)] shadow-[inset_0_1px_2px_rgba(0,0,0,0.18)]"
              />
            ))}
          </div>
          <div className="notebook-margin-line min-w-0 flex-1 px-4 py-5 sm:px-9 sm:py-9">
            {scrollToc}
            <div className="prose-study notebook-prose">{body}</div>
          </div>
        </div>
        {scrollSheetFooter}
      </div>
      {endMatter}
      {scrollAfter}
    </>
  );
}

export function BookReader(props: BookReaderProps) {
  const [mode, setMode] = useState<ReaderMode | null>(null);

  useEffect(() => {
    const saved = readStorage(MODE_KEY);
    if (saved === "book" || saved === "scroll") {
      setMode(saved);
    } else {
      setMode(window.innerWidth <= BOOK_DEFAULT_MAX_WIDTH ? "book" : "scroll");
    }
  }, []);

  const choose = useCallback((next: ReaderMode) => {
    writeStorage(MODE_KEY, next);
    setMode(next);
  }, []);

  if (mode === "book") {
    return <BookView {...props} onScrollMode={() => choose("scroll")} />;
  }

  return (
    <>
      <ScrollView {...props} />
      {/* Floating switch into book mode (hidden until we know which mode to show). */}
      <button
        type="button"
        onClick={() => choose("book")}
        className={cn(
          "pressable fixed bottom-24 right-4 z-30 inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] shadow-lg md:bottom-6",
          mode === null && "invisible"
        )}
      >
        <BookOpen className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
        Read as book
      </button>
    </>
  );
}

function BookView({
  topicId,
  courseCode,
  courseHref,
  title,
  readMins,
  headings,
  cover,
  body,
  endMatter,
  nextTopic,
  onScrollMode,
}: BookReaderProps & { onScrollMode: () => void }) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const columnsRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [pageCount, setPageCount] = useState(1);
  const [page, setPage] = useState(0);
  const [fontStep, setFontStep] = useState(1);
  const [contentsOpen, setContentsOpen] = useState(false);
  const [ready, setReady] = useState(false);

  const pageRef = useRef(0);
  const pageCountRef = useRef(1);
  const restoredRef = useRef(false);
  const layoutKeyRef = useRef("");
  const leafRef = useRef<HTMLDivElement>(null);
  const leafScrollRef = useRef<HTMLDivElement>(null);
  const leafShadeRef = useRef<HTMLDivElement>(null);
  const layoutVersionRef = useRef(0);
  const leafVersionRef = useRef(-1);
  const turnRef = useRef<{ target: number; animations: Animation[] } | null>(null);
  const touchRef = useRef<{ x: number; y: number; t: number; ignore: boolean } | null>(null);
  pageRef.current = page;
  pageCountRef.current = pageCount;

  // Focus mode: the page behind must not scroll while the book is open.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  useEffect(() => {
    const saved = Number(readStorage(FONT_KEY));
    if (Number.isInteger(saved) && saved >= 0 && saved < FONT_STEPS.length) setFontStep(saved);
  }, []);

  // Page size follows the screen (rotation, browser bars appearing).
  useLayoutEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const measure = () => {
      // Whole pixels, and the columns box below is set to exactly this width, so the
      // page stride is exact even on phones whose screens are e.g. 392.73px wide.
      const rect = vp.getBoundingClientRect();
      const w = Math.floor(rect.width);
      const h = Math.floor(rect.height);
      setSize((s) => (s && s.w === w && s.h === h ? s : { w, h }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(vp);
    return () => ro.disconnect();
  }, []);

  /** Jump straight to a page (contents, restoring a place, reflow). */
  const scrollToPage = useCallback(
    (target: number) => {
      const vp = viewportRef.current;
      if (vp && size) vp.scrollLeft = target * size.w;
    },
    [size]
  );

  // ---- Page-turn animation -------------------------------------------------------
  // The "leaf" is a copy of the pages laid over the real ones. To turn forward, the
  // real book moves to the next page underneath while the leaf, still showing the old
  // page, folds away over the spine. Turning back, the leaf shows the previous page and
  // folds in over the current one. The copy is refreshed whenever the layout changes.
  const ensureLeafCopy = useCallback((): boolean => {
    const scroller = leafScrollRef.current;
    const cols = columnsRef.current;
    if (!scroller || !cols) return false;
    if (leafVersionRef.current !== layoutVersionRef.current) {
      const copy = cols.cloneNode(true) as HTMLElement;
      copy.querySelectorAll("[id]").forEach((el) => el.removeAttribute("id"));
      scroller.replaceChildren(copy);
      leafVersionRef.current = layoutVersionRef.current;
    }
    return true;
  }, []);

  const endTurn = useCallback(() => {
    const turn = turnRef.current;
    if (!turn) return;
    turnRef.current = null;
    turn.animations.forEach((a) => a.cancel());
    const vp = viewportRef.current;
    if (vp && size) vp.scrollLeft = turn.target * size.w;
    if (leafRef.current) leafRef.current.style.visibility = "hidden";
  }, [size]);

  const turnPage = useCallback(
    (from: number, target: number) => {
      const vp = viewportRef.current;
      const leaf = leafRef.current;
      const scroller = leafScrollRef.current;
      const shade = leafShadeRef.current;
      if (!vp || !size) return;
      endTurn();

      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const canAnimate =
        !reduce &&
        document.visibilityState === "visible" &&
        Math.abs(target - from) === 1 &&
        leaf &&
        scroller &&
        shade &&
        typeof leaf.animate === "function" &&
        ensureLeafCopy();
      if (!canAnimate) {
        vp.scrollLeft = target * size.w;
        return;
      }

      const forward = target > from;
      scroller.scrollLeft = (forward ? from : target) * size.w;
      if (forward) vp.scrollLeft = target * size.w;
      leaf.style.visibility = "visible";

      const folded = "perspective(1800px) rotateY(-100deg)";
      const flat = "perspective(1800px) rotateY(0deg)";
      const timing: KeyframeAnimationOptions = {
        duration: TURN_MS,
        easing: forward ? "cubic-bezier(0.4, 0.05, 0.55, 0.95)" : "cubic-bezier(0.25, 0.6, 0.35, 1)",
        fill: "both",
      };
      const fold = leaf.animate(
        forward
          ? [{ transform: flat }, { transform: "perspective(1800px) rotateY(-30deg)", offset: 0.45 }, { transform: folded }]
          : [{ transform: folded }, { transform: "perspective(1800px) rotateY(-30deg)", offset: 0.55 }, { transform: flat }],
        timing
      );
      const light = shade.animate(
        forward ? [{ opacity: 0 }, { opacity: 0.6 }] : [{ opacity: 0.6 }, { opacity: 0 }],
        timing
      );
      const turn = { target, animations: [fold, light] };
      turnRef.current = turn;
      const finish = () => {
        if (turnRef.current === turn) endTurn();
      };
      fold.onfinish = finish;
      // Safety net: if animation frames stall (screen locked mid-turn, battery saver),
      // the old page must never stay over the new one.
      window.setTimeout(finish, TURN_MS + 250);
    },
    [size, endTurn, ensureLeafCopy]
  );

  // Re-count pages whenever layout can change: size, font, steps revealed, images loading.
  useLayoutEffect(() => {
    const vp = viewportRef.current;
    const cols = columnsRef.current;
    if (!vp || !cols || !size) return;

    const layoutKey = `${size.w}x${size.h}:${fontStep}`;

    let fontEpoch = 0;
    const recount = () => {
      fitWideMath(cols, `${layoutKey}:${fontEpoch}`);
      const count = Math.max(1, Math.round(vp.scrollWidth / size.w));
      const prevCount = pageCountRef.current;
      const fraction = prevCount > 1 ? pageRef.current / (prevCount - 1) : 0;

      let target: number;
      if (!restoredRef.current) {
        // First layout: reopen at the page the student left off on.
        restoredRef.current = true;
        const saved = Number(readStorage(PLACE_PREFIX + topicId));
        target = Number.isFinite(saved) && saved > 0 ? Math.round(saved * (count - 1)) : 0;
        setReady(true);
      } else if (layoutKeyRef.current !== layoutKey) {
        // Screen or text size changed: stay at the same point in the topic.
        target = Math.round(fraction * (count - 1));
      } else {
        // Content grew or shrank (a worked step revealed, an image loaded): stay on this page.
        target = pageRef.current;
      }
      layoutKeyRef.current = layoutKey;
      target = Math.max(0, Math.min(count - 1, target));

      pageCountRef.current = count;
      pageRef.current = target;
      layoutVersionRef.current += 1;
      setPageCount(count);
      setPage(target);
      if (!turnRef.current) vp.scrollLeft = target * size.w;
    };

    // Content growing inside the fixed-size columns (a worked step revealed, an answer
    // opened, an image loading) doesn't resize the columns box, so watch the DOM too.
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(recount);
    };
    recount();
    const ro = new ResizeObserver(schedule);
    ro.observe(cols);
    const mo = new MutationObserver(schedule);
    mo.observe(cols, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["open", "class", "hidden"] });
    cols.addEventListener("load", schedule, true);
    cols.addEventListener("toggle", schedule, true);
    // Text and formula widths change once web fonts (including KaTeX's) arrive: re-fit then.
    let disposed = false;
    const onFonts = () => {
      if (disposed) return;
      fontEpoch += 1;
      schedule();
    };
    const fonts = document.fonts;
    fonts?.addEventListener?.("loadingdone", onFonts);
    void fonts?.ready.then(onFonts);
    // Pre-build the page-turn copy while the student is reading, so the first turn is instant.
    const warm = window.setTimeout(() => ensureLeafCopy(), 700);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      mo.disconnect();
      cols.removeEventListener("load", schedule, true);
      cols.removeEventListener("toggle", schedule, true);
      disposed = true;
      fonts?.removeEventListener?.("loadingdone", onFonts);
      window.clearTimeout(warm);
    };
  }, [size, fontStep, topicId, ensureLeafCopy]);

  const goTo = useCallback(
    (target: number) => {
      const clamped = Math.max(0, Math.min(pageCountRef.current - 1, target));
      const from = pageRef.current;
      if (clamped === from) return;
      pageRef.current = clamped;
      setPage(clamped);
      turnPage(from, clamped);
    },
    [turnPage]
  );

  // Leaving the app mid-turn finishes the turn at once.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState !== "visible") endTurn();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [endTurn]);

  // Text selection, keyboard focus or find-in-page can nudge the page sideways; settle
  // back onto whole pages once that movement stops.
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp || !size) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const settle = () => {
      const nearest = Math.max(0, Math.min(pageCountRef.current - 1, Math.round(vp.scrollLeft / size.w)));
      if (Math.abs(vp.scrollLeft - nearest * size.w) > 1) vp.scrollLeft = nearest * size.w;
      if (nearest !== pageRef.current) {
        pageRef.current = nearest;
        setPage(nearest);
      }
    };
    const onScroll = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(settle, 160);
    };
    vp.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      vp.removeEventListener("scroll", onScroll);
      if (timer) clearTimeout(timer);
    };
  }, [size]);

  // Remember the place in this topic (as a fraction, so it survives a font or screen change).
  useEffect(() => {
    if (!ready) return;
    const fraction = pageCount > 1 ? page / (pageCount - 1) : 0;
    writeStorage(PLACE_PREFIX + topicId, fraction.toFixed(4));
  }, [page, pageCount, ready, topicId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select")) return;
      // Space and Enter on a focused option or button must press it, not turn the page.
      if (e.key === " " && isInteractive(e.target)) return;
      if (e.key === "ArrowRight" || e.key === "PageDown" || (e.key === " " && !e.shiftKey)) {
        e.preventDefault();
        goTo(pageRef.current + 1);
      } else if (e.key === "ArrowLeft" || e.key === "PageUp" || (e.key === " " && e.shiftKey)) {
        e.preventDefault();
        goTo(pageRef.current - 1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goTo]);

  function onTouchStart(e: React.TouchEvent) {
    const t = e.touches[0];
    if (!t || e.touches.length > 1 || !viewportRef.current) {
      touchRef.current = null;
      return;
    }
    touchRef.current = {
      x: t.clientX,
      y: t.clientY,
      t: Date.now(),
      ignore: startsInHorizontalScroller(e.target, viewportRef.current),
    };
  }

  function onTouchEnd(e: React.TouchEvent) {
    const start = touchRef.current;
    touchRef.current = null;
    const t = e.changedTouches[0];
    if (!start || !t || start.ignore) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) >= SWIPE_MIN_PX && Math.abs(dx) > Math.abs(dy) * 1.4) {
      goTo(pageRef.current + (dx < 0 ? 1 : -1));
    }
  }

  // Tapping the outer edges turns the page, like an e-reader. Taps on links, buttons,
  // and while selecting text are left alone.
  function onClick(e: React.MouseEvent) {
    if (isInteractive(e.target)) return;
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed) return;
    const vp = viewportRef.current;
    if (!vp) return;
    const rect = vp.getBoundingClientRect();
    const x = e.clientX - rect.left;
    if (x < rect.width * 0.2) goTo(pageRef.current - 1);
    else if (x > rect.width * 0.8) goTo(pageRef.current + 1);
  }

  function jumpToHeading(id: string) {
    const vp = viewportRef.current;
    const el = vp?.querySelector<HTMLElement>(`#${CSS.escape(id)}`);
    if (!vp || !el || !size) return;
    const left = el.getBoundingClientRect().left - vp.getBoundingClientRect().left + vp.scrollLeft;
    setContentsOpen(false);
    const target = Math.max(0, Math.min(pageCountRef.current - 1, Math.floor(left / size.w)));
    setPage(target);
    endTurn();
    scrollToPage(target);
  }

  function cycleFont() {
    const next = (fontStep + 1) % FONT_STEPS.length;
    setFontStep(next);
    writeStorage(FONT_KEY, String(next));
  }

  const twoUp = Boolean(size && size.w >= 900);
  const progress = pageCount > 1 ? page / (pageCount - 1) : 1;
  const minsLeft = Math.max(0, Math.ceil(readMins * (1 - progress)));
  const atEnd = page >= pageCount - 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${courseCode} notes: ${title}`}
      className="book-reader fixed inset-0 z-[60] flex flex-col bg-[var(--bg-canvas)]"
    >
      {/* Running header */}
      <header className="safe-top flex shrink-0 items-center gap-1 border-b border-[var(--border-hairline)] bg-[var(--paper-bg)] px-1.5">
        <Link
          href={courseHref}
          aria-label={`Back to ${courseCode}`}
          className="pressable inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
        >
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </Link>
        <div className="min-w-0 flex-1 px-1">
          <p className="truncate font-mono text-[11px] font-semibold text-[var(--accent)]" translate="no">
            {courseCode}
          </p>
          <p className="truncate text-xs font-medium text-[var(--text-primary)]">{title}</p>
        </div>
        <button
          type="button"
          onClick={cycleFont}
          aria-label={`Text size ${fontStep + 1} of ${FONT_STEPS.length}`}
          className="pressable inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
        >
          <Type className={cn("h-5 w-5", fontStep === 2 && "text-[var(--accent)]")} aria-hidden="true" />
        </button>
        {headings.length > 0 && (
          <button
            type="button"
            onClick={() => setContentsOpen(true)}
            aria-label="Contents"
            className="pressable inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
          >
            <List className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          onClick={onScrollMode}
          aria-label="Switch to scrolling view"
          className="pressable inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
        >
          <ScrollText className="h-5 w-5" aria-hidden="true" />
        </button>
      </header>

      {/* The page. One screen at a time, laid out in CSS columns and turned sideways. */}
      <div
        className="relative min-h-0 flex-1 overflow-hidden bg-[var(--paper-bg)]"
        style={{ "--book-font": `${FONT_STEPS[fontStep]}rem` } as React.CSSProperties}
      >
        <div
          ref={viewportRef}
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
          onClick={onClick}
          className={cn(
            "book-page absolute inset-0 overflow-hidden bg-[var(--paper-bg)] transition-opacity duration-200",
            ready ? "opacity-100" : "opacity-0"
          )}
        >
          {size && (
            <div
              ref={columnsRef}
              className="book-columns"
              style={{
                height: size.h,
                width: size.w,
                columnWidth: twoUp ? size.w / 2 : size.w,
                "--book-page-h": `${size.h}px`,
              } as React.CSSProperties}
            >
              <div className="book-flow">
                <div className="book-cover">{cover}</div>
                <div className="prose-study notebook-prose book-prose">{body}</div>
                <div className="book-end">
                  {endMatter}
                  {nextTopic && (
                    <Link
                      href={nextTopic.href}
                      className="pressable mt-4 flex min-h-[60px] flex-col justify-center rounded-[20px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3"
                    >
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)]">
                        Next topic <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      <span className="mt-0.5 truncate text-sm font-semibold text-[var(--text-primary)]">
                        {nextTopic.title}
                      </span>
                    </Link>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* The turning leaf: a copy of the pages that folds over the spine on each turn. */}
        <div
          ref={leafRef}
          aria-hidden="true"
          inert
          className="book-leaf pointer-events-none absolute inset-0"
          style={{ visibility: "hidden" }}
        >
          <div ref={leafScrollRef} className="book-page absolute inset-0 overflow-hidden bg-[var(--paper-bg)]" />
          <div ref={leafShadeRef} className="book-leaf-shade absolute inset-0 opacity-0" />
        </div>
      </div>

      {/* Page controls */}
      <footer className="safe-bottom shrink-0 border-t border-[var(--border-hairline)] bg-[var(--paper-bg)]">
        <div className="h-[3px] w-full bg-[var(--border-hairline)]" aria-hidden="true">
          <div
            className="h-full origin-left bg-[var(--accent)] transition-transform duration-300"
            style={{ transform: `scaleX(${progress})` }}
          />
        </div>
        <div className="flex items-center gap-2 px-2 py-1.5">
          <button
            type="button"
            onClick={() => goTo(page - 1)}
            disabled={page === 0}
            aria-label="Previous page"
            className="pressable inline-flex h-11 w-14 shrink-0 items-center justify-center rounded-[12px] border border-[var(--border-hairline)] text-[var(--text-primary)] disabled:opacity-35"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <p className="tabular min-w-0 flex-1 text-center text-xs text-[var(--text-muted)]" aria-live="polite">
            <span className="font-semibold text-[var(--text-primary)]">
              Page {page + 1} of {pageCount}
            </span>
            <span className="block text-[11px]">
              {atEnd ? "End of topic" : minsLeft <= 1 ? "About a minute left" : `About ${minsLeft} min left`}
            </span>
          </p>
          <button
            type="button"
            onClick={() => goTo(page + 1)}
            disabled={atEnd}
            aria-label="Next page"
            className="pressable inline-flex h-11 w-14 shrink-0 items-center justify-center rounded-[12px] bg-[var(--ink-cta)] text-[var(--ink-cta-text)] disabled:opacity-35"
          >
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </footer>

      <Drawer.Root open={contentsOpen} onOpenChange={setContentsOpen}>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-[70] bg-black/40" />
          <Drawer.Content className="safe-bottom fixed inset-x-0 bottom-0 z-[80] max-h-[78dvh] overflow-y-auto overscroll-contain rounded-t-[28px] border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-[var(--border-strong)]" />
            <Drawer.Title className="text-sm font-bold text-[var(--text-primary)]">Contents</Drawer.Title>
            <ol className="mt-3 space-y-0.5">
              {headings.map((h) => (
                <li key={h.id}>
                  <button
                    type="button"
                    onClick={() => jumpToHeading(h.id)}
                    className={cn(
                      "pressable flex min-h-[44px] w-full items-center rounded-[12px] px-3 text-left text-sm hover:bg-[var(--bg-subtle)]",
                      h.level === 2 ? "font-semibold text-[var(--text-primary)]" : "pl-6 text-[var(--text-secondary)]"
                    )}
                  >
                    <MathText text={h.text} />
                  </button>
                </li>
              ))}
            </ol>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    </div>
  );
}
