import coursesManifest from "../../content/courses.json";
import get205Manifest from "../../content/courses/get-205/course.json";
import get207Manifest from "../../content/courses/get-207/course.json";
import get209Manifest from "../../content/courses/get-209/course.json";
import drillsManifest from "../../content/textbooks.json";

// Change the platform name in this single constant (and content/courses.json) to rename the site.
export const APP_NAME = coursesManifest.appName;
export const APP_TAGLINE = "Built for OAU 200L Engineering. Clear notes, real practice, zero fluff.";
export const APP_SEMESTER = coursesManifest.semester;
export const APP_INSTITUTION = coursesManifest.institution;

/** Where complaints and commendations go: WhatsApp, in international format (0704 929 4736). */
/** Credit line shown in the footers. */
export const CREDIT_LINE = "Computer Engineering Department, 2025/2026 session";
/** Builder credit: kept out of sight (page metadata and the footer credit's hover tooltip). */
export const BUILT_BY = "Adeyanju Fuhad / Computer Engineering Dept";

export const FEEDBACK_WHATSAPP_NUMBER = "2347049294736";
export const FEEDBACK_WHATSAPP_DISPLAY = "0704 929 4736";

export interface CourseConfig {
  readonly code: string;
  readonly slug: string;
  readonly title: string;
  readonly shortTitle: string;
  readonly description: string;
  readonly units: number;
  readonly order: number;
  readonly badgeColor: string;
  readonly hasDiagrams: boolean;
}

export const COURSES: readonly CourseConfig[] = coursesManifest.courses;

// OAU departments by faculty. Each department belongs to exactly one faculty, so the
// faculty is derived from the department rather than stored on the user.
// Keep in sync with FacultyDepartments in backend/internal/http/validate.go.
export const OAU_FACULTIES = [
  {
    name: "Faculty of Technology",
    departments: [
      "Aerospace Engineering",
      "Agricultural and Environmental Engineering",
      "Chemical Engineering",
      "Civil Engineering",
      "Computer Engineering",
      "Electronic and Electrical Engineering",
      "Food Science and Technology",
      "Materials Science and Engineering",
      "Mechanical Engineering",
    ],
  },
] as const;

export type OauFaculty = (typeof OAU_FACULTIES)[number]["name"];

export const OAU_DEPARTMENTS: readonly string[] = OAU_FACULTIES.flatMap((f) => f.departments);

export const DEFAULT_DEPARTMENT = "Computer Engineering";

/** The faculty a department belongs to (falls back to the first faculty for unknown values). */
export function facultyOf(department: string): OauFaculty {
  const match = OAU_FACULTIES.find((f) => (f.departments as readonly string[]).includes(department));
  return (match ?? OAU_FACULTIES[0]).name;
}

// Older accounts may still carry a department name that no longer exists at OAU.
const LEGACY_DEPARTMENTS: Record<string, string> = {
  "Computer Science and Engineering": "Computer Engineering",
};

/** Maps legacy department names to their current one. */
export function normalizeDepartment(department: string): string {
  return LEGACY_DEPARTMENTS[department] ?? department;
}

export const DEFAULT_STUDY_LEVEL = "200L" as const;

export const CCMAS_OUTLINE: Record<string, readonly string[]> = {
  "get-205": [
    "Fluid properties: density, viscosity & surface tension",
    "Hydrostatic pressure, Pascal's law & manometry",
    "Hydrostatic forces on submerged plane & curved surfaces",
    "Buoyancy, Archimedes' principle & stability of floating bodies",
    "Control-volume continuity & momentum equations",
    "Bernoulli's equation, Venturi meters & Pitot tubes",
    "Pipe head losses & Buckingham Pi dimensional analysis",
  ],
  "get-207": [
    "Forces, moments, couples & 2D equilibrium",
    "Equilibrium of structures & machine parts",
    "Friction on inclined planes & wedges",
    "Centroids, first & second moments of area",
    "Kinematics of particles & rigid bodies",
    "Newton's laws of motion",
    "Kinetic energy & momentum analysis",
  ],
  "get-209": [
    "Limits & continuity of functions",
    "Differentiation & composite functions",
    "Linear first-order differential equations",
    "Partial & total derivatives",
    "Matrices & determinants",
    "Vector algebra & vector calculus",
    "Directional derivatives & gradients",
  ],
};

export interface PracticeHighlightConfig {
  readonly id: string;
  readonly courseCode: string;
  readonly courseSlug: string;
  readonly topicId: string;
  readonly topicLabel: string;
  readonly difficulty: string;
  readonly title: string;
  readonly preview: string;
  readonly figureImage?: string;
}

export const COURSE_BANNER_IMAGES: Record<string, string> = {
  "get-205": "/images/courses/get-205.webp",
  "get-207": "/images/courses/get-207.webp",
  "get-209": "/images/courses/get-209.webp",
};

export interface FallbackTopicMeta {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly display_order: number;
  readonly ccmas_ref: string;
  readonly question_count: number;
  /** Course section a topic belongs to, e.g. "Statics" / "Dynamics" (GET 207). */
  readonly part?: string;
}

interface CourseManifestJson {
  readonly topics: ReadonlyArray<{
    readonly slug: string;
    readonly topicId: string;
    readonly title: string;
    readonly order: number;
    readonly ccmasRef: string;
    readonly part?: string;
  }>;
}

function topicsFromManifest(manifest: CourseManifestJson): readonly FallbackTopicMeta[] {
  return manifest.topics.map((t) => ({
    id: t.topicId,
    slug: t.slug,
    title: t.title,
    display_order: t.order,
    ccmas_ref: t.ccmasRef,
    question_count: 0,
    part: t.part,
  }));
}

export const COURSE_TOPICS_FALLBACK: Record<string, readonly FallbackTopicMeta[]> = {
  "get-205": topicsFromManifest(get205Manifest),
  "get-207": topicsFromManifest(get207Manifest),
  "get-209": topicsFromManifest(get209Manifest),
};

export const PRACTICE_HIGHLIGHTS: readonly PracticeHighlightConfig[] = drillsManifest.drills;
