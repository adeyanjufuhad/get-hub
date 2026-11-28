"use client";

import { useCallback, useEffect, useState } from "react";
import { TestTable } from "@/components/test-table";
import { Card, ErrorNote, PageHeader, Pager, Segmented, Skeleton, fieldClass } from "@/components/ui";
import { api, type TestRow } from "@/lib/api";
import { cn, num } from "@/lib/format";

const LIMIT = 25;

const COURSES = [
  { value: "", label: "All courses" },
  { value: "get-205", label: "GET 205" },
  { value: "get-207", label: "GET 207" },
  { value: "get-209", label: "GET 209" },
];

type Status = "" | "submitted" | "in_progress" | "abandoned";

export default function TestsPage() {
  const [course, setCourse] = useState("");
  const [status, setStatus] = useState<Status>("");
  const [offset, setOffset] = useState(0);
  const [rows, setRows] = useState<TestRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api
      .tests({ course, status, limit: LIMIT, offset })
      .then((d) => {
        setRows(d.tests);
        setTotal(d.total);
        setError(null);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Could not load tests."));
  }, [course, status, offset]);

  useEffect(load, [load]);

  return (
    <>
      <PageHeader title="Tests" subtitle={rows ? `${num(total)} mock exams` : "Loading…"} />

      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <Segmented
          label="Status"
          value={status}
          onChange={(v) => {
            setStatus(v);
            setOffset(0);
          }}
          options={[
            { value: "", label: "All" },
            { value: "submitted", label: "Submitted" },
            { value: "in_progress", label: "In progress" },
            { value: "abandoned", label: "Not submitted" },
          ]}
        />
        <select
          aria-label="Course"
          value={course}
          onChange={(e) => {
            setCourse(e.target.value);
            setOffset(0);
          }}
          className={cn(fieldClass, "sm:w-[200px]")}
        >
          {COURSES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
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
          <p className="px-5 py-12 text-center text-sm text-[var(--text-muted)]">No tests match these filters.</p>
        ) : (
          <TestTable tests={rows} />
        )}
        <div className="border-t border-[var(--border-hairline)] px-4 py-3 sm:px-5">
          <Pager offset={offset} limit={LIMIT} total={total} onChange={setOffset} />
        </div>
      </Card>
    </>
  );
}
