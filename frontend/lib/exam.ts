import type { MockExam } from "./types";

/** An unsubmitted mock exam whose clock has already run out (the student walked away). */
export function isExamTimeUp(exam: Pick<MockExam, "submitted_at" | "started_at" | "duration_seconds">): boolean {
  if (exam.submitted_at) return false;
  const started = Date.parse(exam.started_at);
  if (Number.isNaN(started)) return false;
  return started + exam.duration_seconds * 1000 <= Date.now();
}
