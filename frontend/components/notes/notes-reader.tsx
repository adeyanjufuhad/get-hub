"use client";

import { ArrowUp, Check, List, Maximize2, Minimize2, Type } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Drawer } from "vaul";
import { MathText } from "@/components/ui/math-text";
import { cn } from "@/lib/cn";

export interface NotesHeading {
  id: string;
  text: string;
  level: number;
}

type TextSize = "sm" | "md" | "lg" | "xl";
type Spacing = "normal" | "relaxed";
type Paper = "lined" | "plain" | "sepia";
type Typeface = "sans" | "serif";

interface ReadingPrefs {
  size: TextSize;
  spacing: Spacing;
  paper: Paper;
  font: Typeface;
}

const PREFS_KEY = "gethub:notes-prefs";
const PLACE_PREFIX = "gethub:notes-place:";
const DEFAULT_PREFS: ReadingPrefs = { size: "md", spacing: "normal", paper: "lined", font: "sans" };

const SIZE_OPTIONS: Array<{ value: TextSize; label: string; sample: string }> = [
  { value: "sm", label: "Small", sample: "text-[13px]" },
  { value: "md", label: "Medium", sample: "text-[15px]" },
  { value: "lg", label: "Large", sample: "text-[17px]" },
  { value: "xl", label: "Extra large", sample: "text-[20px]" },
];
const SPACING_OPTIONS: Array<{ value: Spacing; label: string }> = [
  { value: "normal", label: "Normal" },
  { value: "relaxed", label: "Relaxed" },
];
const PAPER_OPTIONS: Array<{ value: Paper; label: string }> = [
  { value: "lined", label: "Lined" },
  { value: "plain", label: "Plain" },
  { value: "sepia", label: "Sepia" },
];
const FONT_OPTIONS: Array<{ value: Typeface; label: string }> = [
  { value: "sans", label: "Sans" },
  { value: "serif", label: "Serif" },
];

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

function loadPrefs(): ReadingPrefs {
  try {
    const raw = JSON.parse(readStorage(PREFS_KEY) ?? "{}") as Partial<ReadingPrefs>;
    return {
      size: SIZE_OPTIONS.some((o) => o.value === raw.size) ? raw.size! : DEFAULT_PREFS.size,
      spacing: SPACING_OPTIONS.some((o) => o.value === raw.spacing) ? raw.spacing! : DEFAULT_PREFS.spacing,
      paper: PAPER_OPTIONS.some((o) => o.value === raw.paper) ? raw.paper! : DEFAULT_PREFS.paper,
      font: FONT_OPTIONS.some((o) => o.value === raw.font) ? raw.font! : DEFAULT_PREFS.font,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

/** How far through the notes the reader is, 0 to 1. */
function readFraction(el: HTMLElement): number {
  const rect = el.getBoundingClientRect();
  const total = rect.height - window.innerHeight * 0.6;
  if (total <= 0) return 1;
  return Math.min(1, Math.max(0, -rect.top / total));
}

interface NotesReaderProps {
  topicId: string;
  readMins: number;
  headings: NotesHeading[];
  /** Title page: topic title and learning outcomes. */
  cover: React.ReactNode;
  /** The notes themselves. */
  body: React.ReactNode;
  sheetFooter: React.ReactNode;
  /** Mark-as-read and practice actions after the notes. */
  endMatter: React.ReactNode;
  /** Previous / next topic links. */
  after: React.ReactNode;
}

export function NotesReader({
  topicId,
  readMins,
  headings,
  cover,
  body,
  sheetFooter,
  endMatter,
  after,
}: NotesReaderProps) {
  const [prefs, setPrefs] = useState<ReadingPrefs>(DEFAULT_PREFS);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [contentsOpen, setContentsOpen] = useState(false);
  const [focus, setFocus] = useState(false);
  const [progress, setProgress] = useState(0);
  const [activeId, setActiveId] = useState<string | null>(null);
  const sheetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setPrefs(loadPrefs());
  }, []);

  const update = useCallback((patch: Partial<ReadingPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      writeStorage(PREFS_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  // Focus mode hides the app's header and tab bar so only the notes are on screen.
  useEffect(() => {
    const root = document.documentElement;
    if (focus) root.setAttribute("data-focus", "read");
    else if (root.getAttribute("data-focus") === "read") root.removeAttribute("data-focus");
    return () => {
      if (root.getAttribute("data-focus") === "read") root.removeAttribute("data-focus");
    };
  }, [focus]);

  // Reading progress, and remembering the place in this topic.
  useEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet) return;
    let frame = 0;
    let saveTimer: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const f = readFraction(sheet);
        setProgress(f);
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => writeStorage(PLACE_PREFIX + topicId, f.toFixed(4)), 400);
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    onScroll();
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(saveTimer);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [topicId]);

  // Offer to jump back to where the student stopped last time.
  useEffect(() => {
    const saved = Number(readStorage(PLACE_PREFIX + topicId));
    if (!Number.isFinite(saved) || saved < 0.06 || saved > 0.97) return;
    const timer = setTimeout(() => {
      toast("Continue where you left off?", {
        id: `resume-${topicId}`,
        description: `You were ${Math.round(saved * 100)}% through this topic.`,
        duration: 8000,
        action: {
          label: "Continue",
          onClick: () => {
            const sheet = sheetRef.current;
            if (!sheet) return;
            const rect = sheet.getBoundingClientRect();
            const total = rect.height - window.innerHeight * 0.6;
            const sheetTop = rect.top + window.scrollY;
            window.scrollTo({ top: sheetTop + saved * total, behavior: "smooth" });
          },
        },
      });
    }, 600);
    return () => clearTimeout(timer);
  }, [topicId]);

  // Which section is on screen, for the contents list.
  useEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet || headings.length === 0) return;
    const els = headings
      .map((h) => sheet.querySelector<HTMLElement>(`#${CSS.escape(h.id)}`))
      .filter((el): el is HTMLElement => Boolean(el));
    if (els.length === 0) return;
    let frame = 0;
    const pick = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const line = window.innerHeight * 0.3;
        let current: string | null = null;
        for (const el of els) {
          if (el.getBoundingClientRect().top <= line) current = el.id;
          else break;
        }
        setActiveId(current);
      });
    };
    window.addEventListener("scroll", pick, { passive: true });
    pick();
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", pick);
    };
  }, [headings]);

  function jumpTo(id: string) {
    setContentsOpen(false);
    // Let the drawer close (and give back scrolling) before moving.
    setTimeout(() => {
      const el = document.getElementById(id);
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY - (focus ? 16 : 76);
      window.scrollTo({ top, behavior: "smooth" });
      history.replaceState(null, "", `#${id}`);
    }, 220);
  }

  const minsLeft = Math.max(0, Math.ceil(readMins * (1 - progress)));
  const showTop = progress > 0.08;
  const activeHeading = headings.find((h) => h.id === activeId);

  return (
    <div
      className="notes-reader"
      data-text={prefs.size}
      data-spacing={prefs.spacing}
      data-paper={prefs.paper}
      data-font={prefs.font}
    >
      {/* Reading progress along the very top of the screen. */}
      <div
        aria-hidden="true"
        className="safe-top pointer-events-none fixed inset-x-0 top-0 z-50 h-[3px] md:left-[70px]"
      >
        <div
          className="h-[3px] origin-left bg-[var(--accent)] transition-transform duration-150"
          style={{ transform: `scaleX(${progress})` }}
        />
      </div>

      <div ref={sheetRef} className={cn("notebook-sheet overflow-hidden rounded-[20px] sm:rounded-[24px]", !focus && "sm:rounded-tl-none")}>
        <header className="border-b-2 border-[var(--border-hairline)] bg-[var(--paper-bg)] px-4 pb-5 pt-4 sm:px-10 sm:pb-6 sm:pt-7">
          {cover}
        </header>
        <div className="notebook-ruled-surface relative">
          <div className="notebook-margin-line min-w-0 px-4 py-5 sm:px-9 sm:py-9 sm:ml-12">
            <div className="prose-study notebook-prose mx-auto">{body}</div>
          </div>
        </div>
        {sheetFooter}
      </div>
      {endMatter}
      {after}

      {/* Reading dock: text settings, contents, focus, back to top. */}
      <div className="notes-dock fixed inset-x-0 z-30 flex justify-center px-4 md:left-[70px]">
        <div
          role="toolbar"
          aria-label="Reading tools"
          className="flex items-center gap-0.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] p-1 shadow-lg"
        >
          <DockButton label="Text and page settings" onClick={() => setSettingsOpen(true)}>
            <Type className="h-[18px] w-[18px]" aria-hidden="true" />
          </DockButton>
          {headings.length > 0 && (
            <button
              type="button"
              onClick={() => setContentsOpen(true)}
              className="pressable inline-flex h-11 min-w-0 max-w-[46vw] items-center gap-2 rounded-full px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] sm:max-w-[280px]"
            >
              <List className="h-[18px] w-[18px] shrink-0 text-[var(--accent)]" aria-hidden="true" />
              <span className="truncate">
                {activeHeading ? <MathText text={activeHeading.text} /> : "Contents"}
              </span>
            </button>
          )}
          <DockButton
            label={focus ? "Leave focus mode" : "Focus mode: hide menus"}
            onClick={() => setFocus((f) => !f)}
            active={focus}
          >
            {focus ? (
              <Minimize2 className="h-[18px] w-[18px]" aria-hidden="true" />
            ) : (
              <Maximize2 className="h-[18px] w-[18px]" aria-hidden="true" />
            )}
          </DockButton>
          {showTop && (
            <DockButton label="Back to top" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>
              <ArrowUp className="h-[18px] w-[18px]" aria-hidden="true" />
            </DockButton>
          )}
        </div>
      </div>

      {/* Text and page settings */}
      <Drawer.Root open={settingsOpen} onOpenChange={setSettingsOpen}>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-[70] bg-black/40" />
          <Drawer.Content className="safe-bottom fixed inset-x-0 bottom-0 z-[80] mx-auto max-h-[85dvh] max-w-lg overflow-y-auto overscroll-contain rounded-t-[28px] border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 pb-5 pt-3">
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-[var(--border-strong)]" />
            <Drawer.Title className="text-sm font-bold text-[var(--text-primary)]">Reading settings</Drawer.Title>
            <Drawer.Description className="mt-0.5 text-xs text-[var(--text-muted)]">
              Saved on this device for all your notes.
            </Drawer.Description>

            <SettingGroup label="Text size">
              <div className="grid grid-cols-4 gap-1.5">
                {SIZE_OPTIONS.map((o) => (
                  <Choice key={o.value} selected={prefs.size === o.value} onClick={() => update({ size: o.value })} label={o.label}>
                    <span className={cn("font-semibold leading-none", o.sample)} aria-hidden="true">
                      Aa
                    </span>
                  </Choice>
                ))}
              </div>
            </SettingGroup>

            <SettingGroup label="Line spacing">
              <div className="grid grid-cols-2 gap-1.5">
                {SPACING_OPTIONS.map((o) => (
                  <Choice key={o.value} selected={prefs.spacing === o.value} onClick={() => update({ spacing: o.value })}>
                    {o.label}
                  </Choice>
                ))}
              </div>
            </SettingGroup>

            <SettingGroup label="Page">
              <div className="grid grid-cols-3 gap-1.5">
                {PAPER_OPTIONS.map((o) => (
                  <Choice key={o.value} selected={prefs.paper === o.value} onClick={() => update({ paper: o.value })}>
                    {o.label}
                  </Choice>
                ))}
              </div>
            </SettingGroup>

            <SettingGroup label="Font">
              <div className="grid grid-cols-2 gap-1.5">
                {FONT_OPTIONS.map((o) => (
                  <Choice key={o.value} selected={prefs.font === o.value} onClick={() => update({ font: o.value })}>
                    <span className={o.value === "serif" ? "font-serif" : undefined}>{o.label}</span>
                  </Choice>
                ))}
              </div>
            </SettingGroup>

            <button
              type="button"
              onClick={() => update(DEFAULT_PREFS)}
              className="pressable mt-5 inline-flex min-h-[44px] w-full items-center justify-center rounded-[12px] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
            >
              Reset to default
            </button>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>

      {/* Contents */}
      <Drawer.Root open={contentsOpen} onOpenChange={setContentsOpen}>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-[70] bg-black/40" />
          <Drawer.Content className="safe-bottom fixed inset-x-0 bottom-0 z-[80] mx-auto max-h-[78dvh] max-w-lg overflow-y-auto overscroll-contain rounded-t-[28px] border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
            <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-[var(--border-strong)]" />
            <div className="flex items-baseline justify-between gap-3">
              <Drawer.Title className="text-sm font-bold text-[var(--text-primary)]">Contents</Drawer.Title>
              <Drawer.Description className="tabular text-xs text-[var(--text-muted)]">
                {Math.round(progress * 100)}% read
                {minsLeft > 0 && ` · ~${minsLeft} min left`}
              </Drawer.Description>
            </div>
            <ol className="mt-3 space-y-0.5">
              {headings.map((h) => {
                const current = h.id === activeId;
                return (
                  <li key={h.id}>
                    <button
                      type="button"
                      onClick={() => jumpTo(h.id)}
                      aria-current={current ? "location" : undefined}
                      className={cn(
                        "pressable flex min-h-[44px] w-full items-center rounded-[12px] px-3 py-2 text-left text-sm",
                        h.level === 2 ? "font-semibold text-[var(--text-primary)]" : "pl-6 text-[var(--text-secondary)]",
                        current ? "bg-[var(--accent-soft,var(--bg-subtle))] text-[var(--accent)]" : "hover:bg-[var(--bg-subtle)]"
                      )}
                    >
                      <MathText text={h.text} />
                    </button>
                  </li>
                );
              })}
            </ol>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    </div>
  );
}

function DockButton({
  label,
  onClick,
  active,
  children,
}: {
  label: string;
  onClick: () => void;
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      aria-pressed={active}
      className={cn(
        "pressable inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-[var(--bg-subtle)]",
        active ? "text-[var(--accent)]" : "text-[var(--text-secondary)]"
      )}
    >
      {children}
    </button>
  );
}

function SettingGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <fieldset className="mt-5">
      <legend className="mb-2 text-xs font-semibold text-[var(--text-secondary)]">{label}</legend>
      {children}
    </fieldset>
  );
}

function Choice({
  selected,
  onClick,
  label,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  label?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      aria-label={label}
      title={label}
      className={cn(
        "pressable relative inline-flex min-h-[48px] items-center justify-center rounded-[12px] border px-2 text-sm font-medium",
        selected
          ? "border-[var(--accent)] bg-[var(--bg-subtle)] text-[var(--text-primary)]"
          : "border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
      )}
    >
      {children}
      {selected && <Check className="absolute right-1.5 top-1.5 h-3 w-3 text-[var(--accent)]" aria-hidden="true" />}
    </button>
  );
}
