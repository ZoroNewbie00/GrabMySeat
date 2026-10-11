package models

import "context"

// RequestIDKey is the Gin context key holding the per-request correlation id.
//
// The id is generated once in middleware and then travels on both the Gin
// context and the request context, so the SQL Inspector, the access log and the
// error body can all quote the same value. It is placed here rather than in the
// middleware package so that packages as different as auth and handlers can read
// it without importing each other.
const RequestIDKey = "gms_request_id"

// PrincipalKey is the Gin context key holding the verified models.Principal.
//
// It lives next to RequestIDKey so middleware and handlers can read both from
// the same package without importing each other.
const PrincipalKey = "gms_principal"

type requestIDCtxKey struct{}

// WithRequestID returns a context carrying id.
func WithRequestID(ctx context.Context, id string) context.Context {
	return context.WithValue(ctx, requestIDCtxKey{}, id)
}

// RequestIDFrom extracts the correlation id, or "" when none was set.
func RequestIDFrom(ctx context.Context) string {
	if ctx == nil {
		return ""
	}
	id, _ := ctx.Value(requestIDCtxKey{}).(string)
	return id
}
