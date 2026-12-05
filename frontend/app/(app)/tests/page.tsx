"use client";

import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Layers,
  PenTool,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useAuth } from "@/components/providers";
import { Counter } from "@/components/reactbits/counter";
import GradientText from "@/components/reactbits/gradient-text";
import { SpotlightCard } from "@/components/reactbits/spotlight-card";
import TiltedCard from "@/components/reactbits/tilted-card";
import { Badge } from "@/components/ui/badge";
import { ResilientImage } from "@/components/ui/resilient-image";
import { ApiError, api } from "@/lib/api";
import { cn } from "@/lib/cn";
import { isExamTimeUp } from "@/lib/exam";
import {
  COURSE_TOPICS_FALLBACK,
  COURSES,
  PRACTICE_HIGHLIGHTS,
} from "@/lib/config";
import type { DashboardPayload } from "@/lib/types";

const EXAM_PRESETS = [
  { id: "quick", label: "Quick quiz", questions: 5, minutes: 8 },
  { id: "midterm", label: "Mid-sem CBT", questions: 10, minutes: 15 },
  { id: "full", label: "Full mock", questions: 15, minutes: 25 },
] as const;

const ORANGE_GRADIENT = ["#EA580C", "#FB923C", "#F59E0B", "#EA580C"];

const TOTAL_TOPICS = Object.values(COURSE_TOPICS_FALLBACK).reduce((sum, list) => sum + list.length, 0);

export default function TestsHubPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [selectedCourse, setSelectedCourse] = useState<string>("all");
  const [presetByCourse, setPresetByCourse] = useState<Record<string, string>>({
    "get-205": "midterm",
    "get-207": "midterm",
    "get-209": "midterm",
  });
  const [launchingSlug, setLaunchingSlug] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading || !user) return;
    api
      .dashboard()
      .then(setData)
      .catch(() => {});
  }, [authLoading, user]);

  async function handleQuickStartExam(courseSlug: string) {
    if (!user) {
      router.push("/login");
      return;
    }
    const presetId = presetByCourse[courseSlug] ?? "midterm";
    const preset = EXAM_PRESETS.find((p) => p.id === presetId) ?? EXAM_PRESETS[1];

    setLaunchingSlug(courseSlug);
    try {
      const res = await api.startMockExam(courseSlug, {
        question_count: preset.questions,
        duration_seconds: preset.minutes * 60,
      });
      router.push(`/mock-exams/${res.exam.id}`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not start mock exam");
      setLaunchingSlug(null);
    }
  }

  const visibleCourses =
    selectedCourse === "all"
      ? COURSES
      : COURSES.filter((c) => c.slug === selectedCourse);

  const visibleFigureDrills =
    selectedCourse === "all"
      ? PRACTICE_HIGHLIGHTS
      : PRACTICE_HIGHLIGHTS.filter((d) => d.courseSlug === selectedCourse);

  const submittedExams = (data?.recent_exams ?? []).filter(
    (ex) => ex.submitted_at && ex.score != null && ex.total_questions > 0
  );
  const avgMockPct =
    submittedExams.length > 0
      ? Math.round(
          submittedExams.reduce((sum, ex) => sum + ((ex.score ?? 0) / ex.total_questions) * 100, 0) /
            submittedExams.length
        )
      : null;

  const statsMap = new Map(
    (data?.topic_stats ?? []).map((s) => [s.topic_id, s])
  );

  return (
    <div className="space-y-7">
      {/* Header + Course Scope Switcher */}
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
            Tests, topic drills, and{" "}
            <GradientText colors={ORANGE_GRADIENT} animationSpeed={7} className="font-bold">
              mock exams
            </GradientText>
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-[var(--text-secondary)] text-pretty">
            Two study modes: <strong className="font-medium text-[var(--text-primary)]">untimed topic drills</strong> with instant step-by-step solutions, and <strong className="font-medium text-[var(--text-primary)]">timed mock exams</strong> graded automatically on submission.
          </p>
        </div>

        {/* Concentric Course Scope Tray: Outer 16px = Inner 12px + Padding 4px (p-1) */}
        <div className="-mx-4 overflow-x-auto px-4 pb-0.5 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
          <div className="inline-flex w-max gap-1 rounded-[16px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1">
            <button
              type="button"
              onClick={() => setSelectedCourse("all")}
              className={cn(
                "pressable min-h-[40px] shrink-0 whitespace-nowrap rounded-[12px] px-3.5 text-xs font-medium cursor-pointer",
                selectedCourse === "all"
                  ? "bg-[var(--ink-cta)] text-[var(--ink-cta-text)]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
              )}
            >
              All courses
            </button>
            {COURSES.map((c) => (
              <button
                key={c.slug}
                type="button"
                onClick={() => setSelectedCourse(c.slug)}
                className={cn(
                  "pressable min-h-[40px] shrink-0 whitespace-nowrap rounded-[12px] px-3.5 font-mono text-xs font-medium cursor-pointer",
                  selectedCourse === c.slug
                    ? "bg-[var(--ink-cta)] text-[var(--ink-cta-text)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                )}
              >
                {c.code}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* ==================== 0. AT-A-GLANCE STATS (SpotlightCard + Counter) ==================== */}
      <section aria-label="Practice stats" className="grid grid-cols-3 gap-2.5 sm:gap-3">
        {[
          { label: "Topics to drill", value: TOTAL_TOPICS, suffix: "" },
          { label: "Practice accuracy", value: user && data ? data.summary.overall_accuracy : null, suffix: "%" },
          { label: "Avg. mock score", value: avgMockPct, suffix: "%" },
        ].map((stat, i) => (
          <SpotlightCard
            key={stat.label}
            spotlightSize={200}
            className="rounded-[20px] bg-[var(--bg-surface)] p-3 sm:p-4"
          >
            <p className="truncate text-[11px] text-[var(--text-muted)] sm:text-xs">{stat.label}</p>
            <p className="tabular mt-1 text-xl font-bold tracking-tight text-[var(--text-primary)] sm:text-2xl">
              {stat.value == null ? (
                <span className="text-[var(--text-muted)]">—</span>
              ) : i === 0 ? (
                <GradientText colors={ORANGE_GRADIENT} animationSpeed={6}>
                  <Counter value={stat.value} suffix={stat.suffix} />
                </GradientText>
              ) : (
                <Counter value={stat.value} suffix={stat.suffix} />
              )}
            </p>
          </SpotlightCard>
        ))}
      </section>

      {/* ==================== 1. TIMED MOCK EXAMS ==================== */}
      <section aria-labelledby="mock-exams-heading">
        <h2
          id="mock-exams-heading"
          className="text-lg font-semibold tracking-tight text-[var(--text-primary)]"
        >
          Timed mock exams
        </h2>
        <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
          Pick a length and start. Solutions unlock after you submit.
        </p>

        <ul className="mt-3 divide-y divide-[var(--border-hairline)] rounded-[20px] border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
          {visibleCourses.map((course) => {
            const activePresetId = presetByCourse[course.slug] ?? "midterm";
            const isLaunching = launchingSlug === course.slug;

            return (
              <li
                key={course.slug}
                className="flex flex-col gap-3 p-4 md:flex-row md:items-center md:gap-5"
              >
                <div className="min-w-0 md:flex-1">
                  <p translate="no" className="text-xs font-medium text-[var(--accent)]">
                    {course.code}
                  </p>
                  <p className="truncate text-sm font-semibold text-[var(--text-primary)]">
                    {course.title}
                  </p>
                </div>

                <div
                  role="radiogroup"
                  aria-label={`Exam length for ${course.code}`}
                  className="grid grid-cols-3 gap-0.5 rounded-[12px] bg-[var(--bg-subtle)] p-0.5 md:inline-grid"
                >
                  {EXAM_PRESETS.map((preset) => {
                    const selected = activePresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        title={preset.label}
                        onClick={() =>
                          setPresetByCourse((prev) => ({ ...prev, [course.slug]: preset.id }))
                        }
                        className={cn(
                          "tabular min-h-[36px] cursor-pointer whitespace-nowrap rounded-[10px] px-3 text-xs font-medium transition-colors duration-150",
                          selected
                            ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[0_1px_2px_rgba(0,0,0,0.08)] dark:bg-[var(--border-strong)]"
                            : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        )}
                      >
                        {preset.questions} Q · {preset.minutes} min
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    disabled={Boolean(launchingSlug)}
                    onClick={() => handleQuickStartExam(course.slug)}
                    className="pressable inline-flex min-h-[40px] flex-1 cursor-pointer items-center justify-center rounded-[12px] bg-[var(--ink-cta)] px-5 text-sm font-medium text-[var(--ink-cta-text)] hover:opacity-90 disabled:opacity-60 md:flex-none"
                  >
                    {isLaunching ? "Starting…" : "Start"}
                  </button>
                  <Link
                    href={`/courses/${course.slug}/mock-exam`}
                    className="inline-flex min-h-[40px] items-center px-2 text-sm text-[var(--text-secondary)] underline-offset-4 hover:text-[var(--text-primary)] hover:underline"
                  >
                    Custom
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {/* ==================== 2. TOPIC-BY-TOPIC DRILL MATRIX ==================== */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
              Practice drills by topic
            </h2>
          </div>
          <span className="text-xs text-[var(--text-muted)]">
            Instant grading with worked steps after every question
          </span>
        </div>

        <div className="space-y-4">
          {visibleCourses.map((course) => {
            const topics = COURSE_TOPICS_FALLBACK[course.slug] ?? [];
            return (
              <div
                key={course.slug}
                className="rounded-[24px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-3">
                  <div className="flex items-center gap-2.5">
                    <Badge variant="accent" className="font-mono">
                      {course.code}
                    </Badge>
                    <h3 className="text-base font-semibold text-[var(--text-primary)]">
                      {course.title}
                    </h3>
                  </div>
                  <Link
                    href={`/courses/${course.slug}`}
                    className="inline-flex min-h-[40px] items-center text-xs font-medium text-[var(--accent)] hover:underline"
                  >
                    Course overview →
                  </Link>
                </div>

                <div className="mt-3.5 grid gap-3 md:grid-cols-3">
                  {topics.map((topic) => {
                    const st = statsMap.get(topic.id);
                    const attempted = (st?.attempts_count ?? 0) > 0;
                    const acc = st?.accuracy_pct ?? 0;

                    return (
                      /* Concentric topic drill card: Outer 24px = Inner 12px + Padding 12px (p-3) */
                      <SpotlightCard
                        key={topic.id}
                        spotlightSize={220}
                        className="flex flex-col justify-between rounded-[24px] bg-[var(--bg-canvas)] p-3"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="tabular font-mono text-xs font-medium text-[var(--accent)]">
                              Topic {String(topic.display_order).padStart(2, "0")}
                            </span>
                            {attempted ? (
                              <Badge
                                variant={acc >= 70 ? "success" : "danger"}
                                className="tabular font-mono"
                              >
                                {acc >= 70 ? (
                                  <>
                                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> {acc}%
                                  </>
                                ) : (
                                  `${acc}% · Review`
                                )}
                              </Badge>
                            ) : topic.question_count > 0 ? (
                              <Badge variant="neutral" className="tabular font-mono">
                                {topic.question_count} Qs
                              </Badge>
                            ) : null}
                          </div>

                          <h4 className="mt-2 text-sm font-semibold leading-snug text-[var(--text-primary)]">
                            {topic.title}
                          </h4>
                          {topic.ccmas_ref && (
                            <p className="mt-1 line-clamp-2 text-xs text-[var(--text-muted)]">
                              {topic.ccmas_ref}
                            </p>
                          )}
                        </div>

                        <div className="mt-4 flex items-center gap-2 border-t border-[var(--border-hairline)] pt-3">
                          <Link
                            href={`/practice/${topic.id}`}
                            className="pressable inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-[12px] bg-[var(--ink-cta)] px-3.5 text-xs font-medium text-[var(--ink-cta-text)] hover:opacity-90"
                          >
                            <PenTool className="h-4 w-4 shrink-0" aria-hidden="true" />
                            Practice
                          </Link>
                          <Link
                            href={`/courses/${course.slug}/${topic.slug}`}
                            className="pressable inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                            title="Read topic notes"
                          >
                            <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                            Notes
                          </Link>
                        </div>
                      </SpotlightCard>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* ==================== 3. DIAGRAM PRACTICE PROBLEMS + RECENT SCRIPTS ==================== */}
      <div className="grid gap-5 lg:grid-cols-12">
        <section className="rounded-[28px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 lg:col-span-8">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-[var(--accent)]">
                Visual practice
              </p>
              <h2 className="mt-0.5 text-base font-semibold text-[var(--text-primary)]">
                Diagram-backed problems
              </h2>
            </div>
            <Layers className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {visibleFigureDrills.slice(0, 6).map((drill) => (
              <Link
                key={drill.id}
                href={`/practice/${drill.topicId}`}
                className="pressable flex flex-col justify-between rounded-[20px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 transition-colors hover:border-[var(--accent-border)]"
              >
                <div>
                  {drill.figureImage && (
                    /* React Bits TiltedCard: the figure tilts toward the pointer with a soft glare */
                    <TiltedCard
                      containerHeight="140px"
                      containerWidth="100%"
                      imageHeight="140px"
                      imageWidth="100%"
                      radius={12}
                      rotateAmplitude={10}
                      scaleOnHover={1.04}
                      glare={0.25}
                      shadow={0.25}
                      showTooltip={false}
                      gyroscope={false}
                      intro={false}
                      flipOnClick={false}
                      className="mb-3"
                    >
                      <div className="absolute inset-0 flex items-center justify-center border border-[var(--border-hairline)] bg-white p-2 [border-radius:inherit]">
                        <ResilientImage
                          src={drill.figureImage}
                          alt={drill.title}
                          width={400}
                          height={240}
                          loading="lazy"
                          decoding="async"
                          className="max-h-full w-auto max-w-full object-contain"
                        />
                      </div>
                    </TiltedCard>
                  )}
                  <div className="flex items-center justify-between gap-1.5">
                    <Badge variant="accent" className="font-mono">
                      <span translate="no">{drill.courseCode}</span>
                    </Badge>
                    <span className="truncate text-xs text-[var(--text-muted)]">
                      {drill.topicLabel}
                    </span>
                  </div>
                  <h3 className="mt-2 text-xs font-semibold leading-snug text-[var(--text-primary)] sm:text-sm">
                    {drill.title}
                  </h3>
                </div>
                <span className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)]">
                  Solve problem <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </Link>
            ))}
          </div>
        </section>

        {/* Recent Graded Exam Scripts */}
        <aside className="rounded-[28px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 sm:p-5 lg:col-span-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[var(--text-primary)]">
              Recent exam scripts
            </h2>
            <ClipboardCheck className="h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
          </div>

          {!user ? (
            <div className="mt-4 rounded-[24px] bg-[var(--bg-canvas)] p-3 text-xs text-[var(--text-secondary)]">
              <p className="px-1">Sign in to save your graded exam scripts and track weak topics automatically.</p>
              <Link
                href="/login"
                className="pressable mt-3 inline-flex min-h-[40px] w-full items-center justify-center rounded-[12px] bg-[var(--ink-cta)] px-4 font-medium text-[var(--ink-cta-text)] hover:opacity-90"
              >
                Log in →
              </Link>
            </div>
          ) : !data || data.recent_exams.length === 0 ? (
            <p className="mt-3 text-xs leading-relaxed text-[var(--text-secondary)]">
              No timed mock exams submitted yet. Pick a preset above to start your first paper.
            </p>
          ) : (
            <ul className="mt-4 space-y-2">
              {data.recent_exams.slice(0, 6).map((ex) => {
                const pct =
                  ex.score != null && ex.total_questions > 0
                    ? Math.round((ex.score / ex.total_questions) * 100)
                    : null;
                return (
                  <li key={ex.id}>
                    <Link
                      href={`/mock-exams/${ex.id}`}
                      className="pressable hover-lift flex items-center justify-between gap-2 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3"
                    >
                      <div className="min-w-0">
                        <span className="font-mono text-xs font-medium text-[var(--accent)]">
                          {ex.course_code}
                        </span>
                        <p className="tabular mt-0.5 flex items-center gap-1 text-xs font-medium text-[var(--text-primary)]">
                          <Clock className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                          {ex.total_questions} Qs · {Math.round(ex.duration_seconds / 60)}m
                        </p>
                      </div>
                      <Badge
                        variant={pct != null && pct >= 70 ? "success" : "neutral"}
                        className="tabular font-mono"
                      >
                        {ex.submitted_at ? `${ex.score}/${ex.total_questions} (${pct}%)` : isExamTimeUp(ex) ? "Time up" : "Resume"}
                      </Badge>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>
      </div>
    </div>
  );
}
