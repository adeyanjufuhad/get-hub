-- +goose Up
-- +goose StatementBegin
-- Site analytics for the admin console: who is online now, daily visitors and page views.
--
-- Additive and safe to run before deploying the matching API. The site sends a small
-- heartbeat (POST /api/v1/presence) about once a minute while a tab is visible;
-- "online" means a heartbeat in the last two minutes. Visitors are identified by a
-- random id the browser keeps in localStorage, plus the user id when signed in.
-- Days are counted in Africa/Lagos time.

ALTER TABLE users ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS site_presence (
    visitor_id TEXT PRIMARY KEY CHECK (char_length(visitor_id) BETWEEN 8 AND 64),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    path TEXT NOT NULL DEFAULT '',
    device TEXT NOT NULL DEFAULT 'desktop' CHECK (device IN ('mobile', 'tablet', 'desktop')),
    is_installed BOOLEAN NOT NULL DEFAULT FALSE,
    first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_site_presence_last_seen ON site_presence (last_seen_at DESC);
CREATE INDEX IF NOT EXISTS idx_site_presence_user ON site_presence (user_id) WHERE user_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS site_daily_visitors (
    day DATE NOT NULL,
    visitor_id TEXT NOT NULL,
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    PRIMARY KEY (day, visitor_id)
);

CREATE INDEX IF NOT EXISTS idx_site_daily_visitors_user ON site_daily_visitors (day, user_id) WHERE user_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS site_page_views (
    day DATE NOT NULL,
    path TEXT NOT NULL,
    views INT NOT NULL DEFAULT 0,
    PRIMARY KEY (day, path)
);

-- Speeds up the admin console's time-series queries over existing tables.
CREATE INDEX IF NOT EXISTS idx_users_created ON users (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_attempts_created ON attempts (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mock_exams_created ON mock_exams (created_at DESC);
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP INDEX IF EXISTS idx_mock_exams_created;
DROP INDEX IF EXISTS idx_attempts_created;
DROP INDEX IF EXISTS idx_users_created;
DROP TABLE IF EXISTS site_page_views;
DROP TABLE IF EXISTS site_daily_visitors;
DROP TABLE IF EXISTS site_presence;
ALTER TABLE users DROP COLUMN IF EXISTS last_seen_at;
-- +goose StatementEnd
