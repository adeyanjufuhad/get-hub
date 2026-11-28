"use client";

import { FileDown, Loader2, Search } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Meter } from "@/components/charts";
import { Avatar, Badge, Card, ErrorNote, PageHeader, Pager, Skeleton, fieldClass } from "@/components/ui";
import { api, type Bucket, type UserRow } from "@/lib/api";
import { ago, cn, dateOnly, num, pct } from "@/lib/format";

const SORTS = [
  { value: "newest", label: "Newest first" },
  { value: "active", label: "Recently active" },
  { value: "attempts", label: "Most practice" },
  { value: "tests", label: "Most tests" },
  { value: "name", label: "Name A–Z" },
  { value: "oldest", label: "Oldest first" },
];

const LIMIT = 25;

function csvCell(v: string | number | null | undefined): string {
  const s = v == null ? "" : String(v);
  // Neutralise spreadsheet formulas and quote everything.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export default function UsersPage() {
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [department, setDepartment] = useState("");
  const [sort, setSort] = useState("newest");
  const [offset, setOffset] = useState(0);
  const [rows, setRows] = useState<UserRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [departments, setDepartments] = useState<Bucket[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  // Debounce the search box.
  useEffect(() => {
    const t = window.setTimeout(() => {
      setQuery(q.trim());
      setOffset(0);
    }, 300);
    return () => window.clearTimeout(t);
  }, [q]);

  const load = useCallback(() => {
    api
      .users({ q: query, department, sort, limit: LIMIT, offset })
      .then((d) => {
        setRows(d.users);
        setTotal(d.total);
        setDepartments(d.departments);
        setError(null);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Could not load users."));
  }, [query, department, sort, offset]);

  useEffect(load, [load]);

  async function exportCsv() {
    setExporting(true);
    try {
      const all: UserRow[] = [];
      for (let off = 0; off < 20_000; off += 200) {
        const page = await api.users({ q: query, department, sort, limit: 200, offset: off });
        all.push(...page.users);
        if (all.length >= page.total || page.users.length === 0) break;
      }
      const header = ["Name", "Email", "Department", "Level", "Role", "Sign-in", "Joined", "Last active", "Practice answers", "Correct", "Tests", "Tests submitted", "Avg test score %", "Topics completed"];
      const lines = all.map((u) =>
        [u.full_name, u.email, u.department, u.level, u.role, u.sign_in_method, u.created_at, u.last_active_at, u.attempts, u.correct, u.tests, u.tests_submitted, u.avg_score_pct == null ? "" : Math.round(u.avg_score_pct), u.topics_completed]
          .map(csvCell)
          .join(",")
      );
      const blob = new Blob([[header.map(csvCell).join(","), ...lines].join("\r\n")], { type: "text/csv;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `gethub-users-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Export failed.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Users"
        subtitle={rows ? `${num(total)} ${query || department ? "matching" : "registered"} users` : "Loading…"}
        action={
          <button
            type="button"
            onClick={exportCsv}
            disabled={exporting || !total}
            className="pressable inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-sm font-semibold hover:bg-[var(--bg-subtle)] disabled:cursor-default disabled:opacity-50"
          >
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <FileDown className="h-4 w-4" aria-hidden="true" />}
            Export CSV
          </button>
        }
      />

      <div className="mb-3 flex flex-col gap-2 sm:flex-row">
        <label className="relative flex-1">
          <span className="sr-only">Search by name or email</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" aria-hidden="true" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search name or email"
            className={cn(fieldClass, "w-full pl-9")}
          />
        </label>
        <select
          aria-label="Department"
          value={department}
          onChange={(e) => {
            setDepartment(e.target.value);
            setOffset(0);
          }}
          className={cn(fieldClass, "sm:w-[260px]")}
        >
          <option value="">All departments</option>
          {departments.map((d) => (
            <option key={d.label} value={d.label}>
              {d.label} ({d.count})
            </option>
          ))}
        </select>
        <select
          aria-label="Sort"
          value={sort}
          onChange={(e) => {
            setSort(e.target.value);
            setOffset(0);
          }}
          className={cn(fieldClass, "sm:w-[180px]")}
        >
          {SORTS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="mb-3">
          <ErrorNote message={error} onRetry={load} />
        </div>
      )}

      <Card bodyClassName="p-0 sm:p-0">
        {!rows ? (
          <div className="p-5">
            <Skeleton className="h-64" />
          </div>
        ) : rows.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-[var(--text-muted)]">No users match that search.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="border-b border-[var(--border-hairline)] text-xs text-[var(--text-muted)]">
                  <th scope="col" className="px-4 py-3 font-medium sm:px-5">User</th>
                  <th scope="col" className="hidden px-3 py-3 font-medium md:table-cell">Department</th>
                  <th scope="col" className="hidden px-3 py-3 font-medium lg:table-cell">Joined</th>
                  <th scope="col" className="px-3 py-3 font-medium">Last active</th>
                  <th scope="col" className="hidden px-3 py-3 text-right font-medium sm:table-cell">Answers</th>
                  <th scope="col" className="hidden px-3 py-3 font-medium xl:table-cell">Accuracy</th>
                  <th scope="col" className="hidden px-3 py-3 text-right font-medium sm:table-cell">Tests</th>
                  <th scope="col" className="hidden px-4 py-3 font-medium sm:px-5 xl:table-cell">Avg score</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((u) => (
                  <tr key={u.id} className="border-b border-[var(--border-hairline)] last:border-0 hover:bg-[var(--bg-subtle)]/60">
                    <td className="max-w-[280px] px-4 py-2.5 sm:px-5">
                      <Link href={`/users/${u.id}`} className="flex items-center gap-2.5">
                        <Avatar name={u.full_name} color={u.avatar_color} url={u.avatar_url} className="h-8 w-8" />
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5">
                            <span className="truncate font-semibold hover:underline">{u.full_name}</span>
                            {u.role === "admin" && <Badge tone="accent">Admin</Badge>}
                          </span>
                          <span className="block truncate text-xs text-[var(--text-muted)]">{u.email}</span>
                        </span>
                      </Link>
                    </td>
                    <td className="hidden max-w-[220px] px-3 py-2.5 md:table-cell">
                      <span className="block truncate">{u.department}</span>
                      <span className="text-xs text-[var(--text-muted)]">
                        {u.level} · {u.sign_in_method}
                      </span>
                    </td>
                    <td className="hidden whitespace-nowrap px-3 py-2.5 text-[var(--text-secondary)] lg:table-cell">{dateOnly(u.created_at)}</td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      {u.online ? (
                        <Badge tone="success">
                          <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
                          Online
                        </Badge>
                      ) : (
                        <span className="text-[var(--text-secondary)]">{ago(u.last_active_at)}</span>
                      )}
                    </td>
                    <td className="tabular hidden px-3 py-2.5 text-right sm:table-cell">{num(u.attempts)}</td>
                    <td className="hidden px-3 py-2.5 xl:table-cell">
                      {u.attempts ? <Meter value={(u.correct / u.attempts) * 100} label={`${pct(u.correct, u.attempts)} correct`} /> : <span className="text-[var(--text-muted)]">–</span>}
                    </td>
                    <td className="tabular hidden px-3 py-2.5 text-right sm:table-cell">{num(u.tests)}</td>
                    <td className="hidden px-4 py-2.5 sm:px-5 xl:table-cell">
                      {u.avg_score_pct != null ? <Meter value={u.avg_score_pct} label="Average test score" /> : <span className="text-[var(--text-muted)]">–</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="border-t border-[var(--border-hairline)] px-4 py-3 sm:px-5">
          <Pager offset={offset} limit={LIMIT} total={total} onChange={setOffset} />
        </div>
      </Card>
    </>
  );
}
