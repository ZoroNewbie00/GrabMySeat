package dberr

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"testing"

	"github.com/go-sql-driver/mysql"
)

// The contract this package exists to keep: a client never sees MySQL text, SQL or
// a stack trace. Each test below proves one way that could have leaked.

func TestMySQLErrorsMapToUsefulStatuses(t *testing.T) {
	tests := []struct {
		number uint16
		status int
		code   Code
	}{
		{1062, http.StatusConflict, CodeDuplicate},       // duplicate key
		{1213, http.StatusServiceUnavailable, CodeRetry}, // deadlock, after the internal retry
		{1205, http.StatusServiceUnavailable, CodeRetry}, // lock wait timeout
		{1451, http.StatusConflict, CodeInvalidValue},    // still referenced
		{1452, http.StatusConflict, CodeInvalidValue},    // referenced row is gone
		{3819, http.StatusBadRequest, CodeInvalidValue},  // check constraint
		{1142, http.StatusForbidden, CodeForbidden},      // a grant is missing
		{1045, http.StatusForbidden, CodeForbidden},      // identity refused the statement
		// 1644 is not here: a SIGNAL is mapped by its text, so it has its own tests.
	}

	for _, test := range tests {
		err := &mysql.MySQLError{Number: test.number, SQLState: [5]byte{'4', '5', '0', '0', '0'}, Message: "secret internal detail"}
		got := MapDatabaseError(err)
		if got.Status != test.status {
			t.Errorf("MySQL %d: status = %d, want %d", test.number, got.Status, test.status)
		}
		if got.Code != test.code {
			t.Errorf("MySQL %d: code = %s, want %s", test.number, got.Code, test.code)
		}
		if strings.Contains(got.Message, "secret internal detail") {
			t.Errorf("MySQL %d: the driver message leaked to the client: %q", test.number, got.Message)
		}
	}
}

func TestDeadlockAfterRetryIs503Not400(t *testing.T) {
	// The handler already retried once. A second deadlock is contention the caller
	// should back off from, not a malformed request, so it must not be a 4xx.
	got := MapDatabaseError(&mysql.MySQLError{Number: 1213, Message: "Deadlock found when trying to get lock"})
	if got.Status < 500 {
		t.Fatalf("status = %d, want a 5xx so the client backs off", got.Status)
	}
	if got.Code != CodeRetry {
		t.Fatalf("code = %s, want %s", got.Code, CodeRetry)
	}
}

func TestSignalExceptionCarriesTheRuleWithoutTheSQL(t *testing.T) {
	// A SIGNAL raised by a trigger is a business rule written in the database, so
	// its meaning is mapped into a message meant for the user. What must not
	// survive is the statement behind it.
	err := &mysql.MySQLError{
		Number:   1644,
		SQLState: [5]byte{'4', '5', '0', '0', '0'},
		Message:  "SELECT * FROM show_seats FOR UPDATE: Seat F7 is no longer available.",
	}
	mapped := MapDatabaseError(err)
	if mapped.Status != http.StatusConflict || mapped.Code != CodeSeatUnavailable {
		t.Fatalf("a seat-unavailable SIGNAL mapped to %d/%s", mapped.Status, mapped.Code)
	}
	upper := strings.ToUpper(mapped.Message)
	for _, sqlWord := range []string{"SELECT ", "UPDATE ", "FROM SHOW_SEATS", "FOR UPDATE"} {
		if strings.Contains(upper, sqlWord) {
			t.Fatalf("SQL leaked into the message: %q", mapped.Message)
		}
	}
}

func TestSeatIDsAreEchoedBackAsDetails(t *testing.T) {
	// The procedure lists the ids it could not take so the UI can highlight those
	// exact cells instead of saying "try again".
	err := &mysql.MySQLError{
		Number:   1644,
		SQLState: [5]byte{'4', '5', '0', '0', '0'},
		Message:  "Seats not available: 12, 15, 19",
	}
	mapped := MapDatabaseError(err)
	ids, ok := mapped.Details["seat_ids"].([]int64)
	if !ok || len(ids) != 3 {
		t.Fatalf("details.seat_ids = %v, want three ids", mapped.Details["seat_ids"])
	}
	if ids[0] != 12 || ids[2] != 19 {
		t.Fatalf("details.seat_ids = %v", ids)
	}
}

func TestUnrecognisedSignalStaysGeneric(t *testing.T) {
	// A SIGNAL whose text matches no known rule must not be echoed. The text comes
	// from the database, and a new rule should be mapped deliberately, not by
	// accident.
	err := &mysql.MySQLError{
		Number:   1644,
		SQLState: [5]byte{'4', '5', '0', '0', '0'},
		Message:  "internal index corruption in sp_whatever",
	}
	mapped := MapDatabaseError(err)
	if strings.Contains(mapped.Message, "corruption") {
		t.Fatalf("an unmapped SIGNAL message was echoed: %q", mapped.Message)
	}
	if mapped.Status != http.StatusConflict || mapped.Code != CodeConflict {
		t.Fatalf("an unmapped SIGNAL mapped to %d/%s, want a generic 409/%s", mapped.Status, mapped.Code, CodeConflict)
	}
}

func TestNotFoundSignalsAreAPlain404(t *testing.T) {
	// "No such booking" and "not your booking" are the same answer: a 404 that
	// reveals neither whether the row exists nor who owns it.
	for _, text := range []string{"Booking not found", "User not found"} {
		err := &mysql.MySQLError{
			Number:   1644,
			SQLState: [5]byte{'4', '5', '0', '0', '0'},
			Message:  text,
		}
		mapped := MapDatabaseError(err)
		if mapped.Status != http.StatusNotFound || mapped.Code != CodeNotFound {
			t.Fatalf("%q mapped to %d/%s, want 404/%s", text, mapped.Status, mapped.Code, CodeNotFound)
		}
		if mapped.Message != "Not found." {
			t.Fatalf("%q leaked detail: %q", text, mapped.Message)
		}
	}
}

func TestSQLSyntaxErrorIsBlamedOnTheServer(t *testing.T) {
	// 1064 means the statement itself is broken. Reporting 400 would tell a user
	// their request was malformed when the server is at fault.
	err := &mysql.MySQLError{Number: 1064, Message: "You have an error in your SQL syntax"}
	got := MapDatabaseError(err)
	if got.Status != http.StatusInternalServerError || got.Code != CodeInternal {
		t.Fatalf("1064 mapped to %d/%s, want 500/INTERNAL", got.Status, got.Code)
	}
}

func TestErrNoRowsIsAPlainNotFound(t *testing.T) {
	got := MapDatabaseError(sql.ErrNoRows)
	if got.Status != http.StatusNotFound {
		t.Fatalf("status = %d, want 404", got.Status)
	}
	// "exists but is not yours" and "does not exist" must be the same answer.
	if strings.Contains(strings.ToLower(got.Message), "yours") ||
		strings.Contains(strings.ToLower(got.Message), "booking") {
		t.Fatalf("the 404 reveals which case it was: %q", got.Message)
	}
}

func TestContextErrors(t *testing.T) {
	if got := MapDatabaseError(context.Canceled); got.Status != 499 {
		t.Errorf("context.Canceled status = %d, want 499", got.Status)
	}
	if got := MapDatabaseError(context.DeadlineExceeded); got.Code != CodeTimeout {
		t.Errorf("context.DeadlineExceeded code = %s, want %s", got.Code, CodeTimeout)
	}
}

func TestUnknownErrorsCollapseToInternal(t *testing.T) {
	// An error nobody anticipated must not carry its own text to the client.
	got := MapDatabaseError(errors.New("dial tcp 10.0.0.5:3306: connection refused"))
	if got.Status != http.StatusInternalServerError {
		t.Fatalf("status = %d, want 500", got.Status)
	}
	if strings.Contains(got.Message, "10.0.0.5") {
		t.Fatalf("an internal address leaked: %q", got.Message)
	}
}

func TestFromPreservesAnExistingAPIError(t *testing.T) {
	original := Conflict(CodeSeatUnavailable, "Seat F7 was taken a moment ago.").
		WithDetails(map[string]any{"show_seat_ids": []int64{12, 13}})

	mapped := From(original)
	if mapped.Status != http.StatusConflict || mapped.Code != CodeSeatUnavailable {
		t.Fatalf("From changed an API error: %+v", mapped)
	}
	if len(mapped.Details) != 1 {
		t.Fatalf("details were lost: %+v", mapped.Details)
	}
}

func TestJSONShapeIsStable(t *testing.T) {
	// The frontend switches on code and shows error, so both keys must always be
	// present even when there is nothing else to say.
	encoded, err := json.Marshal(NotFound("Not found.").JSON("req-123"))
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	var body map[string]any
	if err := json.Unmarshal(encoded, &body); err != nil {
		t.Fatalf("unmarshal: %v", err)
	}
	if body["error"] != "Not found." {
		t.Errorf("error = %v", body["error"])
	}
	if body["code"] != string(CodeNotFound) {
		t.Errorf("code = %v", body["code"])
	}
	if body["request_id"] != "req-123" {
		t.Errorf("request_id = %v", body["request_id"])
	}
}

func TestInternalKeepsTheCauseOutOfTheBody(t *testing.T) {
	cause := errors.New("duplicate entry 'usersuq_email' for key 'users.uq_email'")
	internal := Internal(fmt.Errorf("register: %w", cause))

	encoded, err := json.Marshal(internal.JSON("req-1"))
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	if strings.Contains(string(encoded), "uq_email") {
		t.Fatalf("the schema leaked to the client: %s", encoded)
	}
	if !errors.Is(internal, cause) {
		t.Fatal("the cause is not reachable through errors.Is, so it cannot be logged")
	}
}

func TestNewAndWithDetailsChain(t *testing.T) {
	apiErr := New(http.StatusBadRequest, CodeInvalidValue, "That is not a valid value.").
		WithDetails(map[string]any{"field": "email"})

	if apiErr.Status != http.StatusBadRequest || apiErr.Code != CodeInvalidValue {
		t.Fatalf("New lost its fields: %+v", apiErr)
	}
	if apiErr.Details["field"] != "email" {
		t.Fatalf("WithDetails lost the detail: %+v", apiErr.Details)
	}
}
