// Package analytics records site presence and serves the numbers behind the admin console.
package analytics

import (
	"context"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// OnlineWindow is how recent a heartbeat must be for a visitor to count as online.
// The site sends one about every 60 seconds while a tab is visible.
const OnlineWindow = 2 * time.Minute

// Lagos is West Africa Time (UTC+1, no daylight saving). A fixed zone keeps the
// API independent of the host's tzdata, which the distroless image does not ship.
var Lagos = time.FixedZone("WAT", 60*60)

// Repo reads and writes the analytics tables.
type Repo struct {
	pool *pgxpool.Pool
}

func NewRepo(pool *pgxpool.Pool) *Repo { return &Repo{pool: pool} }

// Heartbeat is one ping from an open tab on the student site.
type Heartbeat struct {
	VisitorID string
	UserID    *uuid.UUID
	Path      string
	Device    string
	Installed bool
	PageView  bool
}

var visitorIDPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{8,64}$`)

// ValidVisitorID reports whether id looks like the random id the site generates.
func ValidVisitorID(id string) bool { return visitorIDPattern.MatchString(id) }

var (
	uuidSegment   = regexp.MustCompile(`(?i)^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)
	numberSegment = regexp.MustCompile(`^[0-9]+$`)
)

// NormalizePath keeps page-view rows bounded: it drops the query string, replaces id
// segments with ":id", and caps the length.
func NormalizePath(raw string) string {
	p := strings.TrimSpace(raw)
	if i := strings.IndexAny(p, "?#"); i >= 0 {
		p = p[:i]
	}
	if p == "" || p[0] != '/' {
		return "/"
	}
	segments := strings.Split(p, "/")
	for i, s := range segments {
		if uuidSegment.MatchString(s) || numberSegment.MatchString(s) {
			segments[i] = ":id"
		}
	}
	p = strings.Join(segments, "/")
	if len(p) > 1 {
		p = strings.TrimRight(p, "/")
	}
	if len(p) > 120 {
		p = p[:120]
	}
	return p
}

// DeviceFromUserAgent buckets a User-Agent into mobile, tablet or desktop.
func DeviceFromUserAgent(ua string) string {
	l := strings.ToLower(ua)
	switch {
	case strings.Contains(l, "ipad") || strings.Contains(l, "tablet") ||
		(strings.Contains(l, "android") && !strings.Contains(l, "mobile")):
		return "tablet"
	case strings.Contains(l, "mobi") || strings.Contains(l, "iphone") || strings.Contains(l, "android"):
		return "mobile"
	default:
		return "desktop"
	}
}

// LagosDay returns midnight (Lagos time) of t's calendar day in Lagos.
func LagosDay(t time.Time) time.Time {
	l := t.In(Lagos)
	return time.Date(l.Year(), l.Month(), l.Day(), 0, 0, 0, 0, Lagos)
}

// dateParam formats a day for a DATE parameter. The pool uses the simple protocol, so
// a plain YYYY-MM-DD string avoids any timestamp-to-date conversion surprises.
func dateParam(t time.Time) string { return t.In(Lagos).Format("2006-01-02") }

// RecordHeartbeat updates presence, the daily visitor list, the user's last-seen time
// and (for a page view) the page counter, in one round trip.
func (r *Repo) RecordHeartbeat(ctx context.Context, hb Heartbeat) error {
	day := dateParam(time.Now())
	b := &pgx.Batch{}
	b.Queue(`
		INSERT INTO site_presence (visitor_id, user_id, path, device, is_installed)
		VALUES ($1, $2, $3, $4, $5)
		ON CONFLICT (visitor_id) DO UPDATE SET
			user_id = EXCLUDED.user_id,
			path = EXCLUDED.path,
			device = EXCLUDED.device,
			is_installed = site_presence.is_installed OR EXCLUDED.is_installed,
			last_seen_at = NOW()`,
		hb.VisitorID, hb.UserID, hb.Path, hb.Device, hb.Installed)
	b.Queue(`
		INSERT INTO site_daily_visitors (day, visitor_id, user_id)
		VALUES ($1::date, $2, $3)
		ON CONFLICT (day, visitor_id) DO UPDATE SET
			user_id = COALESCE(EXCLUDED.user_id, site_daily_visitors.user_id)`,
		day, hb.VisitorID, hb.UserID)
	if hb.UserID != nil {
		b.Queue(`UPDATE users SET last_seen_at = NOW() WHERE id = $1`, *hb.UserID)
	}
	if hb.PageView {
		b.Queue(`
			INSERT INTO site_page_views (day, path, views) VALUES ($1::date, $2, 1)
			ON CONFLICT (day, path) DO UPDATE SET views = site_page_views.views + 1`,
			day, hb.Path)
	}
	return r.pool.SendBatch(ctx, b).Close()
}
