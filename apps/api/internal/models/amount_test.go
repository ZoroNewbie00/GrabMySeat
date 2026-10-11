package models

import (
	"encoding/json"
	"math"
	"testing"
)

// Money crosses the API as a decimal string, never as a float. A float would make
// 349.70 arrive as 349.69999999999995, and a cinema that is off by one paisa on a
// thousand bookings is a cinema that fails an audit.
func TestParseAmount(t *testing.T) {
	tests := []struct {
		in    string
		want  Amount
		valid bool
	}{
		{"0", 0, true},
		{"0.00", 0, true},
		{"1", 100, true},
		{"1.5", 150, true},
		{"349.70", 34970, true},
		{"349.7", 34970, true},
		{"349", 34900, true},
		{"0.01", 1, true},
		{"12345678.99", 1234567899, true},
		{"-5.00", -500, true},
		{"", 0, false},
		{"abc", 0, false},
		{"1.2.3", 0, false},
		{"12,50", 0, false},
		{"1.005", 0, false},                // sub-paise precision is rejected, never silently rounded
		{"92233720368547758.00", 0, false}, // whole*100 would overflow int64
	}

	for _, test := range tests {
		got, err := ParseAmount(test.in)
		if test.valid != (err == nil) {
			t.Fatalf("ParseAmount(%q) error = %v, want valid = %v", test.in, err, test.valid)
		}
		if !test.valid {
			continue
		}
		if got != test.want {
			t.Errorf("ParseAmount(%q) = %d paise, want %d", test.in, got, test.want)
		}
	}
}

func TestFromMajorUnitsRoundsHalfUp(t *testing.T) {
	tests := []struct {
		in    float64
		want  Amount
		valid bool
	}{
		{0, 0, true},
		{349.7, 34970, true},
		{-5, -500, true},
		{0.004, 0, true},   // below half a paisa rounds down
		{0.005, 1, true},   // half a paisa rounds up
		{1.004, 100, true}, // 1.004 (as float, just below) rounds down
	}
	for _, test := range tests {
		got, err := FromMajorUnits(test.in)
		if test.valid != (err == nil) {
			t.Fatalf("FromMajorUnits(%v) error = %v, want valid = %v", test.in, err, test.valid)
		}
		if !test.valid {
			continue
		}
		if got != test.want {
			t.Errorf("FromMajorUnits(%v) = %d paise, want %d", test.in, got, test.want)
		}
	}
}

func TestFromMajorUnitsRejectsNonFiniteAndOverflow(t *testing.T) {
	for _, in := range []float64{math.NaN(), math.Inf(1), math.Inf(-1), 1e18} {
		if _, err := FromMajorUnits(in); err == nil {
			t.Errorf("FromMajorUnits(%v) expected an error", in)
		}
	}
}

func TestAmountJSONIsAString(t *testing.T) {
	encoded, err := json.Marshal(Amount(34970))
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	if string(encoded) != `"349.70"` {
		t.Fatalf("marshal = %s, want \"349.70\"", encoded)
	}

	var back Amount
	if err := json.Unmarshal(encoded, &back); err != nil {
		t.Fatalf("unmarshal: %v", err)
	}
	if back != 34970 {
		t.Fatalf("round trip = %d, want 34970", back)
	}
}

func TestAmountArithmetic(t *testing.T) {
	base := Amount(34970)
	if got := base.Add(Amount(50)); got != 35020 {
		t.Errorf("Add = %d, want 35020", got)
	}
	if got := base.Negate(); got != -34970 {
		t.Errorf("Negate = %d, want -34970", got)
	}
	// Discount is computed as a negation of a positive amount, so the sign must
	// not drift: a discount must never make a total negative by accident.
	discount := Amount(1000)
	if got := base.Add(discount.Negate()); got != 33970 {
		t.Errorf("base - discount = %d, want 33970", got)
	}
}

func TestSeatMapResponseHasNoLockOwner(t *testing.T) {
	// A seat must not be able to carry a holder's user id. This test is the
	// executable form of the blueprint's rule that locked_by stays in the backend.
	encoded, err := json.Marshal(Seat{
		ShowSeatID: 12,
		SeatID:     34,
		RowLabel:   "F",
		SeatNumber: 7,
		TierName:   "PREMIUM",
		Price:      34970,
		Status:     SeatStatusLocked,
		Mine:       true,
	})
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	body := string(encoded)
	for _, forbidden := range []string{"locked_by", "lockedBy", "user_id", "userId"} {
		if contains(body, forbidden) {
			t.Errorf("seat JSON %s exposes %q", body, forbidden)
		}
	}
	if !contains(body, `"mine":true`) {
		t.Errorf("seat JSON %s is missing the mine flag", body)
	}
}

func TestSeatChangeCarriesNoUserID(t *testing.T) {
	encoded, err := json.Marshal(SeatUpdateEvent{
		ShowID:  9,
		Changes: []SeatChange{{ShowSeatID: 12, SeatID: 34, Status: SeatStatusLocked}},
		Reason:  "lock",
	})
	if err != nil {
		t.Fatalf("marshal: %v", err)
	}
	if contains(string(encoded), "user") {
		t.Errorf("SSE payload exposes a user identifier: %s", encoded)
	}
}

func contains(haystack, needle string) bool {
	return len(haystack) >= len(needle) && indexOf(haystack, needle) >= 0
}

func indexOf(haystack, needle string) int {
	for i := 0; i+len(needle) <= len(haystack); i++ {
		if haystack[i:i+len(needle)] == needle {
			return i
		}
	}
	return -1
}
