// Typed client for the admin endpoints of the GET Hub API (proxied at /api/v1).

export interface AdminUser {
  id: string;
  email: string;
  full_name: string;
  role: "student" | "admin";
  avatar_url: string;
  avatar_color: string;
}

export interface Totals {
  total_users: number;
  new_users_today: number;
  new_users_7d: number;
  new_users_30d: number;
  google_users: number;
  admins: number;
  online_now: number;
  online_signed_in: number;
  visitors_today: number;
  page_views_today: number;
  active_today: number;
  active_7d: number;
  active_30d: number;
  total_attempts: number;
  correct_attempts: number;
  attempts_today: number;
  tests_started: number;
  tests_submitted: number;
  tests_today: number;
  avg_test_score_pct: number | null;
  topics_completed: number;
  published_questions: number;
  draft_questions: number;
  library_downloads: number;
  installed_app_visitors: number;
}

export interface DayPoint {
  day: string;
  signups: number;
  active_users: number;
  visitors: number;
  page_views: number;
  attempts: number;
  correct: number;
  tests_started: number;
  tests_submitted: number;
}

export interface CourseStat {
  code: string;
  slug: string;
  title: string;
  attempts: number;
  correct: number;
  learners: number;
  tests_started: number;
  tests_submitted: number;
  avg_score_pct: number | null;
  published_questions: number;
  draft_questions: number;
}

export interface TopicStat {
  title: string;
  course_code: string;
  attempts: number;
  correct: number;
  learners: number;
}

export interface Bucket {
  label: string;
  count: number;
}

export interface Overview {
  generated_at: string;
  days: number;
  totals: Totals;
  series: DayPoint[];
  courses: CourseStat[];
  top_topics: TopicStat[];
  departments: Bucket[];
  levels: Bucket[];
  devices: Bucket[];
  top_pages: Bucket[];
  grades: Bucket[];
  peak_hours: Bucket[];
  signup_methods: Bucket[];
}

export interface OnlineVisitor {
  visitor_tag: string;
  user_id: string | null;
  full_name: string | null;
  email: string | null;
  department: string | null;
  avatar_url: string | null;
  avatar_color: string | null;
  path: string;
  device: "mobile" | "tablet" | "desktop";
  installed: boolean;
  first_seen_at: string;
  last_seen_at: string;
}

export interface OnlinePayload {
  window_seconds: number;
  total: number;
  signed_in: number;
  guests: number;
  visitors: OnlineVisitor[];
}

export interface UserRow {
  id: string;
  email: string;
  full_name: string;
  department: string;
  level: string;
  role: "student" | "admin";
  avatar_url: string;
  avatar_color: string;
  sign_in_method: string;
  created_at: string;
  last_active_at: string | null;
  online: boolean;
  attempts: number;
  correct: number;
  tests: number;
  tests_submitted: number;
  avg_score_pct: number | null;
  topics_completed: number;
}

export interface TestRow {
  id: string;
  user_id: string;
  full_name: string;
  email: string;
  avatar_url: string;
  avatar_color: string;
  course_code: string;
  course_title: string;
  total_questions: number;
  score: number | null;
  duration_seconds: number;
  started_at: string;
  submitted_at: string | null;
  status: "submitted" | "in_progress" | "abandoned";
}

export interface UserDetail {
  user: UserRow;
  courses: { code: string; title: string; attempts: number; correct: number; tests: number; avg_score_pct: number | null }[];
  tests: TestRow[];
  activity: DayPoint[];
  devices: Bucket[];
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

let refreshInFlight: Promise<boolean> | null = null;

export function refreshSession(): Promise<boolean> {
  refreshInFlight ??= fetch("/api/v1/auth/refresh", { method: "POST", credentials: "include" })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => {
      refreshInFlight = null;
    });
  return refreshInFlight;
}

async function request<T>(path: string, init: RequestInit = {}, allowRefresh = true): Promise<T> {
  const res = await fetch(path, {
    ...init,
    credentials: "include",
    headers: { "Content-Type": "application/json", ...(init.headers as Record<string, string> | undefined) },
  });

  if (res.status === 401 && allowRefresh && (await refreshSession())) {
    return request<T>(path, init, false);
  }

  const isJson = (res.headers.get("content-type") || "").includes("application/json");
  const body = isJson ? ((await res.json()) as unknown) : null;
  if (!res.ok) {
    if (!isJson) {
      throw new ApiError(res.status, "API_UNREACHABLE", "Can't reach the GET Hub API. Check API_INTERNAL_URL and that the API is running.");
    }
    const err = (body as { error?: { code?: string; message?: string } } | null)?.error;
    throw new ApiError(res.status, err?.code || "API_ERROR", err?.message || `Request failed (${res.status})`);
  }
  return body as T;
}

function qs(params: Record<string, string | number | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "") sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}

export const api = {
  login(email: string, password: string) {
    return request<{ user: AdminUser }>("/api/v1/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }, false);
  },
  logout() {
    return request<{ ok: boolean }>("/api/v1/auth/logout", { method: "POST" }, false);
  },
  me() {
    return request<{ user: AdminUser }>("/api/v1/auth/me");
  },
  overview(days: number) {
    return request<Overview>(`/api/v1/admin/analytics/overview${qs({ days })}`);
  },
  online() {
    return request<OnlinePayload>("/api/v1/admin/analytics/online");
  },
  users(params: { q?: string; department?: string; sort?: string; limit?: number; offset?: number }) {
    return request<{ users: UserRow[]; total: number; departments: Bucket[] }>(`/api/v1/admin/users${qs(params)}`);
  },
  user(id: string) {
    return request<UserDetail>(`/api/v1/admin/users/${encodeURIComponent(id)}`);
  },
  tests(params: { course?: string; status?: string; limit?: number; offset?: number }) {
    return request<{ tests: TestRow[]; total: number }>(`/api/v1/admin/tests${qs(params)}`);
  },
};
