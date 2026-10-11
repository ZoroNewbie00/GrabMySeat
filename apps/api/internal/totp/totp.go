package totp

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha1"
	"encoding/base32"
	"encoding/binary"
	"fmt"
	"net/url"
	"strings"
	"time"
)

// GenerateSecret produces a random 16-byte base32-encoded TOTP secret.
func GenerateSecret() (string, error) {
	bytes := make([]byte, 10)
	if _, err := rand.Read(bytes); err != nil {
		return "", err
	}
	return base32.StdEncoding.WithPadding(base32.NoPadding).EncodeToString(bytes), nil
}

// GenerateURI produces an otpauth:// URI compatible with Google Authenticator and Apple Keychain.
func GenerateURI(secret, account, issuer string) string {
	v := url.Values{}
	v.Set("secret", secret)
	v.Set("issuer", issuer)
	v.Set("algorithm", "SHA1")
	v.Set("digits", "6")
	v.Set("period", "30")

	label := url.PathEscape(issuer + ":" + account)
	return fmt.Sprintf("otpauth://totp/%s?%s", label, v.Encode())
}

// VerifyCode checks whether code is valid for secret within a +/- 1 step window (30 seconds).
func VerifyCode(secret, code string) bool {
	cleanSecret := strings.ToUpper(strings.TrimSpace(secret))
	key, err := base32.StdEncoding.WithPadding(base32.NoPadding).DecodeString(cleanSecret)
	if err != nil {
		// Try standard padding
		key, err = base32.StdEncoding.DecodeString(cleanSecret)
		if err != nil {
			return false
		}
	}

	cleanCode := strings.TrimSpace(code)
	if len(cleanCode) != 6 {
		return false
	}

	currentTime := time.Now().Unix()
	step := int64(30)

	// Check window: current, -1 step, +1 step
	for _, offset := range []int64{0, -1, 1} {
		interval := (currentTime / step) + offset
		if generateTOTP(key, interval) == cleanCode {
			return true
		}
	}

	return false
}

func generateTOTP(key []byte, interval int64) string {
	buf := make([]byte, 8)
	binary.BigEndian.PutUint64(buf, uint64(interval))

	mac := hmac.New(sha1.New, key)
	mac.Write(buf)
	h := mac.Sum(nil)

	offset := h[len(h)-1] & 0x0f
	code := binary.BigEndian.Uint32(h[offset:offset+4]) & 0x7fffffff
	otp := code % 1000000

	return fmt.Sprintf("%06d", otp)
}
