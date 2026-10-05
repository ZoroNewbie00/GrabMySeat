package database

import (
	"context"
	"database/sql"
	"errors"
	"testing"
	"time"

	"github.com/jmoiron/sqlx"

	"github.com/grabmyseat/backend/internal/models"
)

// PoolFor is the single role-to-pool mapping in the service, and the whole
// least-privilege story rests on it. It is pure logic over the role claim, so it
// is fully testable here with no MySQL: two distinguishable pool handles stand in
// for the two identities, and the assertion is that the right one comes back and
// that nothing else is ever returned.

func testPools() (*Pools, *sqlx.DB, *sqlx.DB) {
	customer := sqlx.NewDb(nil, "customer-identity")
	admin := sqlx.NewDb(nil, "admin-identity")
	return &Pools{customer: customer, admin: admin}, customer, admin
}

func TestPoolForRoleReturnsTheMatchingPool(t *testing.T) {
	pools, customer, admin := testPools()

	got, err := pools.poolForRole(models.RoleCustomer)
	if err != nil {
		t.Fatalf("poolForRole(CUSTOMER): %v", err)
	}
	if got != customer {
		t.Error("CUSTOMER did not get the customer pool")
	}
	if pools.IsAdminPool(got) {
		t.Error("CUSTOMER was handed the admin pool")
	}

	got, err = pools.poolForRole(models.RoleAdmin)
	if err != nil {
		t.Fatalf("poolForRole(ADMIN): %v", err)
	}
	if got != admin {
		t.Error("ADMIN did not get the admin pool")
	}
	if !pools.IsAdminPool(got) {
		t.Error("the admin pool is not reported as the admin pool")
	}
}

func TestPoolForRefusesEveryRoleThatIsNotInTheClosedSet(t *testing.T) {
	pools, _, _ := testPools()

	// The default branch is what stops a forged or future role claim from being
	// coerced into something. Every one of these must be an error, never the admin
	// pool and never a silent fallback.
	// models.RoleAdmin is the string "ADMIN", so the case-sensitivity cases below
	// deliberately do not include it.
	for _, role := range []models.Role{
		"",
		"customer",   // lower case
		"Customer",   // mixed case
		"admin",      // lower case
		"SUPERUSER",  // not in the schema
		"STAFF",      // not in the schema
		"root",       // not in the schema
		"ADMIN ",     // trailing space
		" CUSTOMER",  // leading space
		"ADMIN;DROP", // anything SQL-shaped
		"ADMIN\n",    // anything newline-shaped
	} {
		got, err := pools.poolForRole(role)
		if err == nil {
			t.Errorf("role %q was accepted and got a pool", role)
		}
		if got != nil {
			t.Errorf("role %q returned a pool alongside its error", role)
		}
		if !errors.Is(err, ErrUnknownRole) {
			t.Errorf("role %q: error = %v, want ErrUnknownRole", role, err)
		}
	}
}

func TestPoolForRoleIsCaseSensitive(t *testing.T) {
	// MySQL's own ENUM and the JWT claim both store 'CUSTOMER' in upper case. If
	// this ever became case-insensitive it would accept a claim the database would
	// later disagree with.
	pools, _, _ := testPools()
	if _, err := pools.poolForRole("customer"); err == nil {
		t.Fatal("a lower-case role was accepted")
	}
	if _, err := pools.poolForRole("Customer"); err == nil {
		t.Fatal("a mixed-case role was accepted")
	}
}

func TestPoolForRefusesAContextWithNoPrincipal(t *testing.T) {
	pools, _, _ := testPools()

	// This is the shape of a wiring bug: an authenticated route that never passed
	// through auth.RequireAuth. It must fail rather than reach a pool.
	for name, ctx := range map[string]context.Context{
		"background context": context.Background(),
		"todo context":       context.TODO(),
		"cancelled context":  func() context.Context { c, cancel := context.WithCancel(context.Background()); cancel(); return c }(),
	} {
		got, err := pools.PoolFor(ctx)
		if !errors.Is(err, ErrNoPrincipal) {
			t.Errorf("%s: error = %v, want ErrNoPrincipal", name, err)
		}
		if got != nil {
			t.Errorf("%s: a pool was returned", name)
		}
	}
}

func TestPoolForReadsTheVerifiedPrincipal(t *testing.T) {
	pools, customer, admin := testPools()

	customerCtx := models.WithPrincipal(context.Background(), models.Principal{
		UserID: 7, Role: models.RoleCustomer, Email: "a@example.com",
	})
	got, err := pools.PoolFor(customerCtx)
	if err != nil {
		t.Fatalf("PoolFor: %v", err)
	}
	if got != customer {
		t.Error("a verified CUSTOMER principal did not get the customer pool")
	}

	adminCtx := models.WithPrincipal(context.Background(), models.Principal{
		UserID: 1, Role: models.RoleAdmin,
	})
	got, err = pools.PoolFor(adminCtx)
	if err != nil {
		t.Fatalf("PoolFor: %v", err)
	}
	if got != admin {
		t.Error("a verified ADMIN principal did not get the admin pool")
	}
}

func TestPoolForRejectsAPrincipalWithAnUnknownRole(t *testing.T) {
	// RequireAuth verifies the signature, and Verify checks the role against the
	// same closed set. This is the second, independent gate: even a token that
	// somehow arrived with a strange role cannot reach a pool.
	pools, _, _ := testPools()

	ctx := models.WithPrincipal(context.Background(), models.Principal{
		UserID: 7, Role: "SUPERUSER",
	})
	if _, err := pools.PoolFor(ctx); !errors.Is(err, ErrUnknownRole) {
		t.Fatalf("error = %v, want ErrUnknownRole", err)
	}
}

func TestRoleForReportsTheVerifiedRole(t *testing.T) {
	pools, _, _ := testPools()

	ctx := models.WithPrincipal(context.Background(), models.Principal{
		UserID: 7, Role: models.RoleCustomer,
	})
	role, err := pools.RoleFor(ctx)
	if err != nil {
		t.Fatalf("RoleFor: %v", err)
	}
	if role != models.RoleCustomer {
		t.Errorf("RoleFor = %q", role)
	}

	if _, err := pools.RoleFor(context.Background()); !errors.Is(err, ErrNoPrincipal) {
		t.Errorf("RoleFor with no principal: %v", err)
	}

	bad := models.WithPrincipal(context.Background(), models.Principal{Role: "STAFF"})
	if _, err := pools.RoleFor(bad); !errors.Is(err, ErrUnknownRole) {
		t.Errorf("RoleFor with an unknown role: %v", err)
	}
}

func TestRoleValidityMatchesThePoolSwitch(t *testing.T) {
	// models.Role.Valid and poolForRole are two closed sets that must agree. If
	// Valid gained a member that poolForRole does not know, Verify would accept a
	// token that PoolFor then refuses, which reads as a random 500 to a user.
	pools, _, _ := testPools()
	for _, role := range []models.Role{
		models.RoleCustomer, models.RoleAdmin, "", "STAFF", "customer", "SUPERUSER",
	} {
		if _, err := pools.poolForRole(role); err != nil {
			if role.Valid() {
				t.Errorf("role %q is valid to models but not to the pool switch", role)
			}
			continue
		}
		if !role.Valid() {
			t.Errorf("role %q was given a pool but is not valid to models", role)
		}
	}
}

func TestDirectPoolAccessorsExistForTheDocumentedCases(t *testing.T) {
	// CustomerPool is how login reaches the database without a role, and AdminPool
	// is start-up wiring only. Both are reachable, so both must be distinguishable
	// from each other by the test helper the repositories use.
	pools, customer, admin := testPools()

	if pools.CustomerPool() != customer {
		t.Error("CustomerPool did not return the customer pool")
	}
	if pools.AdminPool() != admin {
		t.Error("AdminPool did not return the admin pool")
	}
	if pools.IsAdminPool(pools.CustomerPool()) {
		t.Error("IsAdminPool reported the customer pool as the admin pool")
	}
	if !pools.IsAdminPool(pools.AdminPool()) {
		t.Error("IsAdminPool did not recognise the admin pool")
	}
	// An unrelated handle is neither pool, and must not be mistaken for the admin one.
	if pools.IsAdminPool(sqlx.NewDb(nil, "somewhere-else")) {
		t.Error("an unrelated handle was reported as the admin pool")
	}
}

func TestPoolStatsShape(t *testing.T) {
	// The readiness payload is what an operator reads when a request is slow, so the
	// fields have to be present even at zero -- an absent key reads as "not
	// measured" rather than "measured as zero".
	stats := poolStats(sql.DBStats{
		OpenConnections: 3,
		InUse:           2,
		Idle:            1,
		WaitCount:       7,
		WaitDuration:    1500 * time.Millisecond,
	})

	want := map[string]int64{
		"open_connections": 3,
		"in_use":           2,
		"idle":             1,
		"wait_count":       7,
		"wait_duration_ms": 1500,
	}
	for field, expected := range want {
		if got, present := stats[field]; !present || got != expected {
			t.Errorf("%s = %d (present %v), want %d", field, got, present, expected)
		}
	}
	if len(stats) != len(want) {
		t.Errorf("poolStats has %d fields, want %d: %v", len(stats), len(want), stats)
	}
}

func TestPoolStatsOfAnIdlePoolIsAllZeroes(t *testing.T) {
	stats := poolStats(sql.DBStats{})
	for field, value := range stats {
		if value != 0 {
			t.Errorf("%s = %d on an idle pool", field, value)
		}
	}
	if len(stats) == 0 {
		t.Error("an idle pool reported no fields at all")
	}
}

func TestHasStrictMode(t *testing.T) {
	// Relaxing strict mode is how an out-of-range amount becomes a silently
	// truncated one, so the check has to accept only real strict settings.
	for _, mode := range []string{
		"STRICT_TRANS_TABLES,NO_ENGINE_SUBSTITUTION",
		"ONLY_FULL_GROUP_BY,STRICT_TRANS_TABLES,NO_ZERO_IN_DATE,NO_ZERO_DATE",
		"STRICT_ALL_TABLES",
	} {
		if !hasStrictMode(mode) {
			t.Errorf("hasStrictMode(%q) = false", mode)
		}
	}
	for _, mode := range []string{
		"",
		"NO_ENGINE_SUBSTITUTION",
		"ONLY_FULL_GROUP_BY,NO_ZERO_IN_DATE,NO_ZERO_DATE,NO_ENGINE_SUBSTITUTION",
	} {
		if hasStrictMode(mode) {
			t.Errorf("hasStrictMode(%q) = true", mode)
		}
	}
}
