"use client";

import {
  CheckCircle2,
  ClipboardCheck,
  Eye,
  GraduationCap,
  MonitorSmartphone,
  PenLine,
  UserPlus,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { BarList, ColumnChart, LineChart, Meter } from "@/components/charts";
import { Avatar, Badge, Card, ErrorNote, PageHeader, Segmented, Skeleton, StatTile } from "@/components/ui";
import { api, type DayPoint, type OnlinePayload, type Overview, type TestRow, type UserRow } from "@/lib/api";
import { ago, dayLabel, num, pageName, pct, pctValue } from "@/lib/format";

type Metric = "active_users" | "signups" | "visitors" | "attempts" | "tests_started";

const METRICS: { value: Metric; label: string; unit: string }[] = [
  { value: "active_users", label: "Active users", unit: "active users" },
  { value: "signups", label: "Sign-ups", unit: "new users" },
  { value: "visitors", label: "Visitors", unit: "visitors" },
  { value: "attempts", label: "Practice answers", unit: "answers" },
  { value: "tests_started", label: "Tests", unit: "tests started" },
];

const RANGES = [
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
] as const;

function subFor(metric: Metric, p: DayPoint | undefined): string | undefined {
  if (!p) return undefined;
  if (metric === "attempts") return p.attempts ? `${pct(p.correct, p.attempts)} correct` : undefined;
  if (metric === "tests_started") return p.tests_started ? `${num(p.tests_submitted)} submitted` : undefined;
  if (metric === "visitors") return p.page_views ? `${num(p.page_views)} page views` : undefined;
  return undefined;
}

export default function OverviewPage() {
  const [range, setRange] = useState<(typeof RANGES)[number]["value"]>("30");
  const [metric, setMetric] = useState<Metric>("active_users");
  const [data, setData] = useState<Overview | null>(null);
  const [online, setOnline] = useState<OnlinePayload | null>(null);
  const [recentUsers, setRecentUsers] = useState<UserRow[]>([]);
  const [recentTests, setRecentTests] = useState<TestRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [ov, on, us, ts] = await Promise.all([
        api.overview(Number(range)),
        api.online(),
        api.users({ sort: "newest", limit: 6 }),
        api.tests({ limit: 6 }),
      ]);
      setData(ov);
      setOnline(on);
      setRecentUsers(us.users);
      setRecentTests(ts.tests);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load analytics.");
    }
  }, [range]);

  useEffect(() => {
    void load();
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 60_000);
    return () => window.clearInterval(t);
  }, [load]);

  // The online count moves fastest: refresh it every 15 seconds.
  useEffect(() => {
    const t = window.setInterval(() => {
      if (document.visibilityState === "visible") api.online().then(setOnline).catch(() => {});
    }, 15_000);
    return () => window.clearInterval(t);
  }, []);

  const meta = METRICS.find((m) => m.value === metric)!;
  const points = useMemo(
    () =>
      (data?.series ?? []).map((p) => ({
        label: dayLabel(p.day),
        title: dayLabel(p.day, true),
        value: p[metric],
      })),
    [data, metric]
  );
  const rangeTotal = points.reduce((s, p) => s + p.value, 0);

  const t = data?.totals;

  return (
    <>
      <PageHeader
        title="Overview"
        subtitle={
          data ? `Updated ${new Date(data.generated_at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })} · refreshes every minute · times in WAT` : "Loading analytics…"
        }
        action={<Segmented label="Date range" value={range} options={[...RANGES]} onChange={setRange} />}
      />

      {error && (
        <div className="mb-4">
          <ErrorNote message={error} onRetry={load} />
        </div>
      )}

      {/* Headline numbers */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {t ? (
          <>
            <StatTile
              label="Online now"
              live
              value={online?.total ?? t.online_now}
              detail={`${num(online?.signed_in ?? t.online_signed_in)} signed in · ${num(online?.guests ?? t.online_now - t.online_signed_in)} guests`}
            />
            <StatTile label="Registered users" icon={Users} value={t.total_users} detail={`+${num(t.new_users_today)} today · +${num(t.new_users_7d)} this week`} />
            <StatTile label="Active today" icon={UserPlus} value={t.active_today} detail={`${num(t.active_7d)} this week · ${num(t.active_30d)} in 30 days`} />
            <StatTile label="Tests taken" icon={ClipboardCheck} value={t.tests_started} detail={`${num(t.tests_submitted)} submitted · ${num(t.tests_today)} today`} />
            <StatTile label="Practice answers" icon={PenLine} value={t.total_attempts} detail={`${pct(t.correct_attempts, t.total_attempts)} correct · ${num(t.attempts_today)} today`} />
            <StatTile label="Average test score" icon={GraduationCap} value={pctValue(t.avg_test_score_pct)} detail={`across ${num(t.tests_submitted)} submitted tests`} />
            <StatTile label="Visitors today" icon={Eye} value={t.visitors_today} detail={`${num(t.page_views_today)} page views`} />
            <StatTile label="Topics completed" icon={CheckCircle2} value={t.topics_completed} detail={`${num(t.published_questions)} questions live · ${num(t.draft_questions)} drafts`} />
          </>
        ) : (
          Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-[104px] rounded-[20px]" />)
        )}
      </div>

      {/* Trend */}
      <Card
        className="mt-3"
        title={meta.label}
        subtitle={data ? `${num(rangeTotal)} ${meta.unit === "active users" ? "user-days active" : meta.unit} in the last ${data.days} days` : undefined}
        action={
          <div className="hidden sm:block">
            <Segmented label="Metric" value={metric} options={METRICS} onChange={setMetric} />
          </div>
        }
      >
        <div className="mb-3 sm:hidden">
          <Segmented label="Metric" value={metric} options={METRICS} onChange={setMetric} />
        </div>
        {data ? (
          <LineChart
            points={points}
            unit={meta.unit}
            caption={`${meta.label} per day, last ${data.days} days`}
            subFor={(i) => subFor(metric, data.series[i])}
          />
        ) : (
          <Skeleton className="h-[220px]" />
        )}
      </Card>

      <div className="mt-3 grid gap-3 xl:grid-cols-[minmax(0,1fr)_340px]">
        {/* Courses */}
        <Card title="Courses" subtitle="Practice and test results per course, all time" bodyClassName="px-0 sm:px-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-[13px]">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] text-xs text-[var(--text-muted)]">
                  <th scope="col" className="px-4 pb-2 font-medium sm:px-5">Course</th>
                  <th scope="col" className="px-3 pb-2 text-right font-medium">Learners</th>
                  <th scope="col" className="px-3 pb-2 text-right font-medium">Answers</th>
                  <th scope="col" className="px-3 pb-2 font-medium">Accuracy</th>
                  <th scope="col" className="px-3 pb-2 text-right font-medium">Tests</th>
                  <th scope="col" className="px-3 pb-2 font-medium">Avg score</th>
                  <th scope="col" className="px-4 pb-2 text-right font-medium sm:px-5">Questions</th>
                </tr>
              </thead>
              <tbody>
                {(data?.courses ?? []).map((c) => (
                  <tr key={c.code} className="border-b border-[var(--border-hairline)] last:border-0">
                    <td className="px-4 py-3 sm:px-5">
                      <p className="font-semibold text-[var(--text-primary)]">{c.code}</p>
                      <p className="max-w-[220px] truncate text-xs text-[var(--text-muted)]">{c.title}</p>
                    </td>
                    <td className="tabular px-3 py-3 text-right">{num(c.learners)}</td>
                    <td className="tabular px-3 py-3 text-right">{num(c.attempts)}</td>
                    <td className="px-3 py-3">
                      <Meter value={c.attempts ? (c.correct / c.attempts) * 100 : null} label="Share of practice answers that were correct" />
                    </td>
                    <td className="tabular px-3 py-3 text-right">
                      {num(c.tests_started)}
                      <span className="text-[var(--text-muted)]"> / {num(c.tests_submitted)}</span>
                    </td>
                    <td className="px-3 py-3">
                      <Meter value={c.avg_score_pct} label="Average score on submitted tests" />
                    </td>
                    <td className="tabular px-4 py-3 text-right sm:px-5">
                      {num(c.published_questions)}
                      {c.draft_questions > 0 && <span className="text-[var(--text-muted)]"> +{num(c.draft_questions)} draft</span>}
                    </td>
                  </tr>
                ))}
                {!data && (
                  <tr>
                    <td colSpan={7} className="px-5 py-3">
                      <Skeleton className="h-24" />
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="px-4 pt-3 text-xs text-[var(--text-muted)] sm:px-5">Tests column shows started / submitted.</p>
        </Card>

        {/* Online preview */}
        <Card
          title={
            <span className="flex items-center gap-2">
              <span className="live-dot h-2 w-2 rounded-full bg-[var(--success)]" aria-hidden="true" />
              On the site now
            </span>
          }
          subtitle="Active in the last 2 minutes"
          action={
            <Link href="/online" className="text-xs font-semibold text-[var(--accent)] hover:underline">
              See all
            </Link>
          }
        >
          {online ? (
            online.visitors.length ? (
              <ul className="flex flex-col gap-2.5">
                {online.visitors.slice(0, 7).map((v) => (
                  <li key={v.visitor_tag + (v.user_id ?? "")} className="flex items-center gap-2.5">
                    {v.user_id ? (
                      <Avatar name={v.full_name} color={v.avatar_color} url={v.avatar_url} className="h-8 w-8" />
                    ) : (
                      <Avatar name="?" color="#9A978E" className="h-8 w-8" />
                    )}
                    <div className="min-w-0 flex-1">
                      {v.user_id ? (
                        <Link href={`/users/${v.user_id}`} className="block truncate text-[13px] font-semibold hover:underline">
                          {v.full_name}
                        </Link>
                      ) : (
                        <p className="truncate text-[13px] font-semibold text-[var(--text-secondary)]">Guest</p>
                      )}
                      <p className="truncate text-xs text-[var(--text-muted)]">{pageName(v.path)}</p>
                    </div>
                    <MonitorSmartphone className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" aria-label={v.device} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-6 text-center text-sm text-[var(--text-muted)]">Nobody is on the site right now.</p>
            )
          ) : (
            <Skeleton className="h-40" />
          )}
        </Card>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Card title="Test grades" subtitle="Submitted tests by OAU grade (A ≥ 70%, F < 40%)">
          {data ? (
            <ColumnChart
              points={data.grades.map((g) => ({ label: g.label, title: `Grade ${g.label}`, value: g.count }))}
              unit="tests"
              caption="Submitted tests by grade"
            />
          ) : (
            <Skeleton className="h-[180px]" />
          )}
        </Card>
        <Card title="Peak study hours" subtitle="Practice answers by hour of day, last 30 days (WAT)">
          {data ? (
            <ColumnChart
              points={data.peak_hours.map((h) => ({ label: h.label, title: `${h.label}:00–${h.label}:59`, value: h.count }))}
              unit="answers"
              caption="Practice answers by hour of day"
              showEveryLabel={false}
            />
          ) : (
            <Skeleton className="h-[180px]" />
          )}
        </Card>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-3">
        <Card title="Departments" subtitle="Registered users">
          {data ? <BarList items={data.departments.map((d) => ({ label: d.label, value: d.count }))} unit="users" /> : <Skeleton className="h-48" />}
        </Card>
        <Card title="Popular pages" subtitle="Page views, last 7 days">
          {data ? (
            <BarList
              items={data.top_pages.map((p) => ({ label: pageName(p.label), value: p.count }))}
              unit="views"
              emptyText="No page views recorded yet. They start once the updated site is live."
            />
          ) : (
            <Skeleton className="h-48" />
          )}
        </Card>
        <Card title="Devices & sign-in" subtitle="Visitors in the last 30 days · how users sign in">
          {data ? (
            <div className="flex flex-col gap-5">
              <BarList
                items={data.devices.map((d) => ({ label: d.label[0]!.toUpperCase() + d.label.slice(1), value: d.count }))}
                unit="visitors"
                emptyText="No visits recorded yet."
              />
              <div className="border-t border-[var(--border-hairline)] pt-4">
                <BarList items={data.signup_methods.map((d) => ({ label: d.label, value: d.count }))} unit="users" />
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                {num(data.totals.installed_app_visitors)} visitors have opened the installed app · {num(data.totals.library_downloads)} library downloads
              </p>
            </div>
          ) : (
            <Skeleton className="h-48" />
          )}
        </Card>
      </div>

      <div className="mt-3 grid gap-3 xl:grid-cols-3">
        <Card title="Most practised topics" subtitle="All time">
          {data?.top_topics.length ? (
            <ol className="flex flex-col gap-3">
              {data.top_topics.map((tp) => (
                <li key={tp.course_code + tp.title} className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-semibold">{tp.title}</p>
                    <p className="text-xs text-[var(--text-muted)]">
                      {tp.course_code} · {num(tp.learners)} learners · {num(tp.attempts)} answers
                    </p>
                  </div>
                  <Meter value={(tp.correct / tp.attempts) * 100} label="Accuracy" />
                </li>
              ))}
            </ol>
          ) : data ? (
            <p className="py-6 text-center text-sm text-[var(--text-muted)]">No practice answers yet.</p>
          ) : (
            <Skeleton className="h-48" />
          )}
        </Card>

        <Card
          title="Newest users"
          action={
            <Link href="/users" className="text-xs font-semibold text-[var(--accent)] hover:underline">
              All users
            </Link>
          }
        >
          <ul className="flex flex-col gap-3">
            {recentUsers.map((u) => (
              <li key={u.id}>
                <Link href={`/users/${u.id}`} className="flex items-center gap-2.5 rounded-[12px] hover:bg-[var(--bg-subtle)]">
                  <Avatar name={u.full_name} color={u.avatar_color} url={u.avatar_url} className="h-8 w-8" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-semibold">{u.full_name}</p>
                    <p className="truncate text-xs text-[var(--text-muted)]">{u.department}</p>
                  </div>
                  <span className="shrink-0 text-xs text-[var(--text-muted)]">{ago(u.created_at)}</span>
                </Link>
              </li>
            ))}
            {!recentUsers.length && !data && <Skeleton className="h-40" />}
          </ul>
        </Card>

        <Card
          title="Latest tests"
          action={
            <Link href="/tests" className="text-xs font-semibold text-[var(--accent)] hover:underline">
              All tests
            </Link>
          }
        >
          <ul className="flex flex-col gap-3">
            {recentTests.map((tr) => (
              <li key={tr.id} className="flex items-center gap-2.5">
                <Avatar name={tr.full_name} color={tr.avatar_color} url={tr.avatar_url} className="h-8 w-8" />
                <div className="min-w-0 flex-1">
                  <Link href={`/users/${tr.user_id}`} className="block truncate text-[13px] font-semibold hover:underline">
                    {tr.full_name}
                  </Link>
                  <p className="truncate text-xs text-[var(--text-muted)]">
                    {tr.course_code} · {ago(tr.started_at)}
                  </p>
                </div>
                {tr.status === "submitted" && tr.score != null ? (
                  <Badge tone="neutral">
                    <span className="tabular">
                      {tr.score}/{tr.total_questions}
                    </span>
                  </Badge>
                ) : tr.status === "in_progress" ? (
                  <Badge tone="accent">In progress</Badge>
                ) : (
                  <Badge tone="neutral">Not submitted</Badge>
                )}
              </li>
            ))}
            {!recentTests.length && data && <p className="py-6 text-center text-sm text-[var(--text-muted)]">No tests yet.</p>}
          </ul>
        </Card>
      </div>
    </>
  );
}
