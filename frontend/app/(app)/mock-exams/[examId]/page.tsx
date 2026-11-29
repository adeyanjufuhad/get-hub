"use client";

import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Flag,
  Grid2x2,
  Send,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Drawer } from "vaul";
import { useAuth } from "@/components/providers";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MathText } from "@/components/ui/math-text";
import { ProgressArc } from "@/components/ui/progress-arc";
import { ResilientImage } from "@/components/ui/resilient-image";
import { ApiError, api } from "@/lib/api";
import { cn } from "@/lib/cn";
import type {
  Course,
  GradedQuestionReview,
  MockExam,
  PublicQuestion,
  SavedExamAnswer,
  TopicBreakdownItem,
} from "@/lib/types";

interface DraftAnswer {
  selectedOptionId?: string;
  numericText?: string;
}

type SaveState = "idle" | "saving" | "saved" | "offline";

/** What a running exam keeps on the phone, so an Android tab kill or reload loses nothing. */
interface StoredExamState {
  answers: Record<string, DraftAnswer>;
  flagged: Record<string, boolean>;
  index: number;
  /** Question IDs changed on this device but not yet confirmed saved by the server. */
  pending: string[];
}

const STORAGE_PREFIX = "gethub:exam:";
const SAVE_DEBOUNCE_MS = 600;
const SAVE_RETRY_MS = 15_000;
const AUTO_SUBMIT_RETRY_MS = 10_000;

function readStoredExam(examId: string): StoredExamState | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_PREFIX + examId);
    return raw ? (JSON.parse(raw) as StoredExamState) : null;
  } catch {
    return null;
  }
}

function writeStoredExam(examId: string, state: StoredExamState) {
  try {
    window.localStorage.setItem(STORAGE_PREFIX + examId, JSON.stringify(state));
  } catch {
    // Storage full or blocked: the server autosave still covers us.
  }
}

function clearStoredExam(examId: string) {
  try {
    window.localStorage.removeItem(STORAGE_PREFIX + examId);
  } catch {
    // ignore
  }
}

function isAnswered(a?: DraftAnswer): boolean {
  return Boolean(a?.selectedOptionId || (a?.numericText && a.numericText.trim() !== ""));
}

/** The API shape for one answer; neither field set means "unanswered". */
function toSavedAnswer(questionId: string, a?: DraftAnswer): SavedExamAnswer {
  if (a?.selectedOptionId) return { question_id: questionId, selected_option_id: a.selectedOptionId };
  const text = a?.numericText?.trim();
  if (text) {
    const parsed = Number.parseFloat(text);
    if (Number.isFinite(parsed)) return { question_id: questionId, numeric_input: parsed };
  }
  return { question_id: questionId };
}

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, totalSeconds);
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function MockExamRunnerPage() {
  const params = useParams<{ examId: string }>();
  const examId = params.examId;
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();

  const [exam, setExam] = useState<MockExam | null>(null);
  const [course, setCourse] = useState<Course | null>(null);
  const [questions, setQuestions] = useState<PublicQuestion[]>([]);
  const [reviews, setReviews] = useState<GradedQuestionReview[] | null>(null);
  const [breakdown, setBreakdown] = useState<TopicBreakdownItem[]>([]);
  const [remaining, setRemaining] = useState<number>(0);
  const [expired, setExpired] = useState(false);

  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, DraftAnswer>>({});
  const [flagged, setFlagged] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("idle");

  // The deadline is wall-clock time, not a count of timer ticks: Android pauses timers
  // while the screen is off, and a tick-counted clock would hand out free minutes.
  const deadlineRef = useRef<number | null>(null);
  const answersRef = useRef(answers);
  const flaggedRef = useRef(flagged);
  const indexRef = useRef(index);
  const pendingRef = useRef<Set<string>>(new Set());
  const savingRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const submittingRef = useRef(false);
  const lastAutoSubmitRef = useRef(0);
  answersRef.current = answers;
  flaggedRef.current = flagged;
  indexRef.current = index;

  const inProgress = Boolean(exam) && !reviews && !expired && !loading;

  const persistLocal = useCallback(() => {
    if (!examId) return;
    writeStoredExam(examId, {
      answers: answersRef.current,
      flagged: flaggedRef.current,
      index: indexRef.current,
      pending: [...pendingRef.current],
    });
  }, [examId]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace("/login");
      return;
    }
    if (!examId) return;

    api
      .getMockExam(examId)
      .then((res) => {
        setExam(res.exam);
        setCourse(res.course);
        if (res.reviews) {
          setReviews(res.reviews);
          setBreakdown(res.topic_breakdown ?? []);
          clearStoredExam(examId);
          if (res.auto_submitted) {
            toast.info("Time ran out while you were away, so we graded the answers you saved before 00:00.");
          }
          return;
        }
        if (res.expired) {
          setExpired(true);
          clearStoredExam(examId);
          return;
        }

        const qs = res.questions ?? [];
        setQuestions(qs);
        const secs = res.remaining_seconds ?? res.exam.duration_seconds;
        deadlineRef.current = Date.now() + secs * 1000;
        setRemaining(secs);

        // Resume: answers saved on the server, then anything newer left on this phone.
        const restored: Record<string, DraftAnswer> = {};
        for (const a of res.saved_answers ?? []) {
          if (a.selected_option_id) restored[a.question_id] = { selectedOptionId: a.selected_option_id };
          else if (a.numeric_input != null) restored[a.question_id] = { numericText: String(a.numeric_input) };
        }
        const local = readStoredExam(examId);
        if (local) {
          Object.assign(restored, local.answers ?? {});
          pendingRef.current = new Set(local.pending ?? []);
          setFlagged(local.flagged ?? {});
          setIndex(Math.min(Math.max(0, local.index ?? 0), Math.max(0, qs.length - 1)));
        }
        setAnswers(restored);
        if (Object.keys(restored).length > 0) {
          toast.success("Picked up where you left off.");
        }
      })
      .catch((err) => {
        toast.error(err instanceof ApiError ? err.message : "Could not load mock exam.");
      })
      .finally(() => setLoading(false));
  }, [authLoading, user, examId, router]);

  /** Sends every unsaved answer to the server. Safe to call often. */
  const flushSaves = useCallback(async () => {
    if (!examId || savingRef.current || submittingRef.current || pendingRef.current.size === 0) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setSaveState("offline");
      return;
    }
    const ids = [...pendingRef.current];
    pendingRef.current.clear();
    savingRef.current = true;
    setSaveState("saving");
    try {
      const res = await api.saveMockExamAnswers(
        examId,
        ids.map((id) => toSavedAnswer(id, answersRef.current[id]))
      );
      // Re-sync to the server clock if the phone's view has drifted.
      const serverDeadline = Date.now() + res.remaining_seconds * 1000;
      if (deadlineRef.current == null || Math.abs(serverDeadline - deadlineRef.current) > 3000) {
        deadlineRef.current = serverDeadline;
      }
      setSaveState(pendingRef.current.size > 0 ? "saving" : "saved");
    } catch (err) {
      ids.forEach((id) => pendingRef.current.add(id));
      if (err instanceof ApiError && err.status === 410) {
        // The server says time is up; the countdown will submit on its next tick.
        deadlineRef.current = Date.now();
      } else if (err instanceof ApiError && err.status === 409) {
        // Already graded (e.g. submitted from another tab): show the results.
        window.location.reload();
      } else {
        setSaveState("offline");
      }
    } finally {
      savingRef.current = false;
      persistLocal();
    }
  }, [examId, persistLocal]);

  function updateAnswer(questionId: string, draft: DraftAnswer) {
    const next = { ...answersRef.current, [questionId]: draft };
    answersRef.current = next;
    setAnswers(next);
    pendingRef.current.add(questionId);
    persistLocal();
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => void flushSaves(), SAVE_DEBOUNCE_MS);
  }

  // Keep flags and position on the phone too.
  useEffect(() => {
    if (inProgress) persistLocal();
  }, [flagged, index, inProgress, persistLocal]);

  // Retry unsaved answers when the network returns, periodically, and when the app is
  // backgrounded (often the last chance before Android discards the tab).
  useEffect(() => {
    if (!inProgress) return;
    const retry = () => void flushSaves();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") retry();
    };
    window.addEventListener("online", retry);
    document.addEventListener("visibilitychange", onVisibility);
    const interval = setInterval(retry, SAVE_RETRY_MS);
    retry();
    return () => {
      window.removeEventListener("online", retry);
      document.removeEventListener("visibilitychange", onVisibility);
      clearInterval(interval);
    };
  }, [inProgress, flushSaves]);

  // Focus mode: hide the app's navigation while the clock runs, so the notes and other
  // pages are not one tap away mid-exam.
  useEffect(() => {
    if (!inProgress) return;
    const root = document.documentElement;
    root.dataset.focus = "exam";
    return () => {
      delete root.dataset.focus;
    };
  }, [inProgress]);

  // Warn before closing or reloading only while some answers exist on this phone alone.
  useEffect(() => {
    if (!inProgress) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (pendingRef.current.size === 0) return;
      persistLocal();
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [inProgress, persistLocal]);

  const handleSubmit = useCallback(async () => {
    if (!exam || submittingRef.current || reviews) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const payload = questions
        .map((q) => toSavedAnswer(q.id, answersRef.current[q.id]))
        .filter((a) => a.selected_option_id || a.numeric_input != null);

      const res = await api.submitMockExam(exam.id, payload);
      pendingRef.current.clear();
      clearStoredExam(exam.id);
      setExam(res.exam);
      setReviews(res.reviews);
      setBreakdown(res.topic_breakdown);
      if (res.late) {
        toast.warning("Time was already up, so only the answers saved before 00:00 were graded.");
      } else {
        toast.success("Mock exam graded");
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        window.location.reload();
        return;
      }
      toast.error(err instanceof ApiError ? err.message : "Could not submit mock exam. Your answers are saved; we'll retry.");
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }, [exam, reviews, questions]);

  const handleManualSubmit = useCallback(() => {
    const answeredSoFar = questions.filter((q) => isAnswered(answers[q.id])).length;
    const unanswered = questions.length - answeredSoFar;
    if (
      unanswered > 0 &&
      !window.confirm(
        `You still have ${unanswered} unanswered ${unanswered === 1 ? "question" : "questions"}. Submit and grade your exam now?`
      )
    ) {
      return;
    }
    void handleSubmit();
  }, [questions, answers, handleSubmit]);

  // Countdown: recomputed from the deadline on every tick and whenever the phone wakes.
  useEffect(() => {
    if (!inProgress || deadlineRef.current == null) return;
    const tick = () => {
      const secs = Math.max(0, Math.ceil(((deadlineRef.current ?? Date.now()) - Date.now()) / 1000));
      setRemaining(secs);
      if (secs <= 0 && Date.now() - lastAutoSubmitRef.current > AUTO_SUBMIT_RETRY_MS) {
        lastAutoSubmitRef.current = Date.now();
        void handleSubmit();
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [inProgress, handleSubmit]);

  if (authLoading || loading) {
    return <div className="h-96 rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)]" />;
  }

  if (!exam) {
    return (
      <div className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6">
        <p className="font-semibold">Mock exam not found</p>
        <Link href="/dashboard" className="mt-2 inline-block text-sm font-medium text-[var(--accent)]">
          Back to dashboard
        </Link>
      </div>
    );
  }

  // ==================== EXPIRED (nothing saved before time ran out) ====================
  if (expired) {
    return (
      <div className="mx-auto max-w-xl rounded-[28px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 text-center sm:rounded-[32px] sm:p-5">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--warning-soft)] text-[var(--warning)]">
          <Clock className="h-6 w-6" aria-hidden="true" />
        </span>
        <h1 className="mt-4 text-xl font-semibold tracking-tight">Time ran out on this exam</h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)] text-pretty">
          No answers were saved before the clock hit 00:00, so this attempt doesn&apos;t count toward your scores.
        </p>
        <div className="mt-6 grid grid-cols-1 gap-2 min-[380px]:grid-cols-2">
          {course && (
            <Link
              href={`/courses/${course.slug}/mock-exam`}
              className="pressable inline-flex min-h-[44px] items-center justify-center rounded-[12px] bg-[var(--ink-cta)] px-5 text-sm font-medium text-[var(--ink-cta-text)] hover:opacity-90"
            >
              Start a new mock
            </Link>
          )}
          <Link
            href="/tests"
            className="pressable inline-flex min-h-[44px] items-center justify-center rounded-[12px] border border-[var(--border-hairline)] px-5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            Back to tests
          </Link>
        </div>
      </div>
    );
  }

  // ==================== GRADED RESULTS VIEW ====================
  if (reviews) {
    const score = exam.score ?? 0;
    const total = exam.total_questions;
    const pct = total > 0 ? Math.round((score / total) * 100) : 0;

    return (
      <div className="mx-auto max-w-3xl space-y-6">
        {/* Concentric results card: Outer 28px (12+16) / sm: 32px (12+20) -> inner buttons 12px */}
        <div className="rounded-[28px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:rounded-[32px] sm:p-5">
          <div className="flex flex-col-reverse items-start justify-between gap-5 sm:flex-row sm:items-center sm:gap-6">
            <div className="w-full sm:w-auto">
              <Badge variant="accent" className="font-mono">
                {course?.code} · Mock exam graded
              </Badge>
              <h1 className="tabular mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
                You scored {score} / {total}
              </h1>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">
                {pct >= 70
                  ? "Solid performance. Keep sharpening your speed."
                  : "Review the missed steps below and practice the weaker topics."}
              </p>
              <div className="mt-4 grid grid-cols-1 gap-2 min-[380px]:grid-cols-2 sm:flex sm:flex-wrap">
                {course && (
                  <Link
                    href={`/courses/${course.slug}/mock-exam`}
                    className="pressable inline-flex min-h-[44px] items-center justify-center rounded-[12px] bg-[var(--ink-cta)] px-5 text-sm font-medium text-[var(--ink-cta-text)] hover:opacity-90"
                  >
                    Retake new mock
                  </Link>
                )}
                <Link
                  href="/progress"
                  className="pressable inline-flex min-h-[44px] items-center justify-center rounded-[12px] border border-[var(--border-hairline)] px-5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                >
                  View progress
                </Link>
              </div>
            </div>
            <div className="self-center sm:self-auto">
              <ProgressArc percentage={pct} size={100} strokeWidth={9} />
            </div>
          </div>

          {/* Score Breakdown By Topic */}
          {breakdown.length > 0 && (
            <div className="mt-6 border-t border-[var(--border-hairline)] pt-5">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">Score breakdown by topic</h2>
              <div className="mt-3 space-y-3">
                {breakdown.map((b) => (
                  <div key={b.topic_id} className="rounded-[12px] bg-[var(--bg-canvas)] p-3.5">
                    <div className="flex items-center justify-between text-xs font-medium">
                      <span className="text-[var(--text-primary)]">{b.topic_title}</span>
                      <span className="tabular font-mono text-[var(--text-secondary)]">
                        {b.correct}/{b.total} ({b.accuracy_pct}%)
                      </span>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--border-hairline)]">
                      <div
                        className={cn(
                          "h-full w-full origin-left rounded-full",
                          b.accuracy_pct >= 70 ? "bg-[var(--success)]" : "bg-[var(--accent)]"
                        )}
                        style={{ transform: `scaleX(${b.accuracy_pct / 100})` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Question-by-question solutions */}
        <section className="space-y-4">
          <h2 className="text-lg font-semibold tracking-tight">Full solutions review</h2>
          {reviews.map((rev, idx) => (
            <article
              key={rev.question.id}
              className="rounded-[22px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold text-[var(--text-muted)]">
                  Question {idx + 1}
                </span>
                <Badge variant={rev.is_correct ? "success" : "danger"}>
                  {rev.is_correct ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" /> Correct
                    </>
                  ) : (
                    <>
                      <XCircle className="h-3.5 w-3.5" /> Incorrect
                    </>
                  )}
                </Badge>
              </div>
              <div className="math-scroll-x mt-3 text-sm font-medium leading-relaxed text-[var(--text-primary)]">
                <MathText text={rev.question.prompt_md} />
              </div>

              {rev.question.question_type === "numeric" && (
                <p className="tabular mt-2 font-mono text-xs text-[var(--text-secondary)]">
                  Your answer: <strong>{rev.numeric_input ?? "Unanswered"}</strong> · Expected:{" "}
                  <strong className="text-[var(--success)]">
                    {rev.numeric_answer} {rev.question.numeric_unit}
                  </strong>
                </p>
              )}

              {rev.question.question_type === "mcq" && rev.question.options && (
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {rev.question.options.map((opt) => {
                    const isRight = rev.correct_option_id === opt.id;
                    const isMine = rev.selected_option_id === opt.id;
                    return (
                      <div
                        key={opt.id}
                        className={cn(
                          "math-scroll-x min-w-0 rounded-xl border px-3 py-2 text-xs",
                          isRight
                            ? "border-[var(--success)] bg-[var(--success-soft)] font-semibold"
                            : isMine
                              ? "border-[var(--danger)] bg-[var(--danger-soft)]"
                              : "border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
                        )}
                      >
                        <span className="mr-1.5 font-mono font-bold">{opt.label}.</span>
                        <MathText text={opt.content_md} />
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="math-scroll-x mt-4 rounded-xl bg-[var(--bg-canvas)] p-3.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                <p className="mb-1 font-mono text-[10px] font-bold uppercase text-[var(--text-muted)]">
                  Solution
                </p>
                <MathText text={rev.solution_md} />
              </div>
            </article>
          ))}
        </section>
      </div>
    );
  }

  // ==================== ACTIVE TIMED EXAM RUNNER ====================
  const current = questions[index];
  if (!current) return null;

  const curAnswer = answers[current.id] ?? {};
  const answeredCount = questions.filter((q) => isAnswered(answers[q.id])).length;
  const saveLabel =
    saveState === "saving"
      ? "Saving…"
      : saveState === "saved"
        ? "Saved"
        : saveState === "offline"
          ? "Saved on phone"
          : null;
  const hasOptionImages = Boolean(current.options?.some((o) => o.image_url));

  const navigatorGrid = (
    <div className="grid grid-cols-5 gap-2">
      {questions.map((q, i) => {
        const answered = isAnswered(answers[q.id]);
        const isFlagged = Boolean(flagged[q.id]);
        const isCurrent = i === index;
        return (
          <button
            key={q.id}
            type="button"
            onClick={() => {
              setIndex(i);
              setDrawerOpen(false);
            }}
            className={cn(
              "tabular pressable flex h-11 items-center justify-center rounded-[12px] border font-mono text-xs font-bold cursor-pointer",
              isCurrent
                ? "border-2 border-[var(--ink-cta)] bg-[var(--ink-cta)] text-[var(--ink-cta-text)]"
                : isFlagged
                  ? "border-[var(--warning)] bg-[var(--warning-soft)] text-[var(--warning)]"
                  : answered
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                    : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]"
            )}
          >
            {i + 1}
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      {/* Main Question Area */}
      <div className="space-y-4 lg:col-span-8">
        {/* Concentric Sticky Exam Top Strip: Outer 20px = Inner 12px + Padding 8px (p-2) */}
        <div className="translucent-chrome sticky top-[57px] z-20 flex flex-wrap items-center justify-between gap-2 rounded-[20px] border border-[var(--border-hairline)] bg-[var(--bg-surface)]/95 p-2 shadow-2xs backdrop-blur-md md:top-4">
          <div className="min-w-0 px-1.5">
            <span className="font-mono text-xs font-bold text-[var(--accent)]">{course?.code}</span>
            <span className="tabular ml-1.5 text-xs text-[var(--text-muted)] sm:ml-2">
              Q{index + 1}/{questions.length} · {answeredCount} done
              {saveLabel && (
                <span
                  className={cn(
                    "ml-1.5",
                    saveState === "offline" ? "text-[var(--warning)]" : "text-[var(--text-muted)]"
                  )}
                  aria-live="polite"
                >
                  · {saveLabel}
                </span>
              )}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <span
              className={cn(
                "tabular inline-flex min-h-[38px] items-center gap-1.5 rounded-[12px] px-3 py-1 font-mono text-xs font-bold",
                remaining <= 60
                  ? "bg-[var(--danger-soft)] text-[var(--danger)]"
                  : "bg-[var(--bg-subtle)] text-[var(--text-primary)]"
              )}
            >
              <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {formatClock(remaining)}
            </span>

            {/* Mobile Vaul Bottom Sheet Question Navigator */}
            <Drawer.Root open={drawerOpen} onOpenChange={setDrawerOpen}>
              <Drawer.Trigger asChild>
                <button
                  type="button"
                  className="pressable inline-flex min-h-[38px] items-center gap-1.5 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 text-xs font-semibold hover:bg-[var(--bg-subtle)] lg:hidden cursor-pointer"
                >
                  <Grid2x2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Map
                </button>
              </Drawer.Trigger>
              <Drawer.Portal>
                <Drawer.Overlay className="fixed inset-0 z-40 bg-black/40" />
                {/* Concentric drawer: Outer 28px = Inner 12px + Padding 16px (p-4) */}
                <Drawer.Content className="safe-bottom fixed inset-x-0 bottom-0 z-50 max-h-[82dvh] overflow-y-auto overscroll-contain rounded-t-[28px] border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
                  <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-[var(--border-strong)]" />
                  <Drawer.Title className="text-sm font-bold text-[var(--text-primary)]">
                    Question Navigator ({answeredCount}/{questions.length} answered)
                  </Drawer.Title>
                  <div className="mt-4">{navigatorGrid}</div>
                  <Button
                    type="button"
                    variant="accent"
                    disabled={submitting}
                    onClick={() => {
                      setDrawerOpen(false);
                      handleManualSubmit();
                    }}
                    className="mt-5 w-full"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                    {submitting ? "Grading…" : "Submit & grade exam"}
                  </Button>
                </Drawer.Content>
              </Drawer.Portal>
            </Drawer.Root>
          </div>
        </div>

        {/* Concentric Question Card: Outer 28px (12+16) / sm: 32px (12+20) -> Flag, MCQ options, inputs, footer buttons 12px */}
        <div className="rounded-[28px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:rounded-[32px] sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <Badge variant="neutral" className="capitalize">
              {current.difficulty} · Objective
            </Badge>
            <button
              type="button"
              onClick={() => setFlagged((f) => ({ ...f, [current.id]: !f[current.id] }))}
              className={cn(
                "pressable inline-flex min-h-[40px] items-center gap-1.5 rounded-[12px] px-3.5 text-xs font-semibold cursor-pointer",
                flagged[current.id]
                  ? "bg-[var(--warning-soft)] text-[var(--warning)]"
                  : "bg-[var(--bg-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              <Flag className="h-3.5 w-3.5" aria-hidden="true" />
              {flagged[current.id] ? "Flagged" : "Flag"}
            </button>
          </div>

          <div className="math-scroll-x mt-4 text-base font-medium leading-relaxed text-[var(--text-primary)]">
            <MathText text={current.prompt_md} />
          </div>

          {current.prompt_image_url && (
            <div className="mt-4 overflow-hidden rounded-[12px] border border-[var(--border-hairline)] bg-white p-2">
              <ResilientImage
                src={current.prompt_image_url}
                alt="Question diagram"
                width={560}
                height={340}
                decoding="async"
                className="mx-auto max-h-56 w-auto max-w-full object-contain"
              />
            </div>
          )}

          {current.question_type === "mcq" && current.options && (
            <div
              className={cn(
                "mt-5 grid gap-2.5",
                hasOptionImages ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"
              )}
            >
              {current.options.map((opt) => {
                const selected = curAnswer.selectedOptionId === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateAnswer(current.id, { selectedOptionId: opt.id })}
                    className={cn(
                      "pressable flex min-h-[54px] flex-col items-start gap-2 rounded-[12px] border p-3.5 text-left cursor-pointer",
                      selected
                        ? "border-2 border-[var(--accent)] bg-[var(--accent-soft)]"
                        : "border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--border-strong)]"
                    )}
                  >
                    <div className="flex w-full min-w-0 items-center gap-3">
                      <span
                        className={cn(
                          "flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold",
                          selected
                            ? "bg-[var(--accent)] text-white"
                            : "bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)]"
                        )}
                      >
                        {opt.label}
                      </span>
                      {opt.content_md && (
                        <span className="math-scroll-x min-w-0 flex-1 text-sm font-medium text-[var(--text-primary)]">
                          <MathText text={opt.content_md} />
                        </span>
                      )}
                    </div>
                    {opt.image_url && (
                      <ResilientImage
                        src={opt.image_url}
                        alt={`Option ${opt.label}`}
                        width={360}
                        height={220}
                        decoding="async"
                        className="h-auto w-full rounded-[8px] border border-[var(--border-hairline)] bg-white p-1"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {current.question_type === "numeric" && (
            <div className="mt-5">
              <label htmlFor="exam-numeric-answer" className="block text-xs font-semibold text-[var(--text-secondary)]">
                Enter your calculated numeric value
              </label>
              <div className="mt-2 flex items-center gap-2">
                <input
                  id="exam-numeric-answer"
                  name="numeric_answer"
                  type="text"
                  inputMode="decimal"
                  enterKeyHint="next"
                  autoComplete="off"
                  spellCheck={false}
                  value={curAnswer.numericText ?? ""}
                  onChange={(e) => updateAnswer(current.id, { numericText: e.target.value })}
                  placeholder="e.g. 42.5…"
                  className="tabular min-h-[48px] min-w-0 flex-1 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 font-mono text-base text-[var(--text-primary)] sm:px-4"
                />
                {current.numeric_unit && (
                  <span className="shrink-0 rounded-[12px] bg-[var(--bg-subtle)] px-3 py-3 font-mono text-xs font-semibold text-[var(--text-secondary)] sm:px-3.5 sm:text-sm">
                    {current.numeric_unit}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Prev / Next / Submit Footer */}
          <div className="mt-6 flex items-center justify-between gap-2 border-t border-[var(--border-hairline)] pt-4">
            <Button
              type="button"
              variant="secondary"
              disabled={index === 0}
              onClick={() => setIndex((i) => Math.max(0, i - 1))}
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Prev
            </Button>

            {index + 1 < questions.length ? (
              <Button
                type="button"
                variant="ink"
                onClick={() => setIndex((i) => i + 1)}
                className="flex-1 sm:flex-initial"
              >
                Next
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            ) : (
              <Button
                type="button"
                variant="accent"
                disabled={submitting}
                onClick={handleManualSubmit}
                className="flex-1 sm:flex-initial"
              >
                <Send className="h-4 w-4" aria-hidden="true" />
                {submitting ? "Grading…" : "Submit exam"}
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Concentric Desktop Right-Side Navigator Panel: Outer 28px = Inner 12px + Padding 16px (p-4) */}
      <aside className="hidden lg:col-span-4 lg:block">
        <div className="sticky top-20 rounded-[28px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4">
          <h2 className="text-sm font-bold text-[var(--text-primary)]">Question Navigator</h2>
          <p className="tabular mt-1 text-xs text-[var(--text-muted)]">
            {answeredCount} of {questions.length} answered
          </p>
          <div className="mt-4">{navigatorGrid}</div>
          <Button
            type="button"
            variant="accent"
            disabled={submitting}
            onClick={handleManualSubmit}
            className="mt-4 w-full"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            {submitting ? "Grading…" : "Submit & grade exam"}
          </Button>
        </div>
      </aside>
    </div>
  );
}
