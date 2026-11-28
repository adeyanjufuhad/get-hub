package handlers

import (
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/adeyanjufuhad/get-hub/backend/internal/analytics"
	"github.com/adeyanjufuhad/get-hub/backend/internal/auth"
	httpapi "github.com/adeyanjufuhad/get-hub/backend/internal/http"
)

// AnalyticsHandler serves the presence heartbeat and the admin console's analytics.
type AnalyticsHandler struct {
	repo   *analytics.Repo
	logger *slog.Logger
}

func NewAnalyticsHandler(repo *analytics.Repo, logger *slog.Logger) *AnalyticsHandler {
	return &AnalyticsHandler{repo: repo, logger: logger}
}

type heartbeatRequest struct {
	VisitorID string `json:"visitor_id"`
	Path      string `json:"path"`
	Installed bool   `json:"installed"`
	PageView  bool   `json:"page_view"`
}

// Heartbeat records that a browser has the site open. It never fails loudly: analytics
// must not get in the way of studying.
func (h *AnalyticsHandler) Heartbeat(w http.ResponseWriter, r *http.Request) {
	var req heartbeatRequest
	if err := httpapi.DecodeJSON(w, r, &req); err != nil || !analytics.ValidVisitorID(req.VisitorID) {
		httpapi.WriteError(w, http.StatusBadRequest, "INVALID_HEARTBEAT", "Invalid heartbeat.")
		return
	}

	hb := analytics.Heartbeat{
		VisitorID: req.VisitorID,
		Path:      analytics.NormalizePath(req.Path),
		Device:    analytics.DeviceFromUserAgent(r.UserAgent()),
		Installed: req.Installed,
		PageView:  req.PageView,
	}
	id, signedIn := auth.FromContext(r.Context())
	if signedIn {
		hb.UserID = &id.UserID
	}
	if err := h.repo.RecordHeartbeat(r.Context(), hb); err != nil {
		h.logger.Warn("presence heartbeat failed", "error", err)
	}
	// signed_in lets the site notice an expired access cookie and refresh it, so a
	// student reading one page for a long time doesn't show up as a guest.
	httpapi.WriteJSON(w, http.StatusOK, map[string]any{"signed_in": signedIn})
}

func queryInt(r *http.Request, key string, def, min, max int) int {
	n, err := strconv.Atoi(r.URL.Query().Get(key))
	if err != nil || n < min || n > max {
		return def
	}
	return n
}

func (h *AnalyticsHandler) Overview(w http.ResponseWriter, r *http.Request) {
	days := queryInt(r, "days", 30, 7, 90)
	out, err := h.repo.Overview(r.Context(), days)
	if err != nil {
		h.logger.Error("admin overview failed", "error", err)
		httpapi.WriteError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Could not load analytics.")
		return
	}
	httpapi.WriteJSON(w, http.StatusOK, out)
}

func (h *AnalyticsHandler) Online(w http.ResponseWriter, r *http.Request) {
	visitors, err := h.repo.Online(r.Context())
	if err != nil {
		h.logger.Error("admin online list failed", "error", err)
		httpapi.WriteError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Could not load online visitors.")
		return
	}
	signedIn := 0
	for _, v := range visitors {
		if v.UserID != nil {
			signedIn++
		}
	}
	httpapi.WriteJSON(w, http.StatusOK, map[string]any{
		"window_seconds": int(analytics.OnlineWindow.Seconds()),
		"total":          len(visitors),
		"signed_in":      signedIn,
		"guests":         len(visitors) - signedIn,
		"visitors":       visitors,
	})
}

func (h *AnalyticsHandler) ListUsers(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	params := analytics.UserListParams{
		Query:      strings.TrimSpace(q.Get("q")),
		Department: strings.TrimSpace(q.Get("department")),
		Sort:       q.Get("sort"),
		Limit:      queryInt(r, "limit", 25, 1, 200),
		Offset:     queryInt(r, "offset", 0, 0, 1_000_000),
	}
	if len(params.Query) > 100 {
		params.Query = params.Query[:100]
	}
	users, total, err := h.repo.ListUsers(r.Context(), params)
	if err != nil {
		h.logger.Error("admin user list failed", "error", err)
		httpapi.WriteError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Could not load users.")
		return
	}
	departments, err := h.repo.Departments(r.Context())
	if err != nil {
		h.logger.Error("admin department list failed", "error", err)
		departments = []analytics.Bucket{}
	}
	httpapi.WriteJSON(w, http.StatusOK, map[string]any{"users": users, "total": total, "departments": departments})
}

func (h *AnalyticsHandler) GetUser(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "userId"))
	if err != nil {
		httpapi.WriteError(w, http.StatusBadRequest, "INVALID_ID", "Invalid user ID.")
		return
	}
	detail, err := h.repo.UserDetail(r.Context(), id)
	if errors.Is(err, analytics.ErrUserNotFound) {
		httpapi.WriteError(w, http.StatusNotFound, "NOT_FOUND", "User not found.")
		return
	}
	if err != nil {
		h.logger.Error("admin user detail failed", "error", err)
		httpapi.WriteError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Could not load this user.")
		return
	}
	httpapi.WriteJSON(w, http.StatusOK, detail)
}

func (h *AnalyticsHandler) ListTests(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	status := q.Get("status")
	if status != "submitted" && status != "in_progress" && status != "abandoned" {
		status = ""
	}
	tests, total, err := h.repo.ListTests(r.Context(), analytics.TestListParams{
		Course: strings.TrimSpace(q.Get("course")),
		Status: status,
		Limit:  queryInt(r, "limit", 25, 1, 200),
		Offset: queryInt(r, "offset", 0, 0, 1_000_000),
	})
	if err != nil {
		h.logger.Error("admin test list failed", "error", err)
		httpapi.WriteError(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Could not load tests.")
		return
	}
	httpapi.WriteJSON(w, http.StatusOK, map[string]any{"tests": tests, "total": total})
}
