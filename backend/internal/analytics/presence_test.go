package analytics

import (
	"testing"
	"time"
)

func TestNormalizePath(t *testing.T) {
	cases := map[string]string{
		"":                     "/",
		"dashboard":            "/",
		"/":                    "/",
		"/dashboard/":          "/dashboard",
		"/courses/get-205?x=1": "/courses/get-205",
		"/mock-exams/3f2b6c1e-9a0d-4c55-8f7e-1b2c3d4e5f60": "/mock-exams/:id",
		"/practice/123#top": "/practice/:id",
	}
	for in, want := range cases {
		if got := NormalizePath(in); got != want {
			t.Errorf("NormalizePath(%q) = %q, want %q", in, got, want)
		}
	}
	long := "/" + string(make([]byte, 300))
	if got := NormalizePath(long); len(got) > 120 {
		t.Errorf("NormalizePath did not cap length: %d", len(got))
	}
}

func TestDeviceFromUserAgent(t *testing.T) {
	cases := map[string]string{
		"Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148":     "mobile",
		"Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/120 Mobile Safari/537.36": "mobile",
		"Mozilla/5.0 (Linux; Android 13; SM-X200) Chrome/120 Safari/537.36":        "tablet",
		"Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)":                            "tablet",
		"Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120 Safari/537.36":       "desktop",
		"": "desktop",
	}
	for ua, want := range cases {
		if got := DeviceFromUserAgent(ua); got != want {
			t.Errorf("DeviceFromUserAgent(%q) = %q, want %q", ua, got, want)
		}
	}
}

func TestValidVisitorID(t *testing.T) {
	for _, ok := range []string{"abcdefgh", "v_3f2b6c1e9a0d4c558f7e", "A-b_C-d_E-f_G-h"} {
		if !ValidVisitorID(ok) {
			t.Errorf("ValidVisitorID(%q) = false, want true", ok)
		}
	}
	for _, bad := range []string{"", "short", "has space in it", "semi;colon;id", string(make([]byte, 65))} {
		if ValidVisitorID(bad) {
			t.Errorf("ValidVisitorID(%q) = true, want false", bad)
		}
	}
}

func TestLagosDay(t *testing.T) {
	// 23:30 UTC on 1 Dec is already 2 Dec in Lagos (UTC+1).
	got := dateParam(LagosDay(time.Date(2026, 12, 1, 23, 30, 0, 0, time.UTC)))
	if got != "2026-12-02" {
		t.Errorf("LagosDay crossed midnight wrong: %s", got)
	}
}
