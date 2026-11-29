-- name: CreateAttempt :one
INSERT INTO attempts (
    user_id, question_id, topic_id, selected_option_id, numeric_input, is_correct, time_taken_ms
) VALUES (
    $1, $2, $3, $4, $5, $6, $7
)
RETURNING *;

-- name: ListUserTopicStats :many
-- Accuracy counts only the FIRST try at each question, so re-answering questions
-- after seeing their solutions cannot inflate a topic's score. attempts_count is
-- still the total number of tries.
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
ORDER BY c.display_order ASC, t.display_order ASC;

-- name: ListUserActivityDays :many
SELECT DISTINCT (created_at AT TIME ZONE 'Africa/Lagos')::date AS study_day
FROM attempts
WHERE user_id = $1
UNION
SELECT DISTINCT (last_viewed_at AT TIME ZONE 'Africa/Lagos')::date AS study_day
FROM topic_progress
WHERE user_id = $1
ORDER BY study_day DESC
LIMIT 90;
