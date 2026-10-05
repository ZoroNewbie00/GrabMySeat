package models

import (
	"context"
	"errors"
	"time"
)

// Role is the authorisation role carried by a verified JWT. It is a closed set:
// an unknown role is never coerced into a default, because the value selects a
// MySQL connection identity.
type Role string

// The only two roles the system has.
const (
	RoleAdmin    Role = "ADMIN"
	RoleCustomer Role = "CUSTOMER"
)

// ErrUnknownRole is returned when a role claim is absent or not a member of the
// closed set. Callers must treat it as a hard failure, never as "customer".
var ErrUnknownRole = errors.New("models: unknown role")

// Valid reports whether the role is one of the two known roles.
func (r Role) Valid() bool { return r == RoleAdmin || r == RoleCustomer }

// IsAdmin reports whether the role is ADMIN.
func (r Role) IsAdmin() bool { return r == RoleAdmin }

// ParseRole validates a raw claim value.
func ParseRole(raw string) (Role, error) {
	r := Role(raw)
	if !r.Valid() {
		return "", ErrUnknownRole
	}
	return r, nil
}

// Principal is the authenticated caller, derived exclusively from a verified
// token. Every field here came from a signature the server produced; nothing in
// this struct is ever populated from a request body, query string or URL path.
type Principal struct {
	UserID    int64
	Role      Role
	Name      string
	Email     string
	TokenID   string
	IssuedAt  time.Time
	ExpiresAt time.Time
}

type principalCtxKey struct{}

// WithPrincipal returns a context carrying p. Handlers use it so that lower
// layers can resolve the caller without importing the HTTP framework.
func WithPrincipal(ctx context.Context, p Principal) context.Context {
	return context.WithValue(ctx, principalCtxKey{}, p)
}

// PrincipalFrom extracts the principal placed by WithPrincipal.
func PrincipalFrom(ctx context.Context) (Principal, bool) {
	if ctx == nil {
		return Principal{}, false
	}
	p, ok := ctx.Value(principalCtxKey{}).(Principal)
	return p, ok
}
