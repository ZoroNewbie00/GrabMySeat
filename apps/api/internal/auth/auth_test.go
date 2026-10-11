package auth

import (
	"strings"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"

	"github.com/grabmyseat/backend/internal/models"
)

func TestHashPasswordIsBcryptCost12(t *testing.T) {
	hash, err := HashPassword("correct-horse-battery", "user@example.com")
	if err != nil {
		t.Fatalf("HashPassword: %v", err)
	}

	cost, err := HashCost(hash)
	if err != nil {
		t.Fatalf("HashCost: %v", err)
	}
	if cost != BcryptCost {
		t.Fatalf("cost = %d, want %d", cost, BcryptCost)
	}
	if strings.HasPrefix(hash, "$2a$12$") == false && strings.HasPrefix(hash, "$2b$12$") == false {
		t.Fatalf("hash %q is not a bcrypt cost-12 hash", hash)
	}
}

func TestVerifyPassword(t *testing.T) {
	hash, err := HashPassword("correct-horse-battery", "user@example.com")
	if err != nil {
		t.Fatalf("HashPassword: %v", err)
	}
	if err := VerifyPassword(hash, "correct-horse-battery"); err != nil {
		t.Fatalf("the right password was rejected: %v", err)
	}
	if err := VerifyPassword(hash, "wrong-password-entirely"); err == nil {
		t.Fatal("a wrong password was accepted")
	}
}

func TestPasswordPolicy(t *testing.T) {
	tests := []struct {
		password string
		email    string
		valid    bool
	}{
		{"correct-horse-battery", "user@example.com", true},
		{"short", "user@example.com", false},                   // under 10 bytes
		{"user@example.com", "user@example.com", false},        // password == email
		{strings.Repeat("a", 73), "user@example.com", false},   // over bcrypt's 72-byte ceiling
		{"aaaaaaaaaaaa", "user@example.com", true},             // long enough, low entropy is out of scope
		{"correct-horse-battery", "someone@example.com", true}, // password is not this account's email
	}
	for _, test := range tests {
		err := ValidatePassword(test.password, test.email)
		if test.valid != (err == nil) {
			t.Errorf("ValidatePassword(%.20q, %.20q) = %v, want valid = %v", test.password, test.email, err, test.valid)
		}
	}
}

func TestDummyHashIsCost12(t *testing.T) {
	// The timing equaliser must cost the same as a real hash, or a missing account
	// becomes detectable by response time.
	cost, err := HashCost(DummyHash())
	if err != nil {
		t.Fatalf("HashCost(DummyHash()): %v", err)
	}
	if cost != BcryptCost {
		t.Fatalf("dummy hash cost = %d, want %d", cost, BcryptCost)
	}
}

func TestHashTokenIsStableAndNotTheToken(t *testing.T) {
	token := "a-long-random-refresh-token"
	first := HashToken(token)
	second := HashToken(token)
	if first != second {
		t.Fatal("HashToken is not deterministic")
	}
	if strings.Contains(first, token) {
		t.Fatal("HashToken leaked the token")
	}
	if len(first) != 64 {
		t.Fatalf("HashToken length = %d, want 64 hex characters", len(first))
	}
	if HashToken(token+"x") == first {
		t.Fatal("HashToken collided on a one-character change")
	}
}

func TestNewRefreshTokenIsUnpredictable(t *testing.T) {
	first, firstHash, err := NewRefreshToken()
	if err != nil {
		t.Fatalf("NewRefreshToken: %v", err)
	}
	second, secondHash, err := NewRefreshToken()
	if err != nil {
		t.Fatalf("NewRefreshToken: %v", err)
	}
	if first == second {
		t.Fatal("two refresh tokens were identical")
	}
	if firstHash == secondHash {
		t.Fatal("two refresh hashes were identical")
	}
	if HashToken(first) != firstHash {
		t.Fatal("the returned hash is not the hash of the returned token")
	}
}

// --- JWT --------------------------------------------------------------------

func newTestManager(t *testing.T) *Manager {
	t.Helper()
	private, err := LoadPrivateKey(writeTestKey(t))
	if err != nil {
		t.Fatalf("LoadPrivateKey: %v", err)
	}
	public, err := LoadPublicKey(writeTestPublicKey(t))
	if err != nil {
		t.Fatalf("LoadPublicKey: %v", err)
	}
	return NewManager(private, public, testJWTConfig())
}

func TestIssueAndVerifyRoundTrip(t *testing.T) {
	manager := newTestManager(t)

	token, expiresAt, err := manager.IssueWithProfile(42, models.RoleCustomer, "Asha", "asha@example.com")
	if err != nil {
		t.Fatalf("Issue: %v", err)
	}
	if !expiresAt.After(time.Now()) {
		t.Fatalf("token is already expired: %v", expiresAt)
	}

	principal, err := manager.Verify(token)
	if err != nil {
		t.Fatalf("Verify: %v", err)
	}
	if principal.UserID != 42 {
		t.Errorf("UserID = %d, want 42", principal.UserID)
	}
	if principal.Role != models.RoleCustomer {
		t.Errorf("Role = %s, want CUSTOMER", principal.Role)
	}
	if principal.Email != "asha@example.com" {
		t.Errorf("Email = %q", principal.Email)
	}
}

func TestVerifyRejectsWrongIssuerAndAudience(t *testing.T) {
	manager := newTestManager(t)

	// Correctly signed, correct audience and issuer: the baseline that must pass,
	// so the two failures below are about the pinned claims and nothing else.
	claims := jwt.MapClaims{
		"sub": "42", "role": "CUSTOMER", "iss": manager.issuer, "aud": manager.audience,
		"exp": time.Now().Add(time.Hour).Unix(),
	}
	if _, err := manager.Verify(signMapClaims(t, manager, claims)); err != nil {
		t.Fatalf("a correctly signed token was rejected: %v", err)
	}

	claims["iss"] = "somebody-else"
	if _, err := manager.Verify(signMapClaims(t, manager, claims)); err == nil {
		t.Fatal("a token from another issuer was accepted")
	}

	claims["iss"] = manager.issuer
	claims["aud"] = "another-audience"
	if _, err := manager.Verify(signMapClaims(t, manager, claims)); err == nil {
		t.Fatal("a token for another audience was accepted")
	}

	delete(claims, "exp")
	if _, err := manager.Verify(signMapClaims(t, manager, claims)); err == nil {
		t.Fatal("a token with no expiry was accepted")
	}
}

func TestVerifyRejectsAlgNone(t *testing.T) {
	manager := newTestManager(t)
	// The classic bypass: alg=none with no signature.
	unsafe := jwt.NewWithClaims(jwt.SigningMethodNone, jwt.MapClaims{
		"sub": "42", "role": "ADMIN", "iss": manager.issuer, "aud": manager.audience,
		"exp": time.Now().Add(time.Hour).Unix(),
	})
	raw, err := unsafe.SignedString(jwt.UnsafeAllowNoneSignatureType)
	if err != nil {
		t.Fatalf("build alg=none token: %v", err)
	}
	if _, err := manager.Verify(raw); err == nil {
		t.Fatal("an alg=none token was accepted")
	}
}

func TestVerifyRejectsHS256KeyConfusion(t *testing.T) {
	manager := newTestManager(t)
	// Signed with HMAC using the PUBLIC key as the shared secret. The signature
	// verifies under the public key, so only an algorithm pin stops this.
	claims := jwt.MapClaims{
		"sub": "42", "role": "ADMIN", "iss": manager.issuer, "aud": manager.audience,
		"exp": time.Now().Add(time.Hour).Unix(),
	}
	raw := signHS256(t, manager, claims)
	if _, err := manager.Verify(raw); err == nil {
		t.Fatal("an HS256 token signed with the public key was accepted")
	}
}

func TestVerifyRejectsUnknownRole(t *testing.T) {
	manager := newTestManager(t)
	raw := signMapClaims(t, manager, jwt.MapClaims{
		"sub": "42", "role": "SUPERUSER", "iss": manager.issuer, "aud": manager.audience,
		"exp": time.Now().Add(time.Hour).Unix(),
	})
	if _, err := manager.Verify(raw); err == nil {
		t.Fatal("a token with a role outside the closed set was accepted")
	}
}

func TestVerifyRejectsExpiredToken(t *testing.T) {
	manager := newTestManager(t)
	issued := time.Unix(1_700_000_000, 0)
	manager.SetClock(func() time.Time { return issued })
	t.Cleanup(func() { manager.SetClock(time.Now) })

	raw, _, err := manager.Issue(42, models.RoleCustomer)
	if err != nil {
		t.Fatalf("Issue: %v", err)
	}
	if _, err := manager.Verify(raw); err != nil {
		t.Fatalf("a fresh token was rejected: %v", err)
	}

	manager.SetClock(func() time.Time { return issued.Add(manager.TTL() + time.Minute) })
	if _, err := manager.Verify(raw); err == nil {
		t.Fatal("an expired token was accepted")
	}
}

func TestVerifyRejectsGarbage(t *testing.T) {
	manager := newTestManager(t)
	for _, raw := range []string{"", "   ", "not.a.token", "a.b.c", strings.Repeat("x", 500)} {
		if _, err := manager.Verify(raw); err == nil {
			t.Errorf("Verify(%.10q) accepted garbage", raw)
		}
	}
}
