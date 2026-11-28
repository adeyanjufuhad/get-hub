package analytics

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// ErrUserNotFound means no user has the requested id.
var ErrUserNotFound = errors.New("user not found")

// "Active" means the user did anything we can see: a heartbeat, a sign-in, a practice
// attempt or a mock exam. Heartbeats only exist from migration 0011 on, so the other
// sources keep older history meaningful.
const activeUsersSince = `
	SELECT id AS user_id FROM users WHERE last_seen_at >= $1
	UNION SELECT user_id FROM sessions WHERE created_at >= $1
	UNION SELECT user_id FROM attempts WHERE created_at >= $1
	UNION SELECT user_id FROM mock_exams WHERE created_at >= $1`

// Totals are the headline numbers on the overview page.
type Totals struct {
	TotalUsers      int      `json:"total_users"`
	NewUsersToday   int      `json:"new_users_today"`
	NewUsers7d      int      `json:"new_users_7d"`
	NewUsers30d     int      `json:"new_users_30d"`
	GoogleUsers     int      `json:"google_users"`
	Admins          int      `json:"admins"`
	OnlineNow       int      `json:"online_now"`
	OnlineSignedIn  int      `json:"online_signed_in"`
	VisitorsToday   int      `json:"visitors_today"`
	PageViewsToday  int      `json:"page_views_today"`
	ActiveToday     int      `json:"active_today"`
	Active7d        int      `json:"active_7d"`
	Active30d       int      `json:"active_30d"`
	TotalAttempts   int      `json:"total_attempts"`
	CorrectAttempts int      `json:"correct_attempts"`
	AttemptsToday   int      `json:"attempts_today"`
	TestsStarted    int      `json:"tests_started"`
	TestsSubmitted  int      `json:"tests_submitted"`
	TestsToday      int      `json:"tests_today"`
	AvgTestScorePct *float64 `json:"avg_test_score_pct"`
	TopicsCompleted int      `json:"topics_completed"`
	PublishedQs     int      `json:"published_questions"`
	DraftQs         int      `json:"draft_questions"`
	LibraryDownload int      `json:"library_downloads"`
	InstalledApps   int      `json:"installed_app_visitors"`
}

// DayPoint is one day of the activity time series.
type DayPoint struct {
	Day            string `json:"day"`
	Signups        int    `json:"signups"`
	ActiveUsers    int    `json:"active_users"`
	Visitors       int    `json:"visitors"`
	PageViews      int    `json:"page_views"`
	Attempts       int    `json:"attempts"`
	Correct        int    `json:"correct"`
	TestsStarted   int    `json:"tests_started"`
	TestsSubmitted int    `json:"tests_submitted"`
}

type CourseStat struct {
	Code               string   `json:"code"`
	Slug               string   `json:"slug"`
	Title              string   `json:"title"`
	Attempts           int      `json:"attempts"`
	Correct            int      `json:"correct"`
	Learners           int      `json:"learners"`
	TestsStarted       int      `json:"tests_started"`
	TestsSubmitted     int      `json:"tests_submitted"`
	AvgScorePct        *float64 `json:"avg_score_pct"`
	PublishedQuestions int      `json:"published_questions"`
	DraftQuestions     int      `json:"draft_questions"`
}

type TopicStat struct {
	Title      string `json:"title"`
	CourseCode string `json:"course_code"`
	Attempts   int    `json:"attempts"`
	Correct    int    `json:"correct"`
	Learners   int    `json:"learners"`
}

type Bucket struct {
	Label string `json:"label"`
	Count int    `json:"count"`
}

type Overview struct {
	GeneratedAt  time.Time    `json:"generated_at"`
	Days         int          `json:"days"`
	Totals       Totals       `json:"totals"`
	Series       []DayPoint   `json:"series"`
	Courses      []CourseStat `json:"courses"`
	TopTopics    []TopicStat  `json:"top_topics"`
	Departments  []Bucket     `json:"departments"`
	Levels       []Bucket     `json:"levels"`
	Devices      []Bucket     `json:"devices"`
	TopPages     []Bucket     `json:"top_pages"`
	Grades       []Bucket     `json:"grades"`
	PeakHours    []Bucket     `json:"peak_hours"`
	SignupMethod []Bucket     `json:"signup_methods"`
}

// Overview gathers everything the admin dashboard shows on its first screen.
func (r *Repo) Overview(ctx context.Context, days int) (Overview, error) {
	now := time.Now()
	todayStart := LagosDay(now)
	seriesStart := todayStart.AddDate(0, 0, -(days - 1))
	onlineSince := now.Add(-OnlineWindow)

	out := Overview{GeneratedAt: now.UTC(), Days: days}

	t := &out.Totals
	err := r.pool.QueryRow(ctx, `
		SELECT
			(SELECT COUNT(*) FROM users),
			(SELECT COUNT(*) FROM users WHERE created_at >= $1),
			(SELECT COUNT(*) FROM users WHERE created_at >= NOW() - INTERVAL '7 days'),
			(SELECT COUNT(*) FROM users WHERE created_at >= NOW() - INTERVAL '30 days'),
			(SELECT COUNT(*) FROM users WHERE google_id IS NOT NULL),
			(SELECT COUNT(*) FROM users WHERE role = 'admin'),
			(SELECT COUNT(*) FROM site_presence WHERE last_seen_at >= $2),
			(SELECT COUNT(DISTINCT user_id) FROM site_presence WHERE last_seen_at >= $2 AND user_id IS NOT NULL),
			(SELECT COUNT(*) FROM site_daily_visitors WHERE day = $3::date),
			(SELECT COALESCE(SUM(views), 0) FROM site_page_views WHERE day = $3::date),
			(SELECT COUNT(*) FROM site_presence WHERE is_installed),
			(SELECT COUNT(*) FROM attempts),
			(SELECT COUNT(*) FROM attempts WHERE is_correct),
			(SELECT COUNT(*) FROM attempts WHERE created_at >= $1),
			(SELECT COUNT(*) FROM mock_exams),
			(SELECT COUNT(*) FROM mock_exams WHERE submitted_at IS NOT NULL),
			(SELECT COUNT(*) FROM mock_exams WHERE created_at >= $1),
			(SELECT AVG(score * 100.0 / total_questions) FROM mock_exams WHERE submitted_at IS NOT NULL AND score IS NOT NULL),
			(SELECT COUNT(*) FROM topic_progress WHERE completed_at IS NOT NULL),
			(SELECT COUNT(*) FROM questions WHERE status = 'published'),
			(SELECT COUNT(*) FROM questions WHERE status = 'draft'),
			(SELECT COALESCE(SUM(download_count), 0) FROM library_materials)`,
		todayStart, onlineSince, dateParam(todayStart),
	).Scan(&t.TotalUsers, &t.NewUsersToday, &t.NewUsers7d, &t.NewUsers30d, &t.GoogleUsers, &t.Admins,
		&t.OnlineNow, &t.OnlineSignedIn, &t.VisitorsToday, &t.PageViewsToday, &t.InstalledApps,
		&t.TotalAttempts, &t.CorrectAttempts, &t.AttemptsToday,
		&t.TestsStarted, &t.TestsSubmitted, &t.TestsToday, &t.AvgTestScorePct,
		&t.TopicsCompleted, &t.PublishedQs, &t.DraftQs, &t.LibraryDownload)
	if err != nil {
		return out, fmt.Errorf("totals: %w", err)
	}

	for _, w := range []struct {
		since time.Time
		dst   *int
	}{
		{todayStart, &t.ActiveToday},
		{now.Add(-7 * 24 * time.Hour), &t.Active7d},
		{now.Add(-30 * 24 * time.Hour), &t.Active30d},
	} {
		if err := r.pool.QueryRow(ctx, `SELECT COUNT(*) FROM (`+activeUsersSince+`) a`, w.since).Scan(w.dst); err != nil {
			return out, fmt.Errorf("active users: %w", err)
		}
	}

	if out.Series, err = r.series(ctx, seriesStart, todayStart); err != nil {
		return out, fmt.Errorf("series: %w", err)
	}
	if out.Courses, err = r.courseStats(ctx); err != nil {
		return out, fmt.Errorf("courses: %w", err)
	}
	if out.TopTopics, err = r.topTopics(ctx); err != nil {
		return out, fmt.Errorf("topics: %w", err)
	}

	buckets := []struct {
		dst  *[]Bucket
		sql  string
		args []any
	}{
		{&out.Departments, `SELECT department, COUNT(*)::int FROM users GROUP BY 1 ORDER BY 2 DESC, 1`, nil},
		{&out.Levels, `SELECT level, COUNT(*)::int FROM users GROUP BY 1 ORDER BY 1`, nil},
		{&out.SignupMethod, `
			SELECT CASE
				WHEN google_id IS NOT NULL AND password_hash IS NOT NULL THEN 'Google + password'
				WHEN google_id IS NOT NULL THEN 'Google'
				ELSE 'Email & password' END, COUNT(*)::int
			FROM users GROUP BY 1 ORDER BY 2 DESC`, nil},
		{&out.Devices, `
			SELECT device, COUNT(*)::int FROM site_presence
			WHERE last_seen_at >= NOW() - INTERVAL '30 days' GROUP BY 1 ORDER BY 2 DESC`, nil},
		{&out.TopPages, `
			SELECT path, SUM(views)::int FROM site_page_views
			WHERE day >= $1::date GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 10`, []any{dateParam(todayStart.AddDate(0, 0, -6))}},
		{&out.Grades, `
			WITH pct AS (
				SELECT score * 100.0 / total_questions AS p FROM mock_exams
				WHERE submitted_at IS NOT NULL AND score IS NOT NULL
			)
			SELECT g.label, COUNT(pct.p)::int
			FROM (VALUES ('A', 70, 101, 1), ('B', 60, 70, 2), ('C', 50, 60, 3),
			             ('D', 45, 50, 4), ('E', 40, 45, 5), ('F', 0, 40, 6)) AS g(label, lo, hi, ord)
			LEFT JOIN pct ON pct.p >= g.lo AND pct.p < g.hi
			GROUP BY g.label, g.ord ORDER BY g.ord`, nil},
		{&out.PeakHours, `
			SELECT LPAD(h::text, 2, '0'), COALESCE(n, 0)::int
			FROM generate_series(0, 23) AS h
			LEFT JOIN (
				SELECT EXTRACT(HOUR FROM created_at AT TIME ZONE 'Africa/Lagos')::int AS hr, COUNT(*) AS n
				FROM attempts WHERE created_at >= NOW() - INTERVAL '30 days' GROUP BY 1
			) a ON a.hr = h
			ORDER BY h`, nil},
	}
	for _, b := range buckets {
		if *b.dst, err = r.buckets(ctx, b.sql, b.args...); err != nil {
			return out, fmt.Errorf("buckets: %w", err)
		}
	}
	return out, nil
}

func (r *Repo) buckets(ctx context.Context, sql string, args ...any) ([]Bucket, error) {
	rows, err := r.pool.Query(ctx, sql, args...)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (Bucket, error) {
		var b Bucket
		err := row.Scan(&b.Label, &b.Count)
		return b, err
	})
}

func (r *Repo) series(ctx context.Context, start, end time.Time) ([]DayPoint, error) {
	rows, err := r.pool.Query(ctx, `
		WITH days AS (
			SELECT generate_series($1::date, $2::date, INTERVAL '1 day')::date AS day
		),
		signups AS (
			SELECT (created_at AT TIME ZONE 'Africa/Lagos')::date AS day, COUNT(*) AS n
			FROM users WHERE created_at >= $3 GROUP BY 1
		),
		att AS (
			SELECT (created_at AT TIME ZONE 'Africa/Lagos')::date AS day, COUNT(*) AS n,
				COUNT(*) FILTER (WHERE is_correct) AS c
			FROM attempts WHERE created_at >= $3 GROUP BY 1
		),
		tests AS (
			SELECT (created_at AT TIME ZONE 'Africa/Lagos')::date AS day, COUNT(*) AS n,
				COUNT(*) FILTER (WHERE submitted_at IS NOT NULL) AS s
			FROM mock_exams WHERE created_at >= $3 GROUP BY 1
		),
		active AS (
			SELECT day, COUNT(DISTINCT user_id) AS n FROM (
				SELECT (created_at AT TIME ZONE 'Africa/Lagos')::date AS day, user_id FROM attempts WHERE created_at >= $3
				UNION ALL SELECT (created_at AT TIME ZONE 'Africa/Lagos')::date, user_id FROM mock_exams WHERE created_at >= $3
				UNION ALL SELECT (created_at AT TIME ZONE 'Africa/Lagos')::date, user_id FROM sessions WHERE created_at >= $3
				UNION ALL SELECT day, user_id FROM site_daily_visitors WHERE day >= $1::date AND user_id IS NOT NULL
			) x GROUP BY day
		),
		visitors AS (
			SELECT day, COUNT(*) AS n FROM site_daily_visitors WHERE day >= $1::date GROUP BY day
		),
		views AS (
			SELECT day, SUM(views) AS n FROM site_page_views WHERE day >= $1::date GROUP BY day
		)
		SELECT to_char(d.day, 'YYYY-MM-DD'),
			COALESCE(s.n, 0)::int, COALESCE(a.n, 0)::int, COALESCE(v.n, 0)::int, COALESCE(pv.n, 0)::int,
			COALESCE(at.n, 0)::int, COALESCE(at.c, 0)::int, COALESCE(t.n, 0)::int, COALESCE(t.s, 0)::int
		FROM days d
		LEFT JOIN signups s ON s.day = d.day
		LEFT JOIN active a ON a.day = d.day
		LEFT JOIN visitors v ON v.day = d.day
		LEFT JOIN views pv ON pv.day = d.day
		LEFT JOIN att at ON at.day = d.day
		LEFT JOIN tests t ON t.day = d.day
		ORDER BY d.day`,
		dateParam(start), dateParam(end), start)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (DayPoint, error) {
		var p DayPoint
		err := row.Scan(&p.Day, &p.Signups, &p.ActiveUsers, &p.Visitors, &p.PageViews,
			&p.Attempts, &p.Correct, &p.TestsStarted, &p.TestsSubmitted)
		return p, err
	})
}

func (r *Repo) courseStats(ctx context.Context) ([]CourseStat, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT c.code, c.slug, c.title,
			COALESCE(a.n, 0)::int, COALESCE(a.c, 0)::int, COALESCE(a.learners, 0)::int,
			COALESCE(m.n, 0)::int, COALESCE(m.s, 0)::int, m.avg_pct,
			COALESCE(q.pub, 0)::int, COALESCE(q.draft, 0)::int
		FROM courses c
		LEFT JOIN (
			SELECT t.course_id, COUNT(*) AS n, COUNT(*) FILTER (WHERE a.is_correct) AS c,
				COUNT(DISTINCT a.user_id) AS learners
			FROM attempts a JOIN topics t ON t.id = a.topic_id GROUP BY t.course_id
		) a ON a.course_id = c.id
		LEFT JOIN (
			SELECT course_id, COUNT(*) AS n, COUNT(*) FILTER (WHERE submitted_at IS NOT NULL) AS s,
				AVG(score * 100.0 / total_questions) FILTER (WHERE submitted_at IS NOT NULL AND score IS NOT NULL) AS avg_pct
			FROM mock_exams GROUP BY course_id
		) m ON m.course_id = c.id
		LEFT JOIN (
			SELECT course_id, COUNT(*) FILTER (WHERE status = 'published') AS pub,
				COUNT(*) FILTER (WHERE status = 'draft') AS draft
			FROM questions GROUP BY course_id
		) q ON q.course_id = c.id
		WHERE c.is_active
		ORDER BY c.display_order, c.code`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (CourseStat, error) {
		var c CourseStat
		err := row.Scan(&c.Code, &c.Slug, &c.Title, &c.Attempts, &c.Correct, &c.Learners,
			&c.TestsStarted, &c.TestsSubmitted, &c.AvgScorePct, &c.PublishedQuestions, &c.DraftQuestions)
		return c, err
	})
}

func (r *Repo) topTopics(ctx context.Context) ([]TopicStat, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT t.title, c.code, COUNT(*)::int, COUNT(*) FILTER (WHERE a.is_correct)::int,
			COUNT(DISTINCT a.user_id)::int
		FROM attempts a
		JOIN topics t ON t.id = a.topic_id
		JOIN courses c ON c.id = t.course_id
		GROUP BY t.id, t.title, c.code
		ORDER BY 3 DESC, 1
		LIMIT 8`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (TopicStat, error) {
		var s TopicStat
		err := row.Scan(&s.Title, &s.CourseCode, &s.Attempts, &s.Correct, &s.Learners)
		return s, err
	})
}

// OnlineVisitor is one browser with a heartbeat inside the online window.
type OnlineVisitor struct {
	VisitorTag  string     `json:"visitor_tag"`
	UserID      *uuid.UUID `json:"user_id"`
	FullName    *string    `json:"full_name"`
	Email       *string    `json:"email"`
	Department  *string    `json:"department"`
	AvatarURL   *string    `json:"avatar_url"`
	AvatarColor *string    `json:"avatar_color"`
	Path        string     `json:"path"`
	Device      string     `json:"device"`
	Installed   bool       `json:"installed"`
	FirstSeenAt time.Time  `json:"first_seen_at"`
	LastSeenAt  time.Time  `json:"last_seen_at"`
}

// Online lists everyone on the site right now, signed-in users first.
func (r *Repo) Online(ctx context.Context) ([]OnlineVisitor, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT LEFT(p.visitor_id, 6), p.user_id, u.full_name, u.email, u.department, u.avatar_url, u.avatar_color,
			p.path, p.device, p.is_installed, p.first_seen_at, p.last_seen_at
		FROM site_presence p
		LEFT JOIN users u ON u.id = p.user_id
		WHERE p.last_seen_at >= $1
		ORDER BY (p.user_id IS NULL), p.last_seen_at DESC
		LIMIT 300`, time.Now().Add(-OnlineWindow))
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (OnlineVisitor, error) {
		var v OnlineVisitor
		err := row.Scan(&v.VisitorTag, &v.UserID, &v.FullName, &v.Email, &v.Department, &v.AvatarURL,
			&v.AvatarColor, &v.Path, &v.Device, &v.Installed, &v.FirstSeenAt, &v.LastSeenAt)
		return v, err
	})
}

// UserRow is a registered user with their study totals.
type UserRow struct {
	ID             uuid.UUID  `json:"id"`
	Email          string     `json:"email"`
	FullName       string     `json:"full_name"`
	Department     string     `json:"department"`
	Level          string     `json:"level"`
	Role           string     `json:"role"`
	AvatarURL      string     `json:"avatar_url"`
	AvatarColor    string     `json:"avatar_color"`
	SignInMethod   string     `json:"sign_in_method"`
	CreatedAt      time.Time  `json:"created_at"`
	LastActiveAt   *time.Time `json:"last_active_at"`
	Online         bool       `json:"online"`
	Attempts       int        `json:"attempts"`
	Correct        int        `json:"correct"`
	Tests          int        `json:"tests"`
	TestsSubmitted int        `json:"tests_submitted"`
	AvgScorePct    *float64   `json:"avg_score_pct"`
	TopicsDone     int        `json:"topics_completed"`
}

type UserListParams struct {
	Query      string
	Department string
	Sort       string
	Limit      int
	Offset     int
}

var userSorts = map[string]string{
	"newest":   "u.created_at DESC",
	"oldest":   "u.created_at ASC",
	"active":   "last_active DESC NULLS LAST, u.created_at DESC",
	"attempts": "attempts DESC, u.created_at DESC",
	"tests":    "tests DESC, u.created_at DESC",
	"name":     "LOWER(u.full_name) ASC",
}

const userSelect = `
	SELECT u.id, u.email, u.full_name, u.department, u.level, u.role, u.avatar_url, u.avatar_color,
		CASE
			WHEN u.google_id IS NOT NULL AND u.password_hash IS NOT NULL THEN 'Google + password'
			WHEN u.google_id IS NOT NULL THEN 'Google'
			ELSE 'Email & password' END,
		u.created_at,
		GREATEST(u.last_seen_at, s.last, a.last, m.last) AS last_active,
		COALESCE(u.last_seen_at >= $1, FALSE),
		COALESCE(a.n, 0)::int AS attempts, COALESCE(a.c, 0)::int,
		COALESCE(m.n, 0)::int AS tests, COALESCE(m.s, 0)::int, m.avg_pct,
		COALESCE(tp.n, 0)::int
	FROM users u
	LEFT JOIN LATERAL (
		SELECT COUNT(*) AS n, COUNT(*) FILTER (WHERE is_correct) AS c, MAX(created_at) AS last
		FROM attempts WHERE user_id = u.id
	) a ON TRUE
	LEFT JOIN LATERAL (
		SELECT COUNT(*) AS n, COUNT(*) FILTER (WHERE submitted_at IS NOT NULL) AS s, MAX(created_at) AS last,
			AVG(score * 100.0 / total_questions) FILTER (WHERE submitted_at IS NOT NULL AND score IS NOT NULL) AS avg_pct
		FROM mock_exams WHERE user_id = u.id
	) m ON TRUE
	LEFT JOIN LATERAL (SELECT MAX(created_at) AS last FROM sessions WHERE user_id = u.id) s ON TRUE
	LEFT JOIN LATERAL (
		SELECT COUNT(*) AS n FROM topic_progress WHERE user_id = u.id AND completed_at IS NOT NULL
	) tp ON TRUE`

func scanUser(row pgx.Row, extra ...any) (UserRow, error) {
	var u UserRow
	dst := []any{&u.ID, &u.Email, &u.FullName, &u.Department, &u.Level, &u.Role, &u.AvatarURL, &u.AvatarColor,
		&u.SignInMethod, &u.CreatedAt, &u.LastActiveAt, &u.Online, &u.Attempts, &u.Correct,
		&u.Tests, &u.TestsSubmitted, &u.AvgScorePct, &u.TopicsDone}
	err := row.Scan(append(dst, extra...)...)
	return u, err
}

func escapeLike(s string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(s)
}

// ListUsers pages through registered users with search, department filter and sort.
func (r *Repo) ListUsers(ctx context.Context, p UserListParams) ([]UserRow, int, error) {
	order, ok := userSorts[p.Sort]
	if !ok {
		order = userSorts["newest"]
	}
	rows, err := r.pool.Query(ctx, userSelect+`
		WHERE ($2 = '' OR u.full_name ILIKE '%' || $2 || '%' OR u.email ILIKE '%' || $2 || '%')
			AND ($3 = '' OR u.department = $3)
		ORDER BY `+order+`
		LIMIT $4 OFFSET $5`,
		time.Now().Add(-OnlineWindow), escapeLike(p.Query), p.Department, p.Limit, p.Offset)
	if err != nil {
		return nil, 0, err
	}
	users, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (UserRow, error) { return scanUser(row) })
	if err != nil {
		return nil, 0, err
	}

	var total int
	err = r.pool.QueryRow(ctx, `
		SELECT COUNT(*) FROM users u
		WHERE ($1 = '' OR u.full_name ILIKE '%' || $1 || '%' OR u.email ILIKE '%' || $1 || '%')
			AND ($2 = '' OR u.department = $2)`,
		escapeLike(p.Query), p.Department).Scan(&total)
	return users, total, err
}

// Departments lists every department with its user count, for the users filter.
func (r *Repo) Departments(ctx context.Context) ([]Bucket, error) {
	return r.buckets(ctx, `SELECT department, COUNT(*)::int FROM users GROUP BY 1 ORDER BY 1`)
}

type UserCourseStat struct {
	Code        string   `json:"code"`
	Title       string   `json:"title"`
	Attempts    int      `json:"attempts"`
	Correct     int      `json:"correct"`
	Tests       int      `json:"tests"`
	AvgScorePct *float64 `json:"avg_score_pct"`
}

type UserDetail struct {
	User     UserRow          `json:"user"`
	Courses  []UserCourseStat `json:"courses"`
	Tests    []TestRow        `json:"tests"`
	Activity []DayPoint       `json:"activity"`
	Devices  []Bucket         `json:"devices"`
}

// UserDetail returns one user's profile, per-course results, recent tests and 30-day activity.
func (r *Repo) UserDetail(ctx context.Context, id uuid.UUID) (UserDetail, error) {
	var d UserDetail
	u, err := scanUser(r.pool.QueryRow(ctx, userSelect+` WHERE u.id = $2`, time.Now().Add(-OnlineWindow), id))
	if errors.Is(err, pgx.ErrNoRows) {
		return d, ErrUserNotFound
	}
	if err != nil {
		return d, err
	}
	d.User = u

	rows, err := r.pool.Query(ctx, `
		SELECT c.code, c.title, COALESCE(a.n, 0)::int, COALESCE(a.c, 0)::int, COALESCE(m.n, 0)::int, m.avg_pct
		FROM courses c
		LEFT JOIN (
			SELECT t.course_id, COUNT(*) AS n, COUNT(*) FILTER (WHERE a.is_correct) AS c
			FROM attempts a JOIN topics t ON t.id = a.topic_id
			WHERE a.user_id = $1 GROUP BY t.course_id
		) a ON a.course_id = c.id
		LEFT JOIN (
			SELECT course_id, COUNT(*) AS n,
				AVG(score * 100.0 / total_questions) FILTER (WHERE submitted_at IS NOT NULL AND score IS NOT NULL) AS avg_pct
			FROM mock_exams WHERE user_id = $1 GROUP BY course_id
		) m ON m.course_id = c.id
		WHERE c.is_active
		ORDER BY c.display_order, c.code`, id)
	if err != nil {
		return d, err
	}
	if d.Courses, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (UserCourseStat, error) {
		var c UserCourseStat
		err := row.Scan(&c.Code, &c.Title, &c.Attempts, &c.Correct, &c.Tests, &c.AvgScorePct)
		return c, err
	}); err != nil {
		return d, err
	}

	if d.Tests, _, err = r.ListTests(ctx, TestListParams{UserID: &id, Limit: 20}); err != nil {
		return d, err
	}

	today := LagosDay(time.Now())
	start := today.AddDate(0, 0, -29)
	rows, err = r.pool.Query(ctx, `
		WITH days AS (SELECT generate_series($2::date, $3::date, INTERVAL '1 day')::date AS day),
		att AS (
			SELECT (created_at AT TIME ZONE 'Africa/Lagos')::date AS day, COUNT(*) AS n,
				COUNT(*) FILTER (WHERE is_correct) AS c
			FROM attempts WHERE user_id = $1 AND created_at >= $4 GROUP BY 1
		),
		tests AS (
			SELECT (created_at AT TIME ZONE 'Africa/Lagos')::date AS day, COUNT(*) AS n,
				COUNT(*) FILTER (WHERE submitted_at IS NOT NULL) AS s
			FROM mock_exams WHERE user_id = $1 AND created_at >= $4 GROUP BY 1
		)
		SELECT to_char(d.day, 'YYYY-MM-DD'), COALESCE(a.n, 0)::int, COALESCE(a.c, 0)::int,
			COALESCE(t.n, 0)::int, COALESCE(t.s, 0)::int
		FROM days d LEFT JOIN att a ON a.day = d.day LEFT JOIN tests t ON t.day = d.day
		ORDER BY d.day`,
		id, dateParam(start), dateParam(today), start)
	if err != nil {
		return d, err
	}
	if d.Activity, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (DayPoint, error) {
		var p DayPoint
		err := row.Scan(&p.Day, &p.Attempts, &p.Correct, &p.TestsStarted, &p.TestsSubmitted)
		return p, err
	}); err != nil {
		return d, err
	}

	d.Devices, err = r.buckets(ctx, `
		SELECT device, COUNT(*)::int FROM site_presence WHERE user_id = $1 GROUP BY 1 ORDER BY 2 DESC`, id)
	return d, err
}

// TestRow is one mock exam (a "test") taken by a student.
type TestRow struct {
	ID              uuid.UUID  `json:"id"`
	UserID          uuid.UUID  `json:"user_id"`
	FullName        string     `json:"full_name"`
	Email           string     `json:"email"`
	AvatarURL       string     `json:"avatar_url"`
	AvatarColor     string     `json:"avatar_color"`
	CourseCode      string     `json:"course_code"`
	CourseTitle     string     `json:"course_title"`
	TotalQuestions  int        `json:"total_questions"`
	Score           *int       `json:"score"`
	DurationSeconds int        `json:"duration_seconds"`
	StartedAt       time.Time  `json:"started_at"`
	SubmittedAt     *time.Time `json:"submitted_at"`
	Status          string     `json:"status"`
}

type TestListParams struct {
	UserID *uuid.UUID
	Course string
	Status string
	Limit  int
	Offset int
}

// ListTests pages through mock exams, newest first.
func (r *Repo) ListTests(ctx context.Context, p TestListParams) ([]TestRow, int, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT * FROM (
			SELECT m.id, m.user_id, u.full_name, u.email, u.avatar_url, u.avatar_color, c.code, c.title,
				m.total_questions, m.score, m.duration_seconds, m.started_at, m.submitted_at,
				CASE
					WHEN m.submitted_at IS NOT NULL THEN 'submitted'
					WHEN m.started_at + make_interval(secs => m.duration_seconds) < NOW() THEN 'abandoned'
					ELSE 'in_progress' END AS status,
				m.created_at
			FROM mock_exams m
			JOIN users u ON u.id = m.user_id
			JOIN courses c ON c.id = m.course_id
			WHERE ($1::uuid IS NULL OR m.user_id = $1) AND ($2 = '' OR c.slug = $2)
		) t
		WHERE ($3 = '' OR t.status = $3)
		ORDER BY t.created_at DESC
		LIMIT $4 OFFSET $5`,
		p.UserID, p.Course, p.Status, p.Limit, p.Offset)
	if err != nil {
		return nil, 0, err
	}
	tests, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (TestRow, error) {
		var t TestRow
		var createdAt time.Time
		err := row.Scan(&t.ID, &t.UserID, &t.FullName, &t.Email, &t.AvatarURL, &t.AvatarColor,
			&t.CourseCode, &t.CourseTitle, &t.TotalQuestions, &t.Score, &t.DurationSeconds,
			&t.StartedAt, &t.SubmittedAt, &t.Status, &createdAt)
		return t, err
	})
	if err != nil {
		return nil, 0, err
	}

	var total int
	err = r.pool.QueryRow(ctx, `
		SELECT COUNT(*) FROM mock_exams m JOIN courses c ON c.id = m.course_id
		WHERE ($1::uuid IS NULL OR m.user_id = $1) AND ($2 = '' OR c.slug = $2)
			AND ($3 = ''
				OR ($3 = 'submitted' AND m.submitted_at IS NOT NULL)
				OR ($3 = 'abandoned' AND m.submitted_at IS NULL AND m.started_at + make_interval(secs => m.duration_seconds) < NOW())
				OR ($3 = 'in_progress' AND m.submitted_at IS NULL AND m.started_at + make_interval(secs => m.duration_seconds) >= NOW()))`,
		p.UserID, p.Course, p.Status).Scan(&total)
	return tests, total, err
}
