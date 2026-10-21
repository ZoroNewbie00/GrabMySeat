package handlers

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
)

func TestTokenResponseIncludesSafeProfileFields(t *testing.T) {
	body, err := json.Marshal(tokenResponse{
		UserID: 42,
		Role:   "CUSTOMER",
		Name:   "Customer",
		Email:  "customer@example.com",
	})
	if err != nil {
		t.Fatalf("marshal token response: %v", err)
	}

	var payload map[string]any
	if err := json.Unmarshal(body, &payload); err != nil {
		t.Fatalf("unmarshal token response: %v", err)
	}

	if payload["name"] != "Customer" {
		t.Fatalf("name = %v, want Customer", payload["name"])
	}
	if payload["email"] != "customer@example.com" {
		t.Fatalf("email = %v, want customer@example.com", payload["email"])
	}
}

func TestRefreshCookieIsHttpOnlyAndPersistent(t *testing.T) {
	handler := &Handler{cfg: testConfig()}
	handler.cfg.JWT.CookieName = "gms_refresh"
	handler.cfg.JWT.CookiePath = "/api/auth"
	handler.cfg.JWT.RefreshTTL = 7 * 24 * time.Hour
	recorder := httptest.NewRecorder()
	context, _ := gin.CreateTestContext(recorder)

	handler.setRefreshCookie(context, "refresh-token")

	cookie := recorder.Result().Cookies()[0]
	if !cookie.HttpOnly {
		t.Fatal("refresh cookie is not HttpOnly")
	}
	if cookie.MaxAge <= 0 {
		t.Fatalf("refresh cookie MaxAge = %d, want persistent cookie", cookie.MaxAge)
	}
	if cookie.Path != handler.cfg.JWT.CookiePath {
		t.Fatalf("refresh cookie Path = %q, want %q", cookie.Path, handler.cfg.JWT.CookiePath)
	}
	if cookie.SameSite != http.SameSiteLaxMode {
		t.Fatalf("refresh cookie SameSite = %v, want Lax", cookie.SameSite)
	}
}
