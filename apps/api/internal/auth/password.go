// Package auth — password half.
//
// The rules this file enforces:
//
//   - A plaintext password is never written anywhere. HashPassword is the only
//     way a password reaches the database, and its output is the only thing the
//     register and reset paths may bind.
//   - bcrypt cost is 12, matching the plan. It is a constant rather than a
//     setting because a lower cost is a silent downgrade of every stored hash.
//   - Login takes the same time whether or not the email exists. When the
//     lookup misses, VerifyPassword is still run against a real cost-12 hash so
//     response timing does not become an account-enumeration oracle.
package auth

import (
	"errors"
	"fmt"
	"strings"
	"unicode/utf8"

	"golang.org/x/crypto/bcrypt"
)

// BcryptCost is the work factor. Cost 12 is roughly 250 ms on a modern laptop,
// which is the plan's stated ceiling for a login.
const BcryptCost = 12

// Password length bounds, in bytes, because that is what bcrypt counts.
//
// The 72-byte ceiling is not advisory: bcrypt silently ignores anything past
// 72 bytes, so accepting a longer password would mean two different passwords
// authenticate the same account.
const (
	MinPasswordBytes = 10
	MaxPasswordBytes = 72
)

// dummyHash is a valid cost-12 bcrypt hash of an unguessable value. It exists so
// the "email not found" path performs the same key stretching as the "wrong
// password" path. CompareHashAndPassword on it always fails, which is the point:
// it burns the same CPU without granting anything.
//
// Regenerating it at start-up would add a full bcrypt round trip to boot for no
// benefit, which is why it is a constant.
const dummyHash = "$2a$12$k.aDEPh1sKUcNyNPAfbPAeXoVc/SQq.iUN0SlP8NmyN3CJQmO4Ro."

// ErrInvalidPassword is returned by VerifyPassword for any mismatch. It carries
// no detail, because the caller must not distinguish "no such user" from "wrong
// password".
var ErrInvalidPassword = errors.New("auth: password does not match")

// commonPasswords is a deliberately short deny-list. It is not a substitute for
// a breached-password service; it just stops "password123" from being accepted
// at the university lab, which is where a demo account gets brute forced.
var commonPasswords = map[string]struct{}{
	"password": {}, "password1": {}, "password123": {}, "passw0rd": {},
	"12345678": {}, "123456789": {}, "1234567890": {}, "qwerty123": {},
	"letmein1": {}, "welcome1": {}, "admin1234": {}, "iloveyou1": {},
	"abc12345": {}, "qwertyui": {}, "monkey123": {}, "dragon123": {},
}

// ValidatePassword applies the registration policy.
//
// email is passed in so a password equal to the account's own email is refused,
// and so the "forgot password" endpoint can reuse the same rule.
func ValidatePassword(password, email string) error {
	if len(password) < MinPasswordBytes {
		return fmt.Errorf("%w: at least %d characters are required", ErrWeakPassword, MinPasswordBytes)
	}
	if len(password) > MaxPasswordBytes {
		return fmt.Errorf("%w: at most %d bytes are allowed, because bcrypt ignores the rest", ErrWeakPassword, MaxPasswordBytes)
	}
	if !utf8.ValidString(password) {
		return fmt.Errorf("%w: password must be valid UTF-8", ErrWeakPassword)
	}
	if _, weak := commonPasswords[strings.ToLower(password)]; weak {
		return fmt.Errorf("%w: that password is too common", ErrWeakPassword)
	}
	if email != "" && strings.EqualFold(strings.TrimSpace(password), strings.TrimSpace(email)) {
		return fmt.Errorf("%w: password must not equal the email", ErrWeakPassword)
	}
	return nil
}

// HashPassword applies the policy and returns the bcrypt hash to store.
func HashPassword(password, email string) (string, error) {
	if err := ValidatePassword(password, email); err != nil {
		return "", err
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(password), BcryptCost)
	if err != nil {
		return "", fmt.Errorf("auth: hash password: %w", err)
	}
	return string(hash), nil
}

// VerifyPassword compares a plaintext password against a stored hash.
//
// Call it even when the account does not exist, passing dummyHash, so that the
// two failure modes take the same time:
//
//	hash, err := repo.UserForLogin(ctx, email)
//	if err != nil {
//	    auth.VerifyPassword(auth.DummyHash(), password) // burn the same work
//	    return ErrInvalidCredentials
//	}
//	if err := auth.VerifyPassword(hash, password); err != nil {
//	    return ErrInvalidCredentials
//	}
func VerifyPassword(hash, password string) error {
	if strings.TrimSpace(hash) == "" {
		// Still burn a comparable amount of work before failing.
		_ = bcrypt.CompareHashAndPassword([]byte(dummyHash), []byte(password))
		return ErrInvalidPassword
	}
	if err := bcrypt.CompareHashAndPassword([]byte(hash), []byte(password)); err != nil {
		return ErrInvalidPassword
	}
	return nil
}

// DummyHash exposes the timing-equaliser hash for the not-found login path.
func DummyHash() string { return dummyHash }

// HashCost reports the cost factor encoded in a hash, so a test can prove the
// stored hashes really are cost 12 rather than trusting the constant.
func HashCost(hash string) (int, error) {
	cost, err := bcrypt.Cost([]byte(hash))
	if err != nil {
		return 0, fmt.Errorf("auth: read hash cost: %w", err)
	}
	return cost, nil
}
