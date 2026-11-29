package server

import (
	"errors"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/time/rate"

	"github.com/adeyanjufuhad/get-hub/backend/internal/access"
	"github.com/adeyanjufuhad/get-hub/backend/internal/analytics"
	"github.com/adeyanjufuhad/get-hub/backend/internal/auth"
	"github.com/adeyanjufuhad/get-hub/backend/internal/config"
	"github.com/adeyanjufuhad/get-hub/backend/internal/db/sqlc"
	"github.com/adeyanjufuhad/get-hub/backend/internal/http/handlers"
	"github.com/adeyanjufuhad/get-hub/backend/internal/library"
)

// NewRouter constructs the chi HTTP router with CORS, logging, rate limiting, auth, and access middleware.
func NewRouter(cfg config.Config, pool *pgxpool.Pool, logger *slog.Logger) http.Handler {
	queries := sqlc.New(pool)
	tokenMgr := auth.NewTokenManager(cfg.JWTSecret, cfg.AccessTokenTTL, cfg.RefreshTokenTTL)
	googleOAuth := auth.NewGoogleOAuth(cfg.GoogleClientID, cfg.GoogleClientSecret, cfg.GoogleRedirectURL)
	policy := access.Policy{EnforcePaid: cfg.EnforcePaidGating}

	// Rate limit auth endpoints: ~20 req/min with burst 10 per IP
	authLimiter := auth.NewIPRateLimiter(rate.Every(3*time.Second), 10)

	healthH := handlers.NewHealthHandler(pool)
	authH := handlers.NewAuthHandler(queries, tokenMgr, googleOAuth, cfg)
	avatarH := handlers.NewAvatarHandler(queries)
	coursesH := handlers.NewCoursesHandler(queries, cfg, policy)
	practiceH := handlers.NewPracticeHandler(queries, cfg, policy)
	examsH := handlers.NewExamsHandler(queries, cfg, policy)
	dashboardH := handlers.NewDashboardHandler(queries, cfg, examsH)
	adminH := handlers.NewAdminHandler(queries, cfg)
	analyticsH := handlers.NewAnalyticsHandler(analytics.NewRepo(pool), logger)
	// Presence heartbeats arrive about once a minute per open tab; campus networks put
	// many students behind one IP, so this limit is generous and only stops floods.
	presenceLimiter := auth.NewIPRateLimiter(rate.Limit(5), 120)

	// Notes library: the catalogue always loads; downloads need object storage configured.
	var libraryStorage library.Storage
	if s, err := library.NewStorage(cfg.LibraryStorage()); err == nil {
		libraryStorage = s
	} else if !errors.Is(err, library.ErrNotConfigured) {
		logger.Error("library storage disabled", "error", err)
	} else {
		logger.Info("library downloads disabled: LIBRARY_S3_* not set")
	}
	libraryH := handlers.NewLibraryHandler(library.NewRepo(pool), libraryStorage, logger)
	// ~30 download links per minute per IP, burst 15
	downloadLimiter := auth.NewIPRateLimiter(rate.Every(2*time.Second), 15)

	r := chi.NewRouter()
	r.Use(middleware.RequestID)
	r.Use(middleware.RealIP)
	r.Use(middleware.Recoverer)
	r.Use(middleware.Timeout(30 * time.Second))
	r.Use(requestLogger(logger))
	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   []string{cfg.FrontendURL},
		AllowedMethods:   []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Accept", "Authorization", "Content-Type", "X-Requested-With"},
		AllowCredentials: true,
		MaxAge:           300,
	}))

	// Healthcheck
	r.Get("/healthz", healthH.Check)

	// Safe static upload serving for admin-uploaded SVG/PNG/WebP assets
	fileServer := http.StripPrefix("/uploads/", http.FileServer(http.Dir(cfg.UploadDir)))
	r.Get("/uploads/*", func(w http.ResponseWriter, req *http.Request) {
		if strings.Contains(req.URL.Path, "..") {
			http.NotFound(w, req)
			return
		}
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox")
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		fileServer.ServeHTTP(w, req)
	})

	r.Route("/api/v1", func(r chi.Router) {
		// Auth endpoints (rate-limited)
		r.Route("/auth", func(r chi.Router) {
			r.Get("/providers", authH.Providers)
			r.With(authLimiter.Middleware).Post("/register", authH.Register)
			r.With(authLimiter.Middleware).Post("/login", authH.Login)
			r.With(authLimiter.Middleware).Post("/refresh", authH.Refresh)
			r.Post("/logout", authH.Logout)
			r.With(authLimiter.Middleware).Get("/google/start", authH.GoogleStart)
			r.With(authLimiter.Middleware).Get("/google/callback", authH.GoogleCallback)
			r.With(auth.RequireAuth(tokenMgr)).Get("/me", authH.Me)
			r.With(auth.RequireAuth(tokenMgr)).Patch("/me", authH.UpdateMe)
			r.With(auth.RequireAuth(tokenMgr)).Put("/me/avatar", avatarH.Upload)
			r.With(auth.RequireAuth(tokenMgr)).Delete("/me/avatar", avatarH.Delete)
		})

		// Site presence heartbeat (guests and signed-in students) for admin analytics.
		r.With(presenceLimiter.Middleware, auth.OptionalAuth(tokenMgr)).Post("/presence", analyticsH.Heartbeat)

		// Profile photos: any signed-in user can load one (they appear next to names).
		r.With(auth.RequireAuth(tokenMgr)).Get("/users/{id}/avatar", avatarH.Serve)

		// Public or optionally-authenticated course catalogue
		r.With(auth.OptionalAuth(tokenMgr)).Get("/courses", coursesH.List)
		r.With(auth.OptionalAuth(tokenMgr)).Get("/courses/{slug}", coursesH.GetBySlug)

		// Authenticated student study routes
		r.Group(func(r chi.Router) {
			r.Use(auth.RequireAuth(tokenMgr))

			r.Get("/dashboard", dashboardH.Get)

			// Raw-materials library: disabled unless LIBRARY_ENABLED=true.
			if cfg.LibraryEnabled {
				r.Get("/library", libraryH.List)
				r.With(downloadLimiter.Middleware).Get("/library/{materialId}/download", libraryH.DownloadLink)
			}

			// Topic progress & practice (gated through single access.CanAccess middleware)
			r.With(access.RequireItemAccess(policy, coursesH.TopicAccessLoader)).
				Post("/topics/{topicId}/view", coursesH.MarkTopicViewed)
			r.With(access.RequireItemAccess(policy, coursesH.TopicAccessLoader)).
				Post("/topics/{topicId}/complete", coursesH.SetTopicCompleted)
			r.With(access.RequireItemAccess(policy, coursesH.TopicAccessLoader)).
				Get("/topics/{topicId}/questions", practiceH.ListTopicQuestions)

			r.With(access.RequireItemAccess(policy, practiceH.QuestionAccessLoader)).
				Post("/questions/{questionId}/attempt", practiceH.SubmitAttempt)

			// Mock exams (owner-isolated inside handler queries)
			r.Post("/courses/{slug}/mock-exams", examsH.Start)
			r.Get("/mock-exams", examsH.ListMine)
			r.Get("/mock-exams/{examId}", examsH.GetByID)
			r.Put("/mock-exams/{examId}/answers", examsH.SaveAnswers)
			r.Post("/mock-exams/{examId}/submit", examsH.Submit)
		})

		// Admin-only routes
		r.Route("/admin", func(r chi.Router) {
			r.Use(auth.RequireAuth(tokenMgr))
			r.Use(auth.RequireAdmin)

			r.Get("/metadata", adminH.ListMetadata)
			r.Get("/questions", adminH.ListQuestions)
			r.Post("/questions", adminH.CreateQuestion)
			r.Put("/questions/{questionId}", adminH.UpdateQuestion)
			r.Patch("/questions/{questionId}/status", adminH.UpdateStatus)
			r.Delete("/questions/{questionId}", adminH.DeleteQuestion)
			r.Post("/uploads", adminH.UploadImage)

			// Analytics for the admin console
			r.Get("/analytics/overview", analyticsH.Overview)
			r.Get("/analytics/online", analyticsH.Online)
			r.Get("/users", analyticsH.ListUsers)
			r.Get("/users/{userId}", analyticsH.GetUser)
			r.Get("/tests", analyticsH.ListTests)
		})
	})

	return r
}

func requestLogger(logger *slog.Logger) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			start := time.Now()
			ww := middleware.NewWrapResponseWriter(w, r.ProtoMajor)
			next.ServeHTTP(ww, r)
			logger.Info("http_request",
				"method", r.Method,
				"path", r.URL.Path,
				"status", ww.Status(),
				"bytes", ww.BytesWritten(),
				"duration_ms", time.Since(start).Milliseconds(),
				"request_id", middleware.GetReqID(r.Context()),
			)
		})
	}
}
