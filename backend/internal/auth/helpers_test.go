package auth

import (
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/pem"
	"os"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"

	"github.com/grabmyseat/backend/internal/config"
)

// One key pair for the whole package: RSA generation is the slowest thing in these
// tests and the key never has to be secret in a test.
var (
	testKeysOnce sync.Once
	testKeyPath  string
	testPubPath  string
	testKeyErr   error
)

func ensureTestKeys(t *testing.T) (string, string) {
	t.Helper()
	testKeysOnce.Do(func() {
		key, err := rsa.GenerateKey(rand.Reader, 2048)
		if err != nil {
			testKeyErr = err
			return
		}
		dir, err := os.MkdirTemp("", "gms-keys")
		if err != nil {
			testKeyErr = err
			return
		}
		testKeyPath = filepath.Join(dir, "jwt_private.pem")
		testPubPath = filepath.Join(dir, "jwt_public.pem")

		privPEM := pem.EncodeToMemory(&pem.Block{
			Type:  "PRIVATE KEY",
			Bytes: mustMarshalPKCS8(key),
		})
		pubDER, err := x509.MarshalPKIXPublicKey(&key.PublicKey)
		if err != nil {
			testKeyErr = err
			return
		}
		pubPEM := pem.EncodeToMemory(&pem.Block{Type: "PUBLIC KEY", Bytes: pubDER})

		if err := os.WriteFile(testKeyPath, privPEM, 0o600); err != nil {
			testKeyErr = err
			return
		}
		if err := os.WriteFile(testPubPath, pubPEM, 0o644); err != nil {
			testKeyErr = err
			return
		}
	})
	if testKeyErr != nil {
		t.Fatalf("test keys: %v", testKeyErr)
	}
	t.Cleanup(func() {})
	return testKeyPath, testPubPath
}

func mustMarshalPKCS8(key *rsa.PrivateKey) []byte {
	der, err := x509.MarshalPKCS8PrivateKey(key)
	if err != nil {
		panic(err)
	}
	return der
}

func writeTestKey(t *testing.T) string {
	t.Helper()
	private, _ := ensureTestKeys(t)
	return private
}

func writeTestPublicKey(t *testing.T) string {
	t.Helper()
	_, public := ensureTestKeys(t)
	return public
}

func testJWTConfig() config.JWTConfig {
	return config.JWTConfig{
		Issuer:     "grabmyseat",
		Audience:   "grabmyseat-web",
		AccessTTL:  15 * time.Minute,
		RefreshTTL: 7 * 24 * time.Hour,
		Leeway:     0,
	}
}

// signMapClaims signs arbitrary claims with the test private key, so a test can
// build a token the Manager never issued.
func signMapClaims(t *testing.T, manager *Manager, claims jwt.MapClaims) string {
	t.Helper()
	raw, err := jwt.NewWithClaims(jwt.SigningMethodRS256, claims).SignedString(manager.privateKey)
	if err != nil {
		t.Fatalf("sign claims: %v", err)
	}
	return raw
}

// signHS256 signs with the PUBLIC key as an HMAC secret, which is the key
// confusion attack an unpinned verifier accepts.
func signHS256(t *testing.T, manager *Manager, claims jwt.MapClaims) string {
	t.Helper()
	der, err := x509.MarshalPKIXPublicKey(manager.publicKey)
	if err != nil {
		t.Fatalf("marshal public key: %v", err)
	}
	raw, err := jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString(der)
	if err != nil {
		t.Fatalf("sign HS256: %v", err)
	}
	return raw
}
