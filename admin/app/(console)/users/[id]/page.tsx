"use client";

import { ArrowLeft, Mail } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { BarList, ColumnChart, Meter } from "@/components/charts";
import { TestTable } from "@/components/test-table";
import { Avatar, Badge, Card, ErrorNote, Skeleton, StatTile } from "@/components/ui";
import { api, type UserDetail } from "@/lib/api";
import { ago, dateOnly, dayLabel, num, pct, pctValue } from "@/lib/format";

export default function UserDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<UserDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setData(null);
    api
      .user(id)
      .then(setData)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Could not load this user."));
  }, [id]);

  const u = data?.user;

  return (
    <>
      <Link href="/users" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)]">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Users
      </Link>

      {error && <ErrorNote message={error} />}

      {!data && !error && <Skeleton className="h-[480px] rounded-[20px]" />}

      {u && data && (
        <>
          <div className="mb-5 flex flex-wrap items-center gap-4">
            <Avatar name={u.full_name} color={u.avatar_color} url={u.avatar_url} className="h-14 w-14 rounded-[16px] text-base" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-xl font-extrabold tracking-tight sm:text-2xl">{u.full_name}</h1>
                {u.role === "admin" && <Badge tone="accent">Admin</Badge>}
                {u.online ? (
                  <Badge tone="success">
                    <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
                    Online now
                  </Badge>
                ) : (
                  <Badge>Last active {ago(u.last_active_at).toLowerCase()}</Badge>
                )}
              </div>
              <p className="mt-1 text-sm text-[var(--text-muted)]">
                {u.department} · {u.level} · joined {dateOnly(u.created_at)} · {u.sign_in_method}
              </p>
            </div>
            <a
              href={`mailto:${u.email}`}
              className="pressable inline-flex min-h-[40px] items-center gap-2 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-sm font-semibold hover:bg-[var(--bg-subtle)]"
            >
              <Mail className="h-4 w-4" aria-hidden="true" />
              <span className="max-w-[220px] truncate">{u.email}</span>
            </a>
          </div>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatTile label="Practice answers" value={u.attempts} detail={`${pct(u.correct, u.attempts)} correct`} />
            <StatTile label="Tests taken" value={u.tests} detail={`${num(u.tests_submitted)} submitted`} />
            <StatTile label="Average test score" value={pctValue(u.avg_score_pct)} />
            <StatTile label="Topics completed" value={u.topics_completed} />
          </div>

          <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,1fr)_320px]">
            <Card title="Practice over the last 30 days" subtitle="Answers per day (WAT)">
              <ColumnChart
                points={data.activity.map((p) => ({ label: dayLabel(p.day), title: dayLabel(p.day, true), value: p.attempts }))}
                unit="answers"
                caption="Practice answers per day, last 30 days"
                showEveryLabel={false}
              />
            </Card>
            <Card title="By course">
              <ul className="flex flex-col gap-3.5">
                {data.courses.map((c) => (
                  <li key={c.code}>
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-[13px] font-semibold">{c.code}</p>
                      <p className="text-xs text-[var(--text-muted)]">
                        {num(c.attempts)} answers · {num(c.tests)} tests
                      </p>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-xs text-[var(--text-muted)]">
                      <span className="flex items-center gap-2">
                        Accuracy <Meter value={c.attempts ? (c.correct / c.attempts) * 100 : null} label="Practice accuracy" />
                      </span>
                      <span className="flex items-center gap-2">
                        Tests <Meter value={c.avg_score_pct} label="Average test score" />
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
              {data.devices.length > 0 && (
                <div className="mt-5 border-t border-[var(--border-hairline)] pt-4">
                  <p className="mb-3 text-xs font-semibold text-[var(--text-muted)]">Browsers used</p>
                  <BarList items={data.devices.map((d) => ({ label: d.label[0]!.toUpperCase() + d.label.slice(1), value: d.count }))} unit="browsers" />
                </div>
              )}
            </Card>
          </div>

          <Card className="mt-3" title="Tests" subtitle="Most recent 20" bodyClassName="p-0 sm:p-0">
            {data.tests.length ? (
              <TestTable tests={data.tests} showUser={false} />
            ) : (
              <p className="px-5 py-10 text-center text-sm text-[var(--text-muted)]">No tests yet.</p>
            )}
          </Card>
        </>
      )}
    </>
  );
}
