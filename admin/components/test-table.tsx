import Link from "next/link";
import { Avatar, Badge } from "@/components/ui";
import type { TestRow } from "@/lib/api";
import { dateTime, duration, grade } from "@/lib/format";

export function TestStatus({ t }: { t: TestRow }) {
  if (t.status === "submitted" && t.score != null) {
    const p = (t.score / t.total_questions) * 100;
    return <Badge tone={p >= 40 ? "success" : "danger"}>Grade {grade(p)}</Badge>;
  }
  if (t.status === "in_progress") return <Badge tone="accent">In progress</Badge>;
  return <Badge>Not submitted</Badge>;
}

/** Mock exams ("tests"), with or without the student column. */
export function TestTable({ tests, showUser = true }: { tests: TestRow[]; showUser?: boolean }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-[13px]">
        <thead>
          <tr className="border-b border-[var(--border-hairline)] text-xs text-[var(--text-muted)]">
            {showUser && <th scope="col" className="px-4 py-3 font-medium sm:px-5">Student</th>}
            <th scope="col" className={showUser ? "px-3 py-3 font-medium" : "px-4 py-3 font-medium sm:px-5"}>Course</th>
            <th scope="col" className="hidden px-3 py-3 font-medium md:table-cell">Started</th>
            <th scope="col" className="px-3 py-3 text-right font-medium">Score</th>
            <th scope="col" className="px-4 py-3 font-medium sm:px-5">Result</th>
          </tr>
        </thead>
        <tbody>
          {tests.map((t) => (
            <tr key={t.id} className="border-b border-[var(--border-hairline)] last:border-0">
              {showUser && (
                <td className="max-w-[260px] px-4 py-2.5 sm:px-5">
                  <Link href={`/users/${t.user_id}`} className="flex items-center gap-2.5">
                    <Avatar name={t.full_name} color={t.avatar_color} url={t.avatar_url} className="h-8 w-8" />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold hover:underline">{t.full_name}</span>
                      <span className="block truncate text-xs text-[var(--text-muted)]">{t.email}</span>
                    </span>
                  </Link>
                </td>
              )}
              <td className={showUser ? "px-3 py-2.5" : "px-4 py-2.5 sm:px-5"}>
                <span className="font-semibold">{t.course_code}</span>
                <span className="block text-xs text-[var(--text-muted)]">
                  {t.total_questions} questions · {duration(t.duration_seconds)}
                </span>
              </td>
              <td className="hidden whitespace-nowrap px-3 py-2.5 text-[var(--text-secondary)] md:table-cell">{dateTime(t.started_at)}</td>
              <td className="tabular whitespace-nowrap px-3 py-2.5 text-right">
                {t.score != null ? (
                  <>
                    <span className="font-semibold">
                      {t.score}/{t.total_questions}
                    </span>
                    <span className="ml-1.5 text-[var(--text-muted)]">{Math.round((t.score / t.total_questions) * 100)}%</span>
                  </>
                ) : (
                  <span className="text-[var(--text-muted)]">–</span>
                )}
              </td>
              <td className="px-4 py-2.5 sm:px-5">
                <TestStatus t={t} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
