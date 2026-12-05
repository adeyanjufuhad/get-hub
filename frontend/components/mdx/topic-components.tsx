"use client";

import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  Eye,
  Lightbulb,
  Maximize2,
  RotateCcw,
  X,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { MathText } from "@/components/ui/math-text";
import { ResilientImage } from "@/components/ui/resilient-image";
import { buildAnswerOptions } from "@/lib/answer-options";
import { api } from "@/lib/api";
import { cn } from "@/lib/cn";

export function DiagramFigure({ src, caption }: { src: string; caption?: string }) {
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    if (!zoomed) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setZoomed(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [zoomed]);

  return (
    <>
      {/* Concentric figure plate: Outer 20px (12+8) / sm: 24px (12+12) */}
      <figure className="my-6 overflow-hidden rounded-[20px] border border-[var(--border-strong)] bg-[var(--paper-plate-bg)] p-2 sm:my-7 sm:rounded-[24px] sm:p-3">
        <div className="mb-2 flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-1 pb-2">
          <span className="text-xs font-medium text-[var(--accent)]">
            Diagram
          </span>
          <button
            type="button"
            onClick={() => setZoomed(true)}
            className="pressable inline-flex min-h-[34px] items-center gap-1.5 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-1 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            Enlarge
          </button>
        </div>

        <button
          type="button"
          onClick={() => setZoomed(true)}
          aria-label={caption ? `Enlarge diagram: ${caption}` : "Enlarge diagram"}
          className="block w-full rounded-[12px] bg-white p-2 cursor-zoom-in"
        >
          <ResilientImage
            src={src}
            alt={caption || "Engineering diagram"}
            width={640}
            height={400}
            loading="lazy"
            decoding="async"
            className="mx-auto max-h-[260px] w-auto max-w-full object-contain sm:max-h-[340px]"
          />
        </button>

        {caption && (
          <figcaption className="mt-2.5 border-t border-dashed border-[var(--border-hairline)] px-1 pt-2 text-center text-xs leading-relaxed text-[var(--text-muted)]">
            <MathText text={caption} />
          </figcaption>
        )}
      </figure>

      {zoomed && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={caption || "Enlarged diagram"}
          onClick={() => setZoomed(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-xs sm:p-4"
        >
          {/* Centered modal entrance (scale 0.96 -> 1) + Concentric radius: Outer 24px (12+12) / sm: 28px (12+16) */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="modal-enter max-h-[90dvh] w-full max-w-3xl overflow-auto overscroll-contain rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 shadow-2xl sm:rounded-[28px] sm:p-4"
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <span className="px-1 text-xs font-medium text-[var(--accent)]">
                Diagram view
              </span>
              <button
                type="button"
                onClick={() => setZoomed(false)}
                aria-label="Close enlarged diagram"
                className="pressable inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="rounded-[12px] bg-white p-2 sm:p-3">
              <ResilientImage
                src={src}
                alt={caption || "Engineering diagram"}
                width={960}
                height={600}
                decoding="async"
                className="mx-auto max-h-[68dvh] w-auto max-w-full object-contain"
              />
            </div>
            {caption && (
              <p className="mt-3 text-center text-xs leading-relaxed text-[var(--text-secondary)]">
                <MathText text={caption} />
              </p>
            )}
          </div>
        </div>
      )}
    </>
  );
}

const OPTION_LABELS = ["A", "B", "C", "D"] as const;
/** After this many wrong picks the right answer and the working are shown. */
const MAX_WRONG = 2;

type ChoiceOutcome = "first-try" | "later" | "revealed";

/**
 * Four-option answer picker. A wrong pick is marked and the student tries again; after
 * MAX_WRONG misses (or "I'm stuck") the right option is shown.
 */
function AnswerChoices({
  options,
  correctIndex,
  outcome,
  onDone,
}: {
  options: string[];
  correctIndex: number;
  outcome: ChoiceOutcome | null;
  onDone: (outcome: ChoiceOutcome) => void;
}) {
  const [wrong, setWrong] = useState<number[]>([]);
  const finished = outcome !== null;

  function pick(i: number) {
    if (finished || wrong.includes(i)) return;
    if (i === correctIndex) {
      onDone(wrong.length === 0 ? "first-try" : "later");
      return;
    }
    const nextWrong = [...wrong, i];
    setWrong(nextWrong);
    if (nextWrong.length >= MAX_WRONG) onDone("revealed");
  }

  return (
    <div className="mt-3.5">
      <p className="!mb-2 text-xs font-semibold text-[var(--text-primary)]">
        {finished ? "Answer" : "Work it out, then choose the answer"}
      </p>
      <div className="grid grid-cols-1 gap-2">
        {options.map((opt, i) => {
          const isRight = i === correctIndex;
          const isWrong = wrong.includes(i);
          const showRight = finished && isRight;
          return (
            <button
              key={i}
              type="button"
              onClick={() => pick(i)}
              disabled={finished || isWrong}
              aria-pressed={showRight || isWrong}
              className={cn(
                "pressable flex min-h-[48px] w-full min-w-0 items-center gap-3 rounded-[12px] border px-3 py-2.5 text-left text-sm transition-colors",
                showRight
                  ? "border-[var(--success)] bg-[var(--success-soft)] font-semibold text-[var(--text-primary)]"
                  : isWrong
                    ? "border-[var(--danger)] bg-[var(--danger-soft)] text-[var(--text-secondary)]"
                    : finished
                      ? "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-muted)] opacity-70"
                      : "cursor-pointer border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)] hover:border-[var(--border-strong)]"
              )}
            >
              <span
                className={cn(
                  "flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold",
                  showRight
                    ? "bg-[var(--success)] text-white"
                    : isWrong
                      ? "bg-[var(--danger)] text-white"
                      : "border border-[var(--border-hairline)] bg-[var(--bg-surface)]"
                )}
              >
                {showRight ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : isWrong ? <XCircle className="h-4 w-4" aria-hidden="true" /> : OPTION_LABELS[i]}
              </span>
              <span className="math-scroll-x min-w-0 flex-1">
                <MathText text={opt} />
              </span>
            </button>
          );
        })}
      </div>
      <p className="!mb-0 mt-2 min-h-[20px] text-xs font-medium" aria-live="polite">
        {outcome === "first-try" && <span className="text-[var(--success)]">Correct, first try.</span>}
        {outcome === "later" && <span className="text-[var(--success)]">Correct. Check the working below to see where the slip was.</span>}
        {outcome === "revealed" && <span className="text-[var(--text-secondary)]">Here&apos;s the right answer. Go through the working below.</span>}
        {!outcome && wrong.length > 0 && <span className="text-[var(--danger)]">Not quite. Try again.</span>}
      </p>
    </div>
  );
}

function WorkingSteps({ steps }: { steps: string[] }) {
  return (
    <ol className="!pl-0 !list-none !mb-0 mt-2 space-y-2.5">
      {steps.map((step, idx) => (
        <li
          key={idx}
          className="flex gap-2.5 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)]/70 p-3 text-sm leading-relaxed text-[var(--text-secondary)] sm:gap-3 sm:p-3.5"
        >
          <span className="tabular flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] font-mono text-xs font-semibold text-white">
            {idx + 1}
          </span>
          <div className="math-scroll-x min-w-0 flex-1">
            <MathText text={step} />
          </div>
        </li>
      ))}
    </ol>
  );
}

export function StepRevealExample({
  title,
  problem,
  steps,
  figure,
  answer,
}: {
  title: string;
  problem: string;
  steps: string[];
  source?: string;
  figure?: string;
  answer?: string;
}) {
  const choices = useMemo(() => buildAnswerOptions(answer, title + problem), [answer, title, problem]);
  const [outcome, setOutcome] = useState<ChoiceOutcome | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Reveal-only examples (proofs, symbolic answers) open the working one step at a time.
  const [shown, setShown] = useState(0);

  const solved = outcome !== null;
  const revealDone = shown >= steps.length;

  function reset() {
    setOutcome(null);
    setShown(0);
    setAttempt((a) => a + 1);
  }

  return (
    <div className="worked-example my-7 overflow-hidden rounded-[24px] border border-[var(--border-strong)] bg-[var(--paper-plate-bg)] sm:rounded-[28px]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]/75 px-3 py-3 sm:px-4">
        <div className="min-w-0">
          <span className="block text-xs font-medium text-[var(--accent)]">
            {choices ? "Worked example · Try it" : "Worked example"}
          </span>
          <p className="!mt-0.5 !mb-0 text-sm font-semibold leading-snug text-[var(--text-primary)] sm:text-base">
            <MathText text={title} />
          </p>
        </div>
        {!choices && (
          <span className="tabular shrink-0 font-mono text-xs font-medium text-[var(--text-muted)]">
            {shown} / {steps.length} steps
          </span>
        )}
      </div>

      <div className="p-3 sm:p-4">
        <div className="math-scroll-x rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-sm leading-relaxed text-[var(--text-primary)] sm:p-3.5">
          <MathText text={problem} />
        </div>

        {figure && <InlineFigure src={figure} alt={`Diagram for ${title}`} />}

        {choices ? (
          <>
            <AnswerChoices
              key={attempt}
              options={choices.options}
              correctIndex={choices.correctIndex}
              outcome={outcome}
              onDone={setOutcome}
            />
            {solved ? (
              <>
                <p className="!mb-0 mt-3 text-xs font-semibold text-[var(--text-primary)]">The working</p>
                <WorkingSteps steps={steps} />
                <Button type="button" variant="secondary" size="md" className="mt-4 w-full sm:w-auto" onClick={reset}>
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  Try it again
                </Button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setOutcome("revealed")}
                className="mt-1 inline-flex min-h-[40px] items-center gap-1.5 text-xs font-medium text-[var(--accent)] cursor-pointer"
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                I&apos;m stuck, show the working
              </button>
            )}
          </>
        ) : (
          <>
            {shown > 0 && <WorkingSteps steps={steps.slice(0, shown)} />}
            {revealDone && answer && (
              <div className="math-scroll-x mt-3 flex items-start gap-2 rounded-[12px] border border-[var(--success)]/30 bg-[var(--success)]/10 px-3 py-2.5 text-sm text-[var(--text-primary)]">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success)]" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="mr-1.5 text-xs font-semibold text-[var(--success)]">Answer:</span>
                  <MathText text={answer} />
                </span>
              </div>
            )}
            <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
              {!revealDone ? (
                <>
                  <Button
                    type="button"
                    variant="ink"
                    size="md"
                    className="w-full sm:w-auto"
                    onClick={() => setShown((s) => Math.min(steps.length, s + 1))}
                  >
                    <Eye className="h-4 w-4" aria-hidden="true" />
                    {shown === 0 ? "Show step 1" : `Next step (${shown + 1} of ${steps.length})`}
                  </Button>
                  <Button type="button" variant="secondary" size="md" className="w-full sm:w-auto" onClick={() => setShown(steps.length)}>
                    Reveal full solution
                  </Button>
                </>
              ) : (
                <Button type="button" variant="secondary" size="md" className="w-full sm:w-auto" onClick={() => setShown(0)}>
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  Hide steps and retry
                </Button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function InlineFigure({ src, alt }: { src: string; alt: string }) {
  return (
    <div className="mt-3 rounded-xl border border-[var(--border-hairline)] bg-white p-2">
      <ResilientImage
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        className="mx-auto max-h-[300px] w-auto max-w-full object-contain"
      />
    </div>
  );
}

const RULE_LABELS = {
  definition: "Definition",
  theorem: "Theorem",
  "working-rule": "Working rule",
  formula: "Formula",
  note: "Note",
} as const;

export function RuleBox({
  kind = "definition",
  title,
  children,
}: {
  kind?: keyof typeof RULE_LABELS;
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="my-6 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-canvas)]/85 p-4 sm:p-5">
      <p className="!mb-1.5 text-xs font-semibold text-[var(--accent)]">
        {RULE_LABELS[kind] ?? "Note"}
        {title ? (
          <>
            {" · "}
            <MathText text={title} />
          </>
        ) : null}
      </p>
      <div className="math-scroll-x text-sm leading-relaxed text-[var(--text-primary)] [&_p]:!mb-2 [&_ul]:!mb-0">
        {children}
      </div>
    </div>
  );
}

/**
 * Practice questions one at a time ("Question 2 of 6"), each answered as an MCQ where
 * possible, with a first-try score at the end. One screen per question instead of a
 * long stacked list.
 */
export function ExerciseSet({
  title,
  items,
}: {
  title: string;
  source?: string;
  items: Array<{ q: string; a: string; figure?: string }>;
}) {
  const [index, setIndex] = useState(0);
  const [outcomes, setOutcomes] = useState<Record<number, ChoiceOutcome>>({});
  const [round, setRound] = useState(0);
  const [finished, setFinished] = useState(false);

  const item = items[index];
  const choices = useMemo(
    () => (item ? buildAnswerOptions(item.a, title + item.q) : null),
    [item, title]
  );
  if (!item) return null;

  const outcome = outcomes[index] ?? null;
  const answeredCount = Object.keys(outcomes).length;
  const firstTry = Object.values(outcomes).filter((o) => o === "first-try").length;
  const gradable = items.filter((it) => buildAnswerOptions(it.a, title + it.q)).length;
  const isLast = index === items.length - 1;

  function record(o: ChoiceOutcome) {
    setOutcomes((prev) => ({ ...prev, [index]: o }));
  }

  function restart() {
    setOutcomes({});
    setIndex(0);
    setFinished(false);
    setRound((r) => r + 1);
  }

  return (
    <section className="practice-set my-8 overflow-hidden rounded-[24px] border border-[var(--border-strong)] bg-[var(--paper-plate-bg)]">
      <div className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]/75 p-3">
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="min-w-0">
            <span className="block text-xs font-medium text-[var(--accent)]">
              Practice · {finished ? `${items.length} questions` : `Question ${index + 1} of ${items.length}`}
            </span>
            <p className="!mb-0 !mt-0.5 text-sm font-semibold text-[var(--text-primary)] sm:text-base">
              <MathText text={title} />
            </p>
          </div>
        </div>
        <div className="mt-2.5 flex gap-1 px-1" aria-hidden="true">
          {items.map((_, i) => (
            <span
              key={i}
              className={cn(
                "h-1.5 flex-1 rounded-full",
                outcomes[i] === "first-try"
                  ? "bg-[var(--success)]"
                  : outcomes[i]
                    ? "bg-[var(--warning)]"
                    : i === index && !finished
                      ? "bg-[var(--accent)]"
                      : "bg-[var(--border-hairline)]"
              )}
            />
          ))}
        </div>
      </div>

      {finished ? (
        <div className="p-4 text-center sm:p-5">
          <p className="!mb-1 text-2xl font-semibold tabular text-[var(--text-primary)]">
            {firstTry} / {gradable}
          </p>
          <p className="!mb-0 text-sm text-[var(--text-secondary)]">right on the first try</p>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <Button type="button" variant="ink" size="md" onClick={restart}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Practise again
            </Button>
            <Button type="button" variant="secondary" size="md" onClick={() => { setFinished(false); setIndex(0); }}>
              Review questions
            </Button>
          </div>
        </div>
      ) : (
        <div className="p-3 sm:p-4">
          <div className="math-scroll-x rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-sm leading-relaxed text-[var(--text-primary)] sm:p-3.5">
            <MathText text={item.q} />
          </div>
          {item.figure && <InlineFigure src={item.figure} alt={`Diagram for question ${index + 1}`} />}

          {choices ? (
            <AnswerChoices
              key={`${round}-${index}`}
              options={choices.options}
              correctIndex={choices.correctIndex}
              outcome={outcome}
              onDone={record}
            />
          ) : outcome ? (
            <div className="math-scroll-x mt-3 rounded-lg bg-[var(--success)]/10 px-3 py-2 text-sm text-[var(--text-primary)]">
              <span className="mr-1.5 text-xs font-semibold text-[var(--success)]">Answer:</span>
              <MathText text={item.a} />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => record("revealed")}
              className="mt-2 inline-flex min-h-[40px] items-center gap-1.5 text-xs font-medium text-[var(--accent)] cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              Work it out, then check the answer
            </button>
          )}

          <div className="mt-4 flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="md"
              disabled={index === 0}
              onClick={() => setIndex((i) => Math.max(0, i - 1))}
              aria-label="Previous question"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant={outcome ? "ink" : "secondary"}
              size="md"
              className="flex-1"
              onClick={() => (isLast ? setFinished(true) : setIndex((i) => i + 1))}
            >
              {isLast ? (answeredCount > 0 ? "See my score" : "Finish") : outcome ? "Next question" : "Skip"}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}

export function Callout({
  variant = "warning",
  title,
  children,
}: {
  variant?: "warning" | "info" | "tip";
  title: string;
  children: React.ReactNode;
}) {
  const isTip = variant === "tip" || variant === "info";

  return (
    <div
      className={cn(
        "my-7 rounded-2xl border border-l-4 p-4 leading-relaxed shadow-xs sm:p-5",
        isTip
          ? "border-[var(--accent-border)] border-l-[var(--accent)] bg-[var(--accent-soft)]/80"
          : "border-[var(--warning)]/30 border-l-[var(--warning)] bg-[var(--warning-soft)]"
      )}
    >
      <div
        className={cn(
          "flex items-center gap-2 text-xs font-semibold",
          isTip ? "text-[var(--accent)]" : "text-[var(--warning)]"
        )}
      >
        {isTip ? (
          <Lightbulb className="h-4 w-4 shrink-0" />
        ) : (
          <AlertTriangle className="h-4 w-4 shrink-0" />
        )}
        <span>{title}</span>
      </div>
      <div className="mt-2 text-sm leading-relaxed text-[var(--text-primary)] [&_li]:!leading-relaxed [&_li]:!mb-1.5 [&_p]:!leading-relaxed [&_p]:!mb-2 [&_ul]:!mb-0">
        {children}
      </div>
    </div>
  );
}

const READ_SECONDS_PREFIX = "gethub:read-seconds:";
const READ_TICK_SECONDS = 15;

/** Seconds of reading needed before "Mark as read": a quarter of the topic, 1.5–8 min. */
function requiredReadSeconds(readMins: number): number {
  return Math.round(Math.min(8 * 60, Math.max(90, readMins * 60 * 0.25)));
}

function readStoredSeconds(topicId: string): number {
  try {
    return Number(window.localStorage.getItem(READ_SECONDS_PREFIX + topicId)) || 0;
  } catch {
    return 0;
  }
}

/**
 * Counts the time this topic is actually open on screen (paused while the phone is locked
 * or another app is in front), kept per topic on the device.
 */
function useReadingSeconds(topicId: string): number {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    setSeconds(readStoredSeconds(topicId));
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      const next = readStoredSeconds(topicId) + READ_TICK_SECONDS;
      try {
        window.localStorage.setItem(READ_SECONDS_PREFIX + topicId, String(next));
      } catch {
        // Storage blocked: count in memory for this visit only.
      }
      setSeconds((s) => Math.max(s + READ_TICK_SECONDS, next));
    }, READ_TICK_SECONDS * 1000);
    return () => window.clearInterval(timer);
  }, [topicId]);
  return seconds;
}

export function TopicActionBar({
  topicId,
  courseSlug,
  readMins = 10,
}: {
  topicId: string;
  courseSlug: string;
  readMins?: number;
}) {
  const { user } = useAuth();
  const [completed, setCompleted] = useState(false);
  const [busy, setBusy] = useState(false);
  const readSeconds = useReadingSeconds(topicId);
  const needed = requiredReadSeconds(readMins);
  // Ticking "read" without reading only fools yourself (and your readiness score).
  const canMark = completed || readSeconds >= needed;
  const minsToGo = Math.max(1, Math.ceil((needed - readSeconds) / 60));

  useEffect(() => {
    if (!user || !topicId) return;
    void api.markTopicViewed(topicId).catch(() => {});
    void api
      .getCourse(courseSlug)
      .then((res) => {
        const match = res.topics.find((t) => t.id === topicId);
        if (match?.completed) setCompleted(true);
      })
      .catch(() => {});
  }, [user, topicId, courseSlug]);

  async function toggleCompleted() {
    if (!user) {
      toast.info("Sign in to save your progress");
      return;
    }
    setBusy(true);
    try {
      const next = !completed;
      await api.setTopicCompleted(topicId, next);
      setCompleted(next);
      toast.success(next ? "Topic marked as completed" : "Marked as in progress");
    } catch {
      toast.error("Could not update progress");
    } finally {
      setBusy(false);
    }
  }

  return (
    /* Concentric action bar: Outer 24px (12+12) mobile / 28px (12+16) sm -> inner buttons 12px */
    <div className="mt-8 flex flex-col gap-4 rounded-[24px] border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 sm:flex-row sm:items-center sm:justify-between sm:rounded-[28px] sm:p-4">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[var(--accent-soft)] text-[var(--accent)]">
          <BookOpenCheck className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            Finished studying this topic?
          </p>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            {canMark
              ? "Test yourself with practice questions for this chapter."
              : `Keep reading: you can mark this topic as read in about ${minsToGo} min. Practice is open now.`}
          </p>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-2 min-[420px]:flex min-[420px]:flex-wrap min-[420px]:items-center sm:shrink-0">
        <Button
          type="button"
          variant={completed ? "secondary" : "subtle"}
          size="md"
          disabled={busy || !canMark}
          onClick={toggleCompleted}
          className="w-full min-[420px]:w-auto"
          title={canMark ? undefined : `Available after about ${minsToGo} more min of reading`}
        >
          <CheckCircle2
            aria-hidden="true"
            className={completed ? "h-4 w-4 text-[var(--success)]" : "h-4 w-4 text-[var(--text-muted)]"}
          />
          {completed ? "Completed" : "Mark as read"}
        </Button>

        {topicId && (
          <Link
            href={`/practice/${topicId}`}
            className="pressable inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[12px] bg-[var(--accent)] px-5 text-sm font-semibold text-white hover:bg-[var(--accent-hover)] min-[420px]:w-auto"
          >
            Practice this topic
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        )}
      </div>
    </div>
  );
}
