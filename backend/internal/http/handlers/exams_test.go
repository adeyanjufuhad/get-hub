package handlers

import (
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/adeyanjufuhad/get-hub/backend/internal/db/sqlc"
	"github.com/adeyanjufuhad/get-hub/backend/internal/questions"
)

func TestExamDeadlineAndGrace(t *testing.T) {
	start := time.Date(2026, 11, 29, 10, 0, 0, 0, time.UTC)
	exam := sqlc.MockExam{StartedAt: start, DurationSeconds: 600}

	if got := remainingSeconds(exam, start.Add(4*time.Minute)); got != 360 {
		t.Fatalf("remaining after 4 min = %d, want 360", got)
	}
	if got := remainingSeconds(exam, start.Add(20*time.Minute)); got != 0 {
		t.Fatalf("remaining after deadline = %d, want 0", got)
	}
	if examExpired(exam, start.Add(10*time.Minute+30*time.Second)) {
		t.Fatal("a submit 30s after the deadline is within the grace period")
	}
	if !examExpired(exam, start.Add(10*time.Minute+examGracePeriod+time.Second)) {
		t.Fatal("a submit after the grace period must count as late")
	}
}

func TestDraftRoundTripSyntheticNumeric(t *testing.T) {
	q := sqlc.Question{
		ID:            uuid.New(),
		QuestionType:  "numeric",
		NumericAnswer: pgtype.Float8{Float64: 42.5, Valid: true},
		NumericUnit:   "N",
		PromptMd:      "Find the force.",
	}
	synth := questions.SynthesizeMCQ(q)
	if len(synth) != 4 {
		t.Fatalf("expected 4 synthetic options, got %d", len(synth))
	}

	for _, opt := range synth {
		chosen := opt.ID
		isCorrect, selOpt, numIn := gradeExamAnswer(q, nil, examAnswerInput{QuestionID: q.ID, SelectedOptionID: &chosen})
		if isCorrect != opt.IsCorrect || selOpt.Valid || !numIn.Valid {
			t.Fatalf("option %s graded wrongly: correct=%v selOpt=%v numIn=%v", opt.Label, isCorrect, selOpt.Valid, numIn.Valid)
		}

		// What the autosave stored must come back as the same option, and grade the same.
		draft := sqlc.MockExamAnswer{QuestionID: q.ID, NumericInput: numIn}
		in, ok := draftToInput(q, nil, draft)
		if !ok || in.SelectedOptionID == nil || *in.SelectedOptionID != opt.ID {
			t.Fatalf("draft for option %s did not restore to the same option", opt.Label)
		}
		again, _, _ := gradeExamAnswer(q, nil, in)
		if again != opt.IsCorrect {
			t.Fatalf("restored draft for option %s graded %v, want %v", opt.Label, again, opt.IsCorrect)
		}
	}
}

func TestDraftMCQAndUnanswered(t *testing.T) {
	right, wrong := uuid.New(), uuid.New()
	q := sqlc.Question{ID: uuid.New(), QuestionType: "mcq"}
	opts := []sqlc.QuestionOption{{ID: wrong, QuestionID: q.ID}, {ID: right, QuestionID: q.ID, IsCorrect: true}}

	draft := sqlc.MockExamAnswer{QuestionID: q.ID, SelectedOptionID: pgtype.UUID{Bytes: right, Valid: true}}
	inputs := draftInputs([]sqlc.Question{q}, map[uuid.UUID][]sqlc.QuestionOption{q.ID: opts}, []sqlc.MockExamAnswer{draft})
	in, ok := inputs[q.ID]
	if !ok {
		t.Fatal("answered MCQ draft was dropped")
	}
	if correct, _, _ := gradeExamAnswer(q, opts, in); !correct {
		t.Fatal("restored correct MCQ draft should grade correct")
	}

	// A cleared answer (both columns NULL) is unanswered, not a guess.
	cleared := sqlc.MockExamAnswer{QuestionID: q.ID}
	if inputs := draftInputs([]sqlc.Question{q}, nil, []sqlc.MockExamAnswer{cleared}); len(inputs) != 0 {
		t.Fatal("cleared draft must not count as an answer")
	}

	// An option from another question is ignored.
	foreign := uuid.New()
	if correct, selOpt, _ := gradeExamAnswer(q, opts, examAnswerInput{QuestionID: q.ID, SelectedOptionID: &foreign}); correct || selOpt.Valid {
		t.Fatal("foreign option must grade as unanswered")
	}
}
