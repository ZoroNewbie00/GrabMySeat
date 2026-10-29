// Package auth implements the two halves of authentication: bcrypt password
// handling and RS256 JSON Web Tokens.
//
// The token half is written to one rule: the verifier pins everything. It pins
// the algorithm, the issuer, the audience and requires an expiry. A verifier
// that accepts whatever "alg" the token claims is vulnerable to the alg=none
// bypass and to the HS256/RS256 key-confusion attack, where a client signs its
// own token with the *public* key. golang-jwt's WithValidMethods is what closes
// both holes, so it is not optional and not configurable.
package auth

import (
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/hex"
	"encoding/pem"
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v5"

	"github.com/grabmyseat/backend/internal/config"
	"github.com/grabmyseat/backend/internal/models"
)

// Errors returned by this package. Callers translate them into 401s and must not
// echo their text verbatim to a client beyond "session invalid".
var (
	ErrInvalidToken  = errors.New("auth: token is not valid")
	ErrWeakPassword  = errors.New("auth: password does not meet the policy")
	ErrNoKeyMaterial = errors.New("auth: JWT key material is not configured")
)

// signingMethod is pinned to RS256 everywhere. It is a constant, not a setting:
// making the algorithm configurable is exactly how algorithm-confusion bugs get
// introduced.
var signingMethod = jwt.SigningMethodRS256

// Claims is the token payload.
//
// Role is a models.Role, and Verify rejects any token whose role is not one of
// the two known values. A token with role "SUPERUSER" is a forgery attempt, not
// a customer.
type Claims struct {
	Role models.Role `json:"role"`
	// Name and Email travel in the token so a signed profile can be shown without
	// a database read on every request. They are display data only: nothing
	// authorises on them, and a tampered token fails the signature check before
	// either is read.
	Name  string `json:"name,omitempty"`
	Email string `json:"email,omitempty"`
	jwt.RegisteredClaims
}

// Manager signs and verifies access tokens.
type Manager struct {
	privateKey *rsa.PrivateKey
	publicKey  *rsa.PublicKey
	issuer     string
	audience   string
	accessTTL  time.Duration
	leeway     time.Duration

	// now is overridable in tests so expiry behaviour is testable without
	// sleeping.
	now func() time.Time
}

// NewManager builds a Manager from already-loaded key material.
func NewManager(privateKey *rsa.PrivateKey, publicKey *rsa.PublicKey, cfg config.JWTConfig) *Manager {
	return &Manager{
		privateKey: privateKey,
		publicKey:  publicKey,
		issuer:     cfg.Issuer,
		audience:   cfg.Audience,
		accessTTL:  cfg.AccessTTL,
		leeway:     cfg.Leeway,
		now:        time.Now,
	}
}

// LoadManager reads the RSA key pair from disk or from inline PEM content.
//
// Key material is resolved in priority order:
//  1. Inline PEM content (JWT_PRIVATE_KEY_CONTENT / JWT_PUBLIC_KEY_CONTENT) —
//     used in cloud deployments (Railway, Vercel) where writing files to the
//     container filesystem is impractical.
//  2. File path (JWT_PRIVATE_KEY_PATH / JWT_PUBLIC_KEY_PATH) — used locally.
//
// The private key must never be readable by the frontend or baked into an image.
func LoadManager(cfg config.JWTConfig) (*Manager, error) {
	var (
		privateKey *rsa.PrivateKey
		publicKey  *rsa.PublicKey
		err        error
	)

	switch {
	case cfg.PrivateKeyContent != "":
		privateKey, err = ParsePrivateKey([]byte(cfg.PrivateKeyContent))
	case cfg.PrivateKeyPath != "":
		privateKey, err = LoadPrivateKey(cfg.PrivateKeyPath)
	default:
		return nil, ErrNoKeyMaterial
	}
	if err != nil {
		return nil, err
	}

	switch {
	case cfg.PublicKeyContent != "":
		publicKey, err = ParsePublicKey([]byte(cfg.PublicKeyContent))
	case cfg.PublicKeyPath != "":
		publicKey, err = LoadPublicKey(cfg.PublicKeyPath)
	default:
		return nil, ErrNoKeyMaterial
	}
	if err != nil {
		return nil, err
	}

	if publicKey.N.Cmp(privateKey.N) != 0 {
		return nil, errors.New("auth: the public key does not match the private key")
	}
	if bits := privateKey.N.BitLen(); bits < 2048 {
		return nil, fmt.Errorf("auth: RSA key is %d bits; 2048 is the minimum", bits)
	}
	return NewManager(privateKey, publicKey, cfg), nil
}

// normalizePEM cleans up PEM key content that may have arrived from an environment
// variable with escaped newlines (\n), surrounding quotes, or base64 encoding.
func normalizePEM(raw []byte) []byte {
	s := strings.TrimSpace(string(raw))
	if len(s) == 0 {
		return raw
	}
	// Strip surrounding quotes if present from .env parsing
	if len(s) >= 2 {
		if (s[0] == '"' && s[len(s)-1] == '"') || (s[0] == '\'' && s[len(s)-1] == '\'') {
			s = s[1 : len(s)-1]
		}
	}
	// Replace literal \n with real newline characters
	s = strings.ReplaceAll(s, `\r\n`, "\n")
	s = strings.ReplaceAll(s, `\n`, "\n")
	s = strings.ReplaceAll(s, "\r", "")

	// Check if this decodes as PEM directly
	block, _ := pem.Decode([]byte(s))
	if block != nil {
		return []byte(s)
	}

	// Try base64 decoding if direct PEM decode didn't find a block
	if decoded, err := base64.StdEncoding.DecodeString(s); err == nil {
		decStr := strings.ReplaceAll(string(decoded), `\r\n`, "\n")
		decStr = strings.ReplaceAll(decStr, `\n`, "\n")
		if b, _ := pem.Decode([]byte(decStr)); b != nil {
			return []byte(decStr)
		}
	}
	if decoded, err := base64.RawStdEncoding.DecodeString(s); err == nil {
		decStr := strings.ReplaceAll(string(decoded), `\r\n`, "\n")
		decStr = strings.ReplaceAll(decStr, `\n`, "\n")
		if b, _ := pem.Decode([]byte(decStr)); b != nil {
			return []byte(decStr)
		}
	}

	return []byte(s)
}

// ParsePrivateKey decodes a PEM-encoded PKCS#1 or PKCS#8 RSA private key from
// raw bytes. This is used when the key is supplied as an inline environment
// variable rather than a file path.
func ParsePrivateKey(raw []byte) (*rsa.PrivateKey, error) {
	block, _ := pem.Decode(normalizePEM(raw))
	if block == nil {
		return nil, errors.New("auth: private key content is not PEM encoded")
	}
	if key, err := x509.ParsePKCS1PrivateKey(block.Bytes); err == nil {
		return key, nil
	}
	parsed, err := x509.ParsePKCS8PrivateKey(block.Bytes)
	if err != nil {
		return nil, fmt.Errorf("auth: parse private key: %w", err)
	}
	key, ok := parsed.(*rsa.PrivateKey)
	if !ok {
		return nil, errors.New("auth: private key is not RSA")
	}
	return key, nil
}

// ParsePublicKey decodes a PEM-encoded PKIX RSA public key from raw bytes.
// This is used when the key is supplied as an inline environment variable.
func ParsePublicKey(raw []byte) (*rsa.PublicKey, error) {
	block, _ := pem.Decode(normalizePEM(raw))
	if block == nil {
		return nil, errors.New("auth: public key content is not PEM encoded")
	}
	if parsed, err := x509.ParsePKIXPublicKey(block.Bytes); err == nil {
		key, ok := parsed.(*rsa.PublicKey)
		if !ok {
			return nil, errors.New("auth: public key is not RSA")
		}
		return key, nil
	}
	cert, err := x509.ParseCertificate(block.Bytes)
	if err != nil {
		return nil, fmt.Errorf("auth: parse public key: %w", err)
	}
	key, ok := cert.PublicKey.(*rsa.PublicKey)
	if !ok {
		return nil, errors.New("auth: certificate does not carry an RSA key")
	}
	return key, nil
}

// LoadPrivateKey reads a PEM-encoded PKCS#1 or PKCS#8 RSA private key from a file.
func LoadPrivateKey(path string) (*rsa.PrivateKey, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("auth: read private key: %w", err)
	}
	return ParsePrivateKey(raw)
}

// LoadPublicKey reads a PEM-encoded PKIX or certificate public key from a file.
func LoadPublicKey(path string) (*rsa.PublicKey, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, fmt.Errorf("auth: read public key: %w", err)
	}
	return ParsePublicKey(raw)
}

// Issue mints an access token for an already-authenticated principal.
//
// The subject is the user id and the role travels in the claim. The role claim's
// only jobs are to select the route group and to select the MySQL pool; MySQL
// itself remains the enforcement point, so a forged role still cannot write
// anything customer_role cannot write.
func (m *Manager) Issue(userID int64, role models.Role) (string, time.Time, error) {
	return m.IssueWithProfile(userID, role, "", "")
}

// IssueWithProfile mints an access token that also carries the display name and
// email, so the frontend can render a header without a profile endpoint.
func (m *Manager) IssueWithProfile(userID int64, role models.Role, name, email string) (string, time.Time, error) {
	if m.privateKey == nil {
		return "", time.Time{}, ErrNoKeyMaterial
	}
	if !role.Valid() {
		return "", time.Time{}, models.ErrUnknownRole
	}
	if userID <= 0 {
		return "", time.Time{}, errors.New("auth: user id must be positive")
	}

	now := m.now().UTC()
	// Access tokens are capped at one hour at the minting point, regardless of how
	// the Manager was constructed. Config validation already enforces this for the
	// production path; this guard keeps the property true for a Manager built
	// directly, so no code path can ever issue a longer-lived token.
	ttl := m.accessTTL
	if ttl > time.Hour {
		ttl = time.Hour
	}
	expiresAt := now.Add(ttl)
	claims := &Claims{
		Role:  role,
		Name:  name,
		Email: email,
		RegisteredClaims: jwt.RegisteredClaims{
			Issuer:    m.issuer,
			Subject:   strconv.FormatInt(userID, 10),
			Audience:  jwt.ClaimStrings{m.audience},
			ExpiresAt: jwt.NewNumericDate(expiresAt),
			IssuedAt:  jwt.NewNumericDate(now),
			NotBefore: jwt.NewNumericDate(now),
			ID:        newOpaqueToken(16),
		},
	}

	signed, err := jwt.NewWithClaims(signingMethod, claims).SignedString(m.privateKey)
	if err != nil {
		return "", time.Time{}, fmt.Errorf("auth: sign token: %w", err)
	}
	return signed, expiresAt, nil
}

// Verify checks a token's signature and every pinned claim.
//
// It returns a models.Principal, which is the only source of UserID and Role
// anywhere downstream of this function. Nothing else in the service is allowed
// to construct one from request data.
func (m *Manager) Verify(raw string) (models.Principal, error) {
	if m.publicKey == nil {
		return models.Principal{}, ErrNoKeyMaterial
	}
	if strings.TrimSpace(raw) == "" {
		return models.Principal{}, ErrInvalidToken
	}

	claims := &Claims{}
	parser := jwt.NewParser(
		// Rejects alg=none and any HMAC-signed token, which closes both the
		// algorithm-confusion and the "signed with the public key" attacks.
		jwt.WithValidMethods([]string{jwt.SigningMethodRS256.Alg()}),
		jwt.WithIssuer(m.issuer),
		jwt.WithAudience(m.audience),
		jwt.WithExpirationRequired(),
		jwt.WithIssuedAt(),
		jwt.WithLeeway(m.leeway),
		// The same clock Issue uses, so a token minted and verified by this manager
		// cannot disagree about what time it is. In production m.now is time.Now.
		jwt.WithTimeFunc(m.now),
	)

	token, err := parser.ParseWithClaims(raw, claims, func(t *jwt.Token) (any, error) {
		// Second, explicit check. WithValidMethods already filtered by alg, but
		// comparing the method pointer makes the intent impossible to miss when
		// this function is read in a viva.
		if t.Method != jwt.SigningMethodRS256 {
			return nil, fmt.Errorf("%w: unexpected signing method %v", ErrInvalidToken, t.Header["alg"])
		}
		return m.publicKey, nil
	})
	if err != nil || token == nil || !token.Valid {
		return models.Principal{}, fmt.Errorf("%w: %v", ErrInvalidToken, err)
	}
	if !claims.Role.Valid() {
		// A signature-valid token with a role outside the closed set is a
		// forgery or a bug. Either way it never becomes a principal.
		return models.Principal{}, fmt.Errorf("%w: role %q is not a known role", ErrInvalidToken, claims.Role)
	}

	userID, err := strconv.ParseInt(claims.Subject, 10, 64)
	if err != nil || userID <= 0 {
		return models.Principal{}, fmt.Errorf("%w: subject is not a positive user id", ErrInvalidToken)
	}

	principal := models.Principal{
		UserID: userID,
		Role:   claims.Role,
		Name:   claims.Name,
		Email:  claims.Email,
	}
	if claims.ID != "" {
		principal.TokenID = claims.ID
	}
	if claims.IssuedAt != nil {
		principal.IssuedAt = claims.IssuedAt.Time
	}
	if claims.ExpiresAt != nil {
		principal.ExpiresAt = claims.ExpiresAt.Time
	}
	return principal, nil
}

// TTL returns the configured access token lifetime.
func (m *Manager) TTL() time.Duration { return m.accessTTL }

// SetClock replaces the manager's clock. Test-only.
func (m *Manager) SetClock(now func() time.Time) { m.now = now }

// newOpaqueToken returns n random bytes as lowercase hex. crypto/rand is used
// for every security-relevant random value in this package; math/rand is never
// used for a token, a ticket code or a salt.
func newOpaqueToken(n int) string {
	buf := make([]byte, n)
	if _, err := rand.Read(buf); err != nil {
		// crypto/rand failing means the platform has no entropy source. There is
		// no safe fallback, so fail loudly.
		panic("auth: crypto/rand unavailable: " + err.Error())
	}
	return hex.EncodeToString(buf)
}

// NewRefreshToken returns a fresh opaque refresh token and the SHA-256 hash to
// store.
//
// Only the hash is persisted. A database dump therefore contains no usable
// refresh token, and the 64-character hash column is exactly what
// sp_store_refresh_token expects.
func NewRefreshToken() (token string, hash string, err error) {
	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		return "", "", fmt.Errorf("auth: generate refresh token: %w", err)
	}
	token = base64.RawURLEncoding.EncodeToString(raw)
	return token, HashToken(token), nil
}

// NewRefreshFamily returns a fresh rotation-family id: 16 random bytes as the
// 32 hex characters refresh_tokens.family_id requires. Every token descended
// from one login shares a family, so a replay can revoke all of them.
func NewRefreshFamily() string {
	return newOpaqueToken(16)
}

// HashToken returns the lowercase hex SHA-256 of a token.
func HashToken(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}
