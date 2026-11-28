export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

const nf = new Intl.NumberFormat("en-NG");
const compact = new Intl.NumberFormat("en-NG", { notation: "compact", maximumFractionDigits: 1 });

/** 1,284 under 10,000; 12.9K above. */
export function num(n: number): string {
  return Math.abs(n) < 10_000 ? nf.format(n) : compact.format(n);
}

export function pct(part: number, whole: number): string {
  if (!whole) return "–";
  return `${Math.round((part / whole) * 100)}%`;
}

export function pctValue(v: number | null | undefined): string {
  return v == null ? "–" : `${Math.round(v)}%`;
}

const LAGOS = "Africa/Lagos";

export function dateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", {
    timeZone: LAGOS,
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function dateOnly(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { timeZone: LAGOS, day: "numeric", month: "short", year: "numeric" });
}

/** "2026-11-28" (a Lagos calendar day) → "28 Nov". */
export function dayLabel(day: string, withWeekday = false): string {
  const d = new Date(`${day}T12:00:00Z`);
  return d.toLocaleDateString("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    ...(withWeekday ? { weekday: "short" } : {}),
  });
}

export function ago(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "Never";
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 45) return "Just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d} d ago`;
  return dateOnly(iso);
}

export function duration(seconds: number): string {
  const m = Math.round(seconds / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

/** OAU grade for a percentage score. */
export function grade(p: number): string {
  if (p >= 70) return "A";
  if (p >= 60) return "B";
  if (p >= 50) return "C";
  if (p >= 45) return "D";
  if (p >= 40) return "E";
  return "F";
}

export function initials(name: string | null | undefined): string {
  return (
    (name || "")
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? "")
      .join("") || "?"
  );
}

/** Friendly names for student-site routes in the "online" and "top pages" lists. */
export function pageName(path: string): string {
  const map: Record<string, string> = {
    "/": "Landing page",
    "/dashboard": "Dashboard",
    "/courses": "Notes",
    "/tests": "Tests hub",
    "/progress": "Progress",
    "/profile": "Profile",
    "/library": "Library",
    "/login": "Log in",
    "/signup": "Sign up",
    "/admin": "Question bank",
    "/offline": "Offline page",
  };
  if (map[path]) return map[path];
  if (path.startsWith("/mock-exams/")) return "Taking a test";
  if (path.startsWith("/practice/")) return "Practising";
  if (/^\/courses\/[^/]+\/mock-exam$/.test(path)) return `Test setup · ${path.split("/")[2]?.toUpperCase()}`;
  if (/^\/courses\/[^/]+\/[^/]+$/.test(path)) return `Reading · ${path.split("/")[3]?.replace(/-/g, " ")}`;
  if (/^\/courses\/[^/]+$/.test(path)) return `Course · ${path.split("/")[2]?.toUpperCase()}`;
  return path;
}
