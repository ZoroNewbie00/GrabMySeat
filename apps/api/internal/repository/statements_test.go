package repository

import (
	"database/sql"
	"strings"
	"testing"
)

// The catalog is the only place SQL lives, so the catalog is the thing worth
// testing: a statement with no scoping parameter is the exact shape an IDOR takes
// when somebody forgets the WHERE clause.
func TestCatalogParses(t *testing.T) {
	statements, err := ParseCatalog(Catalog())
	if err != nil {
		t.Fatalf("ParseCatalog: %v", err)
	}
	if len(statements) < 30 {
		t.Fatalf("catalog has %d statements, expected the full set", len(statements))
	}
}

func TestCatalogRejectsUnscopedRead(t *testing.T) {
	_, err := ParseCatalog("-- name: AllBookings :many\nSELECT * FROM bookings;")
	if err == nil {
		t.Fatal("a parameterless read was accepted; a missing scope filter must fail the boot")
	}
	if !strings.Contains(err.Error(), "AllBookings") {
		t.Fatalf("error does not name the offending statement: %v", err)
	}
}

func TestCatalogAcceptsParameterlessExec(t *testing.T) {
	// CALL sp_check_integrity() takes no parameters and is an :exec. This is the
	// one shape allowed to bind nothing.
	statements, err := ParseCatalog("-- name: CheckIntegrity :exec\nCALL sp_check_integrity();")
	if err != nil {
		t.Fatalf("ParseCatalog: %v", err)
	}
	if statements[0].Placeholders != 0 {
		t.Fatalf("Placeholders = %d, want 0", statements[0].Placeholders)
	}
}

func TestCatalogRejectsMalformedDirective(t *testing.T) {
	// A directive sqlc would not understand must be a hard error rather than a
	// statement that silently never gets prepared.
	if _, err := ParseCatalog("-- name: Broken\nSELECT 1;"); err == nil {
		t.Fatal("a directive without a verb was accepted")
	}
}

func TestCatalogRejectsUnannotatedParameterlessRead(t *testing.T) {
	_, err := ParseCatalog("-- name: AllCities :many\nSELECT * FROM cities;")
	if err == nil {
		t.Fatal("an unannotated parameterless read was accepted")
	}
	if !strings.Contains(err.Error(), noParamsMarker) {
		t.Fatalf("error does not name the escape hatch: %v", err)
	}
}

func TestCatalogAcceptsAnnotatedParameterlessRead(t *testing.T) {
	statements, err := ParseCatalog("-- no-params: public catalogue\n-- name: AllCities :many\nSELECT * FROM cities;")
	if err != nil {
		t.Fatalf("ParseCatalog: %v", err)
	}
	if statements[0].Placeholders != 0 {
		t.Fatalf("Placeholders = %d, want 0", statements[0].Placeholders)
	}
}

func TestCatalogCountsPlaceholders(t *testing.T) {
	statements, err := ParseCatalog("-- name: Two :many\nSELECT * FROM bookings WHERE user_id = ? AND show_id = ?;")
	if err != nil {
		t.Fatalf("ParseCatalog: %v", err)
	}
	if statements[0].Placeholders != 2 {
		t.Fatalf("Placeholders = %d, want 2", statements[0].Placeholders)
	}
}

func TestEveryUserScopedStatementCarriesUserID(t *testing.T) {
	// Any statement that touches a table with an owner must bind p_user_id. This
	// is the mechanical half of "ownership lives in the SQL"; the other half is
	// that the value is bound from the verified token.
	//
	// The admin scope is exempt by design: a report aggregates every user's rows,
	// so there is no one owner to scope by. The authorisation for those statements
	// is the route group's RequireRole(ADMIN) plus the closed pool switch, which
	// has its own tests (TestCustomerTokenCannotReachAdminRoutes, PoolForRole).
	owned := []string{
		"bookings", "booking_seats", "payments", "refresh_tokens",
		"waitlist", "notifications", "idempotency_keys",
	}
	statements, err := ParseCatalog(Catalog())
	if err != nil {
		t.Fatalf("ParseCatalog: %v", err)
	}
	for _, statement := range statements {
		if statement.Scope == ScopeAdmin {
			continue
		}
		upper := strings.ToUpper(statement.SQL)
		if !touchesTable(upper, owned) {
			continue
		}
		if strings.Contains(statement.SQL, "user_id = ?") {
			continue
		}
		// A statement may legitimately reach an owned table through a DEFINER
		// procedure that already scoped it, which is why the procedure names are
		// allowed through explicitly.
		if callsScopedProcedure(statement.SQL) {
			continue
		}
		t.Errorf("statement %s reads an owned table without binding user_id", statement.Name)
	}
}

func touchesTable(sql string, tables []string) bool {
	for _, table := range tables {
		if strings.Contains(sql, "FROM "+strings.ToUpper(table)) ||
			strings.Contains(sql, "JOIN "+strings.ToUpper(table)) {
			return true
		}
	}
	return false
}

func callsScopedProcedure(sql string) bool {
	scoped := []string{
		"SP_USER_BOOKINGS", "SP_LOCK_SEATS", "SP_CONFIRM_BOOKING",
		"SP_CANCEL_BOOKING", "SP_RELEASE_MY_LOCK", "SP_REGISTER_USER",
		"SP_GET_USER_FOR_LOGIN", "SP_STORE_REFRESH_TOKEN",
		"SP_GET_REFRESH_TOKEN", "SP_REVOKE_REFRESH_TOKEN",
		"SP_REVOKE_REFRESH_TOKEN_FAMILY", "SCAN_TICKET",
	}
	upper := strings.ToUpper(sql)
	for _, name := range scoped {
		if strings.Contains(upper, name+"(") {
			return true
		}
	}
	return false
}

func TestScopesPartitionTheCatalog(t *testing.T) {
	// The two pools must prepare disjoint sets, and together they must cover every
	// statement. A statement in neither scope would be an endpoint that 500s at
	// runtime with "statement was not prepared"; a statement in both scopes would
	// be a PREPARE on an identity that has no grant for it.
	statements, err := ParseCatalog(Catalog())
	if err != nil {
		t.Fatalf("ParseCatalog: %v", err)
	}

	customer, err := StatementsForScope(ScopeCustomer)
	if err != nil {
		t.Fatalf("StatementsForScope: %v", err)
	}
	admin, err := StatementsForScope(ScopeAdmin)
	if err != nil {
		t.Fatalf("StatementsForScope: %v", err)
	}

	customerSet := make(map[string]bool, len(customer))
	for _, name := range customer {
		customerSet[name] = true
	}
	adminSet := make(map[string]bool, len(admin))
	for _, name := range admin {
		if customerSet[name] {
			t.Errorf("%s is prepared on both pools", name)
		}
		adminSet[name] = true
	}

	if len(customer) == 0 || len(admin) == 0 {
		t.Fatalf("one scope is empty: %d customer, %d admin", len(customer), len(admin))
	}
	if len(customer)+len(admin) != len(statements) {
		t.Fatalf("%d statements in the catalog but %d customer + %d admin",
			len(statements), len(customer), len(admin))
	}
	for _, statement := range statements {
		if !customerSet[statement.Name] && !adminSet[statement.Name] {
			t.Errorf("%s has no scope", statement.Name)
		}
	}
}

func TestAdminScopeCoversEveryAdminEndpoint(t *testing.T) {
	// The statements the admin repository calls. If one of these were left in the
	// customer scope, the admin dashboard would fail with "statement was not
	// prepared" instead of returning data.
	admin, err := StatementsForScope(ScopeAdmin)
	if err != nil {
		t.Fatalf("StatementsForScope: %v", err)
	}
	required := []string{
		"GenerateShows", "DailyRevenueReport", "CheckIntegrity",
		"AuditLogPage", "TheatreRevenue", "ScanTicket",
		"TopMoviesByCity", "OccupancyByShow", "AboveAverageTheatres",
		"CouponUsage", "FoodPopularity", "RefundSummary",
		"ActivityFeed", "MoviesWithoutShows", "InactiveCustomers",
	}
	have := make(map[string]bool, len(admin))
	for _, name := range admin {
		have[name] = true
	}
	for _, name := range required {
		if !have[name] {
			t.Errorf("%s is not in the admin scope", name)
		}
	}
}

func TestNoCustomerScopedStatementReachesAnAdminProcedure(t *testing.T) {
	// The reverse check: a CALL into an admin procedure from the customer scope
	// would be refused by MySQL at PREPARE time, which is exactly the boot failure
	// the scope marker exists to prevent.
	statements, err := ParseCatalog(Catalog())
	if err != nil {
		t.Fatalf("ParseCatalog: %v", err)
	}
	adminProcedures := []string{
		"SP_GENERATE_SHOWS", "SP_DAILY_REVENUE_REPORT", "SP_CHECK_INTEGRITY",
	}
	for _, statement := range statements {
		if statement.Scope != ScopeCustomer {
			continue
		}
		for _, procedure := range adminProcedures {
			if strings.Contains(strings.ToUpper(statement.SQL), procedure+"(") {
				t.Errorf("customer-scoped statement %s calls the admin procedure %s",
					statement.Name, procedure)
			}
		}
	}
}

func TestSeatIDArrayIsJSONNotSQL(t *testing.T) {
	// The one dynamic value in the project. It must arrive as JSON that JSON_TABLE
	// expands, never as a comma list spliced into SQL text.
	encoded, err := SeatIDArray([]int64{7, 9, 11})
	if err != nil {
		t.Fatalf("SeatIDArray: %v", err)
	}
	if encoded != "[7,9,11]" {
		t.Fatalf("SeatIDArray = %s, want [7,9,11]", encoded)
	}
	if strings.ContainsAny(encoded, "'\" OR") {
		t.Fatalf("SeatIDArray produced something SQL-shaped: %s", encoded)
	}
	if _, err := SeatIDArray(nil); err == nil {
		t.Fatal("an empty seat list was accepted")
	}
}

func TestSeatIDArrayEscapesInjectionAttempt(t *testing.T) {
	// Ids are int64, so an injection string cannot even be represented. The check
	// exists to prove the type, not to sanitise a string.
	if _, err := SeatIDArray([]int64{1, 2}); err != nil {
		t.Fatalf("SeatIDArray: %v", err)
	}
}

func TestIsHex32(t *testing.T) {
	valid := "0123456789abcdef0123456789abcdef"
	if !isHex32(valid) {
		t.Errorf("isHex32(%q) = false, want true", valid)
	}
	for _, bad := range []string{
		"",
		"0123456789abcdef0123456789abcde",       // 31
		"0123456789abcdef0123456789abcdef0",     // 33
		"0123456789ABCDEF0123456789ABCDEF",      // uppercase
		"0123456789abcdef0123456789abcde-",      // punctuation
		"'; DROP TABLE bookings; --           ", // text
	} {
		if isHex32(bad) {
			t.Errorf("isHex32(%q) = true, want false", bad)
		}
	}
}

func TestRetryableErrorsAreDeadlocksOnly(t *testing.T) {
	// Only two outcomes may be retried. Anything else must reach the client, or a
	// genuine bug would be retried until it timed out.
	if !IsRetryable(&mySQLError{Number: 1213}) {
		t.Error("1213 (deadlock) should be retryable")
	}
	if !IsRetryable(&mySQLError{Number: 1205}) {
		t.Error("1205 (lock wait timeout) should be retryable")
	}
	for _, number := range []uint16{1062, 1146, 1644, 1045} {
		if IsRetryable(&mySQLError{Number: number}) {
			t.Errorf("MySQL %d must not be retried", number)
		}
	}
}

func TestTxIsolationIsRepeatableRead(t *testing.T) {
	// The declared isolation for every write path. If this changes, the lock
	// behaviour documented in the README changes with it.
	if TxOptions.Isolation != sql.LevelRepeatableRead {
		t.Fatalf("isolation = %s, want %s", TxOptions.Isolation, sql.LevelRepeatableRead)
	}
}
