package handlers

import (
	"context"
	"errors"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/adeyanjufuhad/get-hub/backend/internal/access"
	"github.com/adeyanjufuhad/get-hub/backend/internal/auth"
	"github.com/adeyanjufuhad/get-hub/backend/internal/config"
	"github.com/adeyanjufuhad/get-hub/backend/internal/db/sqlc"
	httpapi "github.com/adeyanjufuhad/get-hub/backend/internal/http"
	"github.com/adeyanjufuhad/get-hub/backend/internal/questions"
)

type ExamsHandler struct {
	queries *sqlc.Queries
	cfg     config.Config
	policy  access.Policy
}

func NewExamsHandler(queries *sqlc.Queries, cfg config.Config, policy access.Policy) *ExamsHandler {
	return &ExamsHandler{queries: queries, cfg: cfg, policy: policy}
}

type startExamRequest struct {
	QuestionCount   int32 `json:"question_count"`
	DurationSeconds int32 `json:"duration_seconds"`
}

func (h *ExamsHandler) Start(w http.ResponseWriter, r *http.Request) {
	id, ok := auth.FromContext(r.Context())
	if !ok {
		httpapi.WriteError(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.")
		return
	}

	slug := chi.URLParam(r, "slug")
	course, err := h.queries.GetCourseBySlug(r.Context(), slug)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			httpapi.WriteError(w, http.StatusNotFound, "NOT_FOUND", "Course not found.")
			return
		}
		httpapi.WriteError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Could not load course.")
		return
	}

	var req startExamRequest
	if r.Body != nil && r.ContentLength > 0 {
		_ = httpapi.DecodeJSON(w, r, &req)
	}
	if req.QuestionCount <= 0 || req.QuestionCount > 40 {
		req.QuestionCount = 10
	}
	if req.DurationSeconds < 60 || req.DurationSeconds > 7200 {
		req.DurationSeconds = req.QuestionCount * 90 // 1.5 mins per question default
	}

	qs, err := h.queries.ListQuestionsByCourseRandom(r.Context(), course.ID, h.cfg.IncludeDraftContent, req.QuestionCount)
	if err != nil {
		httpapi.WriteError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Could not assemble mock exam.")
		return
	}
	if len(qs) == 0 {
		httpapi.WriteError(w, http.StatusUnprocessableEntity, "NO_QUESTIONS", "No questions are available for this course yet.")
		return
	}

	qIDs := make([]uuid.UUID, 0, len(qs))
	for _, q := range qs {
		qIDs = append(qIDs, q.ID)
	}

	exam, err := h.queries.CreateMockExam(r.Context(), sqlc.CreateMockExamParams{
		UserID:          id.UserID,
		CourseID:        course.ID,
		QuestionIds:     qIDs,
		DurationSeconds: req.DurationSeconds,
		TotalQuestions:  int32(len(qs)),
	})
	if err != nil {
		httpapi.WriteError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Could not create mock exam.")
		return
	}

	optsByQ := h.loadOptionsMap(r, qIDs)
	publicQs := make([]questions.PublicQuestion, 0, len(qs))
	for _, q := range qs {
		publicQs = append(publicQs, questions.ToPublic(q, optsByQ[q.ID]))
	}

	httpapi.WriteJSON(w, http.StatusCreated, map[string]any{
		"exam":      exam,
		"course":    course,
		"questions": publicQs,
	})
}

func (h *ExamsHandler) ListMine(w http.ResponseWriter, r *http.Request) {
	id, ok := auth.FromContext(r.Context())
	if !ok {
		httpapi.WriteError(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.")
		return
	}

	exams, err := h.queries.ListMockExamsByUser(r.Context(), id.UserID)
	if err != nil {
		httpapi.WriteError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Could not load mock exams.")
		return
	}
	if h.GradeAbandoned(r, id.UserID, exams) {
		if fresh, err := h.queries.ListMockExamsByUser(r.Context(), id.UserID); err == nil {
			exams = fresh
		}
	}

	httpapi.WriteJSON(w, http.StatusOK, map[string]any{"exams": exams})
}

type TopicBreakdownItem struct {
	TopicID    uuid.UUID `json:"topic_id"`
	TopicTitle string    `json:"topic_title"`
	TopicSlug  string    `json:"topic_slug"`
	Correct    int       `json:"correct"`
	Total      int       `json:"total"`
	Accuracy   int       `json:"accuracy_pct"`
}

type GradedQuestionReview struct {
	Question            questions.PublicQuestion `json:"question"`
	SelectedOptionID    *uuid.UUID               `json:"selected_option_id,omitempty"`
	NumericInput        *float64                 `json:"numeric_input,omitempty"`
	IsCorrect           bool                     `json:"is_correct"`
	CorrectOptionID     *uuid.UUID               `json:"correct_option_id,omitempty"`
	NumericAnswer       *float64                 `json:"numeric_answer,omitempty"`
	NumericTolerancePct float64                  `json:"numeric_tolerance_pct,omitempty"`
	SolutionMD          string                   `json:"solution_md"`
}

func (h *ExamsHandler) GetByID(w http.ResponseWriter, r *http.Request) {
	id, ok := auth.FromContext(r.Context())
	if !ok {
		httpapi.WriteError(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.")
		return
	}
	examID, err := uuid.Parse(chi.URLParam(r, "examId"))
	if err != nil {
		httpapi.WriteError(w, http.StatusBadRequest, "INVALID_ID", "Invalid mock exam ID.")
		return
	}

	exam, err := h.queries.GetMockExamByIDForUser(r.Context(), examID, id.UserID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			httpapi.WriteError(w, http.StatusNotFound, "NOT_FOUND", "Mock exam not found.")
			return
		}
		httpapi.WriteError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Could not load mock exam.")
		return
	}

	course, _ := h.queries.GetCourseByID(r.Context(), exam.CourseID)
	orderedQs, optsByQ, err := h.loadOrderedQuestions(r, exam.QuestionIds)
	if err != nil {
		httpapi.WriteError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Could not load exam questions.")
		return
	}

	if !exam.SubmittedAt.Valid {
		drafts, err := h.queries.ListMockExamAnswers(r.Context(), exam.ID)
		if err != nil {
			httpapi.WriteError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Could not load saved answers.")
			return
		}

		// Time ran out while the student was away (phone locked, tab killed, gave up).
		// Grade whatever was saved before the deadline; with nothing saved, the exam is
		// simply expired and never counts as a 0 in their history.
		if examExpired(exam, time.Now()) {
			inputs := draftInputs(orderedQs, optsByQ, drafts)
			if len(inputs) == 0 {
				httpapi.WriteJSON(w, http.StatusOK, map[string]any{
					"exam":    exam,
					"course":  course,
					"expired": true,
				})
				return
			}
			h.finalize(w, r, exam, id.UserID, orderedQs, optsByQ, inputs, map[string]any{"auto_submitted": true})
			return
		}

		// In progress: NEVER leak solutions or correct options.
		publicQs := make([]questions.PublicQuestion, 0, len(orderedQs))
		for _, q := range orderedQs {
			publicQs = append(publicQs, questions.ToPublic(q, optsByQ[q.ID]))
		}
		httpapi.WriteJSON(w, http.StatusOK, map[string]any{
			"exam":              exam,
			"course":            course,
			"questions":         publicQs,
			"remaining_seconds": remainingSeconds(exam, time.Now()),
			"saved_answers":     savedAnswersForClient(orderedQs, optsByQ, drafts),
		})
		return
	}

	// Submitted: include server-graded breakdown & full solutions.
	answers, err := h.queries.ListMockExamAnswers(r.Context(), exam.ID)
	if err != nil {
		httpapi.WriteError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Could not load exam answers.")
		return
	}
	reviews, breakdown := h.buildExamReview(r, orderedQs, optsByQ, answers)

	httpapi.WriteJSON(w, http.StatusOK, map[string]any{
		"exam":            exam,
		"course":          course,
		"reviews":         reviews,
		"topic_breakdown": breakdown,
	})
}

type examAnswerInput struct {
	QuestionID       uuid.UUID  `json:"question_id"`
	SelectedOptionID *uuid.UUID `json:"selected_option_id"`
	NumericInput     *float64   `json:"numeric_input"`
}

type submitExamRequest struct {
	Answers []examAnswerInput `json:"answers"`
}

// examGracePeriod absorbs slow campus mobile data: a save or submit that leaves the
// phone just before 00:00 may reach the server a little after the deadline.
const examGracePeriod = 45 * time.Second

func examDeadline(exam sqlc.MockExam) time.Time {
	return exam.StartedAt.Add(time.Duration(exam.DurationSeconds) * time.Second)
}

// examExpired reports whether the exam's clock (plus grace) has run out. Only the
// server clock is trusted: a phone's countdown pauses while the screen is off.
func examExpired(exam sqlc.MockExam, now time.Time) bool {
	return now.After(examDeadline(exam).Add(examGracePeriod))
}

func remainingSeconds(exam sqlc.MockExam, now time.Time) int {
	remaining := int(examDeadline(exam).Sub(now).Seconds())
	if remaining < 0 {
		return 0
	}
	return remaining
}

// isSyntheticNumeric mirrors questions.ToPublic: numeric rows without stored options
// are shown to students as generated A-D options.
func isSyntheticNumeric(q sqlc.Question, opts []sqlc.QuestionOption) bool {
	return q.QuestionType == "numeric" && len(opts) == 0 && q.NumericAnswer.Valid
}

// gradeExamAnswer grades one answer and returns the values to persist. Answers that
// do not match the question (unknown option, non-finite number) grade as unanswered.
func gradeExamAnswer(q sqlc.Question, opts []sqlc.QuestionOption, in examAnswerInput) (bool, pgtype.UUID, pgtype.Float8) {
	var (
		isCorrect bool
		selOpt    pgtype.UUID
		numIn     pgtype.Float8
	)
	switch q.QuestionType {
	case "mcq":
		if in.SelectedOptionID != nil {
			gradingOpts := make([]questions.OptionForGrading, 0, len(opts))
			for _, o := range opts {
				gradingOpts = append(gradingOpts, questions.OptionForGrading{ID: o.ID, IsCorrect: o.IsCorrect})
			}
			if okChoice, _, err := questions.CheckMCQ(gradingOpts, in.SelectedOptionID); err == nil {
				isCorrect = okChoice
				selOpt = pgtype.UUID{Bytes: *in.SelectedOptionID, Valid: true}
			}
		}
	case "numeric":
		if in.SelectedOptionID != nil && q.NumericAnswer.Valid {
			synth := questions.SynthesizeMCQ(q)
			if chosen, _ := questions.MatchSyntheticOption(synth, in.SelectedOptionID); chosen != nil {
				isCorrect = chosen.IsCorrect
				// Synthetic option IDs are not rows in question_options, so store the value.
				numIn = pgtype.Float8{Float64: chosen.Value, Valid: true}
			}
		} else if in.NumericInput != nil && q.NumericAnswer.Valid {
			if okNum, err := questions.CheckNumeric(q.NumericAnswer.Float64, q.NumericTolerancePct, in.NumericInput); err == nil {
				isCorrect = okNum
				numIn = pgtype.Float8{Float64: *in.NumericInput, Valid: true}
			}
		}
	}
	return isCorrect, selOpt, numIn
}

// draftToInput turns a saved (ungraded) answer back into the shape the student sent.
func draftToInput(q sqlc.Question, opts []sqlc.QuestionOption, a sqlc.MockExamAnswer) (examAnswerInput, bool) {
	in := examAnswerInput{QuestionID: q.ID}
	switch {
	case a.SelectedOptionID.Valid:
		u := uuid.UUID(a.SelectedOptionID.Bytes)
		in.SelectedOptionID = &u
	case a.NumericInput.Valid && isSyntheticNumeric(q, opts):
		in.SelectedOptionID = questions.MatchSyntheticByValue(questions.SynthesizeMCQ(q), a.NumericInput.Float64, q.NumericTolerancePct)
		if in.SelectedOptionID == nil {
			return in, false
		}
	case a.NumericInput.Valid:
		v := a.NumericInput.Float64
		in.NumericInput = &v
	default:
		return in, false
	}
	return in, true
}

// draftInputs collects every answered draft for the exam's questions.
func draftInputs(orderedQs []sqlc.Question, optsByQ map[uuid.UUID][]sqlc.QuestionOption, drafts []sqlc.MockExamAnswer) map[uuid.UUID]examAnswerInput {
	byQ := make(map[uuid.UUID]sqlc.Question, len(orderedQs))
	for _, q := range orderedQs {
		byQ[q.ID] = q
	}
	inputs := make(map[uuid.UUID]examAnswerInput, len(drafts))
	for _, a := range drafts {
		q, ok := byQ[a.QuestionID]
		if !ok {
			continue
		}
		if in, ok := draftToInput(q, optsByQ[q.ID], a); ok {
			inputs[q.ID] = in
		}
	}
	return inputs
}

type savedAnswerDTO struct {
	QuestionID       uuid.UUID  `json:"question_id"`
	SelectedOptionID *uuid.UUID `json:"selected_option_id,omitempty"`
	NumericInput     *float64   `json:"numeric_input,omitempty"`
}

// savedAnswersForClient returns autosaved answers so a reloaded or killed tab can resume.
func savedAnswersForClient(orderedQs []sqlc.Question, optsByQ map[uuid.UUID][]sqlc.QuestionOption, drafts []sqlc.MockExamAnswer) []savedAnswerDTO {
	inputs := draftInputs(orderedQs, optsByQ, drafts)
	out := make([]savedAnswerDTO, 0, len(inputs))
	for _, q := range orderedQs {
		if in, ok := inputs[q.ID]; ok {
			out = append(out, savedAnswerDTO{QuestionID: q.ID, SelectedOptionID: in.SelectedOptionID, NumericInput: in.NumericInput})
		}
	}
	return out
}

// SaveAnswers autosaves in-progress answers (ungraded) so they survive Android killing
// the tab, and so an exam whose time runs out while the student is away is graded on
// what they had answered before the deadline. Saves after the deadline are refused.
func (h *ExamsHandler) SaveAnswers(w http.ResponseWriter, r *http.Request) {
	id, ok := auth.FromContext(r.Context())
	if !ok {
		httpapi.WriteError(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.")
		return
	}
	examID, err := uuid.Parse(chi.URLParam(r, "examId"))
	if err != nil {
		httpapi.WriteError(w, http.StatusBadRequest, "INVALID_ID", "Invalid mock exam ID.")
		return
	}

	exam, err := h.queries.GetMockExamByIDForUser(r.Context(), examID, id.UserID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			httpapi.WriteError(w, http.StatusNotFound, "NOT_FOUND", "Mock exam not found.")
			return
		}
		httpapi.WriteError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Could not load mock exam.")
		return
	}
	if exam.SubmittedAt.Valid {
		httpapi.WriteError(w, http.StatusConflict, "ALREADY_SUBMITTED", "This mock exam has already been submitted.")
		return
	}
	now := time.Now()
	if examExpired(exam, now) {
		httpapi.WriteError(w, http.StatusGone, "EXAM_EXPIRED", "Time is up for this mock exam.")
		return
	}

	var req submitExamRequest
	if err := httpapi.DecodeJSON(w, r, &req); err != nil {
		httpapi.WriteError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid request body.")
		return
	}
	if len(req.Answers) > len(exam.QuestionIds) {
		httpapi.WriteError(w, http.StatusBadRequest, "VALIDATION_ERROR", "Too many answers for this exam.")
		return
	}

	orderedQs, optsByQ, err := h.loadOrderedQuestions(r, exam.QuestionIds)
	if err != nil {
		httpapi.WriteError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Could not load exam questions.")
		return
	}
	byQ := make(map[uuid.UUID]sqlc.Question, len(orderedQs))
	for _, q := range orderedQs {
		byQ[q.ID] = q
	}

	for _, a := range req.Answers {
		q, ok := byQ[a.QuestionID]
		if !ok {
			continue
		}
		// Grade only to validate and normalise; correctness is never stored or returned here.
		_, selOpt, numIn := gradeExamAnswer(q, optsByQ[q.ID], a)
		if _, err := h.queries.UpsertMockExamAnswer(r.Context(), sqlc.UpsertMockExamAnswerParams{
			MockExamID:       exam.ID,
			QuestionID:       q.ID,
			SelectedOptionID: selOpt,
			NumericInput:     numIn,
			IsCorrect:        pgtype.Bool{},
		}); err != nil {
			httpapi.WriteError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Could not save your answers.")
			return
		}
	}

	httpapi.WriteJSON(w, http.StatusOK, map[string]any{
		"remaining_seconds": remainingSeconds(exam, now),
	})
}

func (h *ExamsHandler) Submit(w http.ResponseWriter, r *http.Request) {
	id, ok := auth.FromContext(r.Context())
	if !ok {
		httpapi.WriteError(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required.")
		return
	}
	examID, err := uuid.Parse(chi.URLParam(r, "examId"))
	if err != nil {
		httpapi.WriteError(w, http.StatusBadRequest, "INVALID_ID", "Invalid mock exam ID.")
		return
	}

	exam, err := h.queries.GetMockExamByIDForUser(r.Context(), examID, id.UserID)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			httpapi.WriteError(w, http.StatusNotFound, "NOT_FOUND", "Mock exam not found.")
			return
		}
		httpapi.WriteError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Could not load mock exam.")
		return
	}
	if exam.SubmittedAt.Valid {
		httpapi.WriteError(w, http.StatusConflict, "ALREADY_SUBMITTED", "This mock exam has already been submitted.")
		return
	}

	var req submitExamRequest
	if err := httpapi.DecodeJSON(w, r, &req); err != nil {
		httpapi.WriteError(w, http.StatusBadRequest, "INVALID_JSON", "Invalid request body.")
		return
	}

	orderedQs, optsByQ, err := h.loadOrderedQuestions(r, exam.QuestionIds)
	if err != nil {
		httpapi.WriteError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Could not grade exam questions.")
		return
	}

	var inputs map[uuid.UUID]examAnswerInput
	late := examExpired(exam, time.Now())
	if late {
		// Past the deadline: the answers in this request may have been picked after time
		// ran out (e.g. with the phone's countdown paused), so grade only what was
		// autosaved while the clock was still running.
		drafts, err := h.queries.ListMockExamAnswers(r.Context(), exam.ID)
		if err != nil {
			httpapi.WriteError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Could not load saved answers.")
			return
		}
		inputs = draftInputs(orderedQs, optsByQ, drafts)
	} else {
		inputs = make(map[uuid.UUID]examAnswerInput, len(req.Answers))
		for _, a := range req.Answers {
			inputs[a.QuestionID] = a
		}
	}

	h.finalize(w, r, exam, id.UserID, orderedQs, optsByQ, inputs, map[string]any{"late": late})
}

// errAlreadySubmitted means another request graded the exam first.
var errAlreadySubmitted = errors.New("mock exam already submitted")

// gradeAndRecord grades the given answers, marks the exam submitted, and stores the graded
// answers and attempts. It is shared by submit, auto-grading on open, and auto-grading of
// abandoned exams when the student's exam list loads.
func (h *ExamsHandler) gradeAndRecord(
	ctx context.Context,
	exam sqlc.MockExam,
	userID uuid.UUID,
	orderedQs []sqlc.Question,
	optsByQ map[uuid.UUID][]sqlc.QuestionOption,
	inputs map[uuid.UUID]examAnswerInput,
) (sqlc.MockExam, []sqlc.MockExamAnswer, error) {
	type graded struct {
		q         sqlc.Question
		isCorrect bool
		selOpt    pgtype.UUID
		numIn     pgtype.Float8
	}
	var score int32
	results := make([]graded, 0, len(orderedQs))
	for _, q := range orderedQs {
		g := graded{q: q}
		if in, answered := inputs[q.ID]; answered {
			g.isCorrect, g.selOpt, g.numIn = gradeExamAnswer(q, optsByQ[q.ID], in)
		}
		if g.isCorrect {
			score++
		}
		results = append(results, g)
	}

	// Claim the exam first so two racing submits (or a submit racing an auto-grade)
	// can't both record attempts.
	gradedExam, err := h.queries.SubmitMockExam(ctx, exam.ID, userID, score)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return sqlc.MockExam{}, nil, errAlreadySubmitted
		}
		return sqlc.MockExam{}, nil, err
	}

	savedAnswers := make([]sqlc.MockExamAnswer, 0, len(results))
	for _, g := range results {
		saved, err := h.queries.UpsertMockExamAnswer(ctx, sqlc.UpsertMockExamAnswerParams{
			MockExamID:       exam.ID,
			QuestionID:       g.q.ID,
			SelectedOptionID: g.selOpt,
			NumericInput:     g.numIn,
			IsCorrect:        pgtype.Bool{Bool: g.isCorrect, Valid: true},
		})
		if err != nil {
			return gradedExam, nil, err
		}
		savedAnswers = append(savedAnswers, saved)

		// Also record in attempts table so topic accuracy & weak topics reflect mock exams.
		if g.selOpt.Valid || g.numIn.Valid {
			_, _ = h.queries.CreateAttempt(ctx, sqlc.CreateAttemptParams{
				UserID:           userID,
				QuestionID:       g.q.ID,
				TopicID:          g.q.TopicID,
				SelectedOptionID: g.selOpt,
				NumericInput:     g.numIn,
				IsCorrect:        g.isCorrect,
				TimeTakenMs:      0,
			})
		}
	}
	return gradedExam, savedAnswers, nil
}

// finalize grades and records the exam, then writes the review response. extra fields
// are merged into the response.
func (h *ExamsHandler) finalize(
	w http.ResponseWriter,
	r *http.Request,
	exam sqlc.MockExam,
	userID uuid.UUID,
	orderedQs []sqlc.Question,
	optsByQ map[uuid.UUID][]sqlc.QuestionOption,
	inputs map[uuid.UUID]examAnswerInput,
	extra map[string]any,
) {
	gradedExam, savedAnswers, err := h.gradeAndRecord(r.Context(), exam, userID, orderedQs, optsByQ, inputs)
	if err != nil {
		if errors.Is(err, errAlreadySubmitted) {
			httpapi.WriteError(w, http.StatusConflict, "ALREADY_SUBMITTED", "This mock exam has already been submitted.")
			return
		}
		httpapi.WriteError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Could not finalize mock exam.")
		return
	}

	course, _ := h.queries.GetCourseByID(r.Context(), gradedExam.CourseID)
	reviews, breakdown := h.buildExamReview(r, orderedQs, optsByQ, savedAnswers)

	resp := map[string]any{
		"exam":            gradedExam,
		"course":          course,
		"reviews":         reviews,
		"topic_breakdown": breakdown,
	}
	for k, v := range extra {
		resp[k] = v
	}
	httpapi.WriteJSON(w, http.StatusOK, resp)
}

// GradeAbandoned grades every exam in the list whose time has run out with answers saved
// but that was never submitted or reopened. Without this, a student could walk away from
// an exam that was going badly and it would never count. Exams with nothing saved stay
// ungraded (they never count). Reports whether anything was graded.
func (h *ExamsHandler) GradeAbandoned(r *http.Request, userID uuid.UUID, exams []sqlc.MockExamSummaryRow) bool {
	now := time.Now()
	changed := false
	for _, row := range exams {
		exam := row.MockExam
		if exam.SubmittedAt.Valid || !examExpired(exam, now) {
			continue
		}
		drafts, err := h.queries.ListMockExamAnswers(r.Context(), exam.ID)
		if err != nil || len(drafts) == 0 {
			continue
		}
		orderedQs, optsByQ, err := h.loadOrderedQuestions(r, exam.QuestionIds)
		if err != nil {
			continue
		}
		inputs := draftInputs(orderedQs, optsByQ, drafts)
		if len(inputs) == 0 {
			continue
		}
		if _, _, err := h.gradeAndRecord(r.Context(), exam, userID, orderedQs, optsByQ, inputs); err == nil {
			changed = true
		}
	}
	return changed
}

func (h *ExamsHandler) loadOptionsMap(r *http.Request, qIDs []uuid.UUID) map[uuid.UUID][]sqlc.QuestionOption {
	optsByQ := make(map[uuid.UUID][]sqlc.QuestionOption)
	if len(qIDs) == 0 {
		return optsByQ
	}
	allOpts, err := h.queries.ListQuestionOptionsByQuestionIDs(r.Context(), qIDs)
	if err != nil {
		return optsByQ
	}
	for _, o := range allOpts {
		optsByQ[o.QuestionID] = append(optsByQ[o.QuestionID], o)
	}
	return optsByQ
}

func (h *ExamsHandler) loadOrderedQuestions(r *http.Request, qIDs []uuid.UUID) ([]sqlc.Question, map[uuid.UUID][]sqlc.QuestionOption, error) {
	qs, err := h.queries.ListQuestionsByIDs(r.Context(), qIDs)
	if err != nil {
		return nil, nil, err
	}
	byID := make(map[uuid.UUID]sqlc.Question, len(qs))
	for _, q := range qs {
		byID[q.ID] = q
	}
	ordered := make([]sqlc.Question, 0, len(qIDs))
	for _, qid := range qIDs {
		if q, ok := byID[qid]; ok {
			ordered = append(ordered, q)
		}
	}
	return ordered, h.loadOptionsMap(r, qIDs), nil
}

func (h *ExamsHandler) buildExamReview(
	r *http.Request,
	orderedQs []sqlc.Question,
	optsByQ map[uuid.UUID][]sqlc.QuestionOption,
	answers []sqlc.MockExamAnswer,
) ([]GradedQuestionReview, []TopicBreakdownItem) {
	ansByQ := make(map[uuid.UUID]sqlc.MockExamAnswer, len(answers))
	for _, a := range answers {
		ansByQ[a.QuestionID] = a
	}

	topicCache := make(map[uuid.UUID]sqlc.Topic)
	breakdownMap := make(map[uuid.UUID]*TopicBreakdownItem)
	breakdownOrder := make([]uuid.UUID, 0)

	reviews := make([]GradedQuestionReview, 0, len(orderedQs))
	for _, q := range orderedQs {
		opts := optsByQ[q.ID]
		ans := ansByQ[q.ID]

		rev := GradedQuestionReview{
			Question:            questions.ToPublic(q, opts),
			IsCorrect:           ans.IsCorrect.Valid && ans.IsCorrect.Bool,
			NumericTolerancePct: q.NumericTolerancePct,
			SolutionMD:          q.SolutionMd,
		}
		if ans.SelectedOptionID.Valid {
			u := uuid.UUID(ans.SelectedOptionID.Bytes)
			rev.SelectedOptionID = &u
		}
		if ans.NumericInput.Valid {
			v := ans.NumericInput.Float64
			rev.NumericInput = &v
		}
		if q.QuestionType == "mcq" {
			for _, o := range opts {
				if o.IsCorrect {
					cid := o.ID
					rev.CorrectOptionID = &cid
					break
				}
			}
		} else if q.NumericAnswer.Valid {
			synth := questions.SynthesizeMCQ(q)
			_, cid := questions.MatchSyntheticOption(synth, nil)
			if cid != uuid.Nil {
				rev.CorrectOptionID = &cid
			}
			if ans.NumericInput.Valid {
				rev.SelectedOptionID = questions.MatchSyntheticByValue(synth, ans.NumericInput.Float64, q.NumericTolerancePct)
			}
		}
		reviews = append(reviews, rev)

		tb, exists := breakdownMap[q.TopicID]
		if !exists {
			t, ok := topicCache[q.TopicID]
			if !ok {
				if fetched, err := h.queries.GetTopicByID(r.Context(), q.TopicID); err == nil {
					t = fetched
					topicCache[q.TopicID] = fetched
				}
			}
			tb = &TopicBreakdownItem{
				TopicID:    q.TopicID,
				TopicTitle: t.Title,
				TopicSlug:  t.Slug,
			}
			breakdownMap[q.TopicID] = tb
			breakdownOrder = append(breakdownOrder, q.TopicID)
		}
		tb.Total++
		if rev.IsCorrect {
			tb.Correct++
		}
	}

	breakdown := make([]TopicBreakdownItem, 0, len(breakdownOrder))
	for _, tid := range breakdownOrder {
		tb := breakdownMap[tid]
		if tb.Total > 0 {
			tb.Accuracy = (tb.Correct * 100) / tb.Total
		}
		breakdown = append(breakdown, *tb)
	}
	return reviews, breakdown
}
