package sqlc

import (
	"context"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"
)

type CreateAttemptParams struct {
	UserID           uuid.UUID
	QuestionID       uuid.UUID
	TopicID          uuid.UUID
	SelectedOptionID pgtype.UUID
	NumericInput     pgtype.Float8
	IsCorrect        bool
	TimeTakenMs      int32
}

func (q *Queries) CreateAttempt(ctx context.Context, arg CreateAttemptParams) (Attempt, error) {
	const query = `
INSERT INTO attempts (user_id, question_id, topic_id, selected_option_id, numeric_input, is_correct, time_taken_ms)
VALUES ($1, $2, $3, $4, $5, $6, $7)
RETURNING id, user_id, question_id, topic_id, selected_option_id, numeric_input, is_correct, time_taken_ms, created_at`
	row := q.db.QueryRow(ctx, query, arg.UserID, arg.QuestionID, arg.TopicID, arg.SelectedOptionID, arg.NumericInput, arg.IsCorrect, arg.TimeTakenMs)
	var a Attempt
	err := row.Scan(&a.ID, &a.UserID, &a.QuestionID, &a.TopicID, &a.SelectedOptionID, &a.NumericInput, &a.IsCorrect, &a.TimeTakenMs, &a.CreatedAt)
	return a, err
}

type UserTopicStatRow struct {
	TopicID                  uuid.UUID `json:"topic_id"`
	TopicSlug                string    `json:"topic_slug"`
	TopicTitle               string    `json:"topic_title"`
	CourseID                 uuid.UUID `json:"course_id"`
	CourseCode               string    `json:"course_code"`
	CourseSlug               string    `json:"course_slug"`
	AttemptsCount            int32     `json:"attempts_count"`
	CorrectCount             int32     `json:"correct_count"`
	UniqueQuestionsAttempted int32     `json:"unique_questions_attempted"`
}

func (q *Queries) ListUserTopicStats(ctx context.Context, userID uuid.UUID, includeDraft bool) ([]UserTopicStatRow, error) {
	const query = `
WITH first_tries AS (
    SELECT DISTINCT ON (question_id) question_id, topic_id, is_correct
    FROM attempts
    WHERE user_id = $1
    ORDER BY question_id, created_at ASC, id ASC
),
first_stats AS (
    SELECT
        topic_id,
        COUNT(*)::int AS unique_questions_attempted,
        SUM(CASE WHEN is_correct THEN 1 ELSE 0 END)::int AS correct_count
    FROM first_tries
    GROUP BY topic_id
),
totals AS (
    SELECT topic_id, COUNT(*)::int AS attempts_count
    FROM attempts
    WHERE user_id = $1
    GROUP BY topic_id
)
SELECT
    t.id AS topic_id,
    t.slug AS topic_slug,
    t.title AS topic_title,
    c.id AS course_id,
    c.code AS course_code,
    c.slug AS course_slug,
    COALESCE(tot.attempts_count, 0)::int AS attempts_count,
    COALESCE(fs.correct_count, 0)::int AS correct_count,
    COALESCE(fs.unique_questions_attempted, 0)::int AS unique_questions_attempted
FROM topics t
JOIN courses c ON c.id = t.course_id
LEFT JOIN totals tot ON tot.topic_id = t.id
LEFT JOIN first_stats fs ON fs.topic_id = t.id
WHERE c.is_active = TRUE
  AND ($2::boolean = TRUE OR t.status = 'published')
ORDER BY c.display_order ASC, t.display_order ASC`
	rows, err := q.db.Query(ctx, query, userID, includeDraft)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]UserTopicStatRow, 0)
	for rows.Next() {
		var r UserTopicStatRow
		if err := rows.Scan(&r.TopicID, &r.TopicSlug, &r.TopicTitle, &r.CourseID, &r.CourseCode, &r.CourseSlug, &r.AttemptsCount, &r.CorrectCount, &r.UniqueQuestionsAttempted); err != nil {
			return nil, err
		}
		items = append(items, r)
	}
	return items, rows.Err()
}

func (q *Queries) ListUserActivityDays(ctx context.Context, userID uuid.UUID) ([]time.Time, error) {
	const query = `
SELECT DISTINCT (created_at AT TIME ZONE 'Africa/Lagos')::date AS study_day
FROM attempts WHERE user_id = $1
UNION
SELECT DISTINCT (last_viewed_at AT TIME ZONE 'Africa/Lagos')::date AS study_day
FROM topic_progress WHERE user_id = $1
ORDER BY study_day DESC
LIMIT 90`
	rows, err := q.db.Query(ctx, query, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	days := make([]time.Time, 0)
	for rows.Next() {
		var d time.Time
		if err := rows.Scan(&d); err != nil {
			return nil, err
		}
		days = append(days, d)
	}
	return days, rows.Err()
}
