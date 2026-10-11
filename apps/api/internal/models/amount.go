package models

import (
	"database/sql/driver"
	"fmt"
	"math"
	"strconv"
	"strings"
)

// Amount is a money value held in paise (1 rupee = 100 paise).
//
// MySQL DECIMAL(8,2) columns arrive at the driver as []byte and would arrive at
// float64 under some drivers; converting them once, here, keeps money out of
// float arithmetic for the whole service. Every price that crosses the API is an
// Amount, never a float64, so "0.1 + 0.2" can never decide what a customer
// pays.
type Amount int64

// Paise returns the raw integer paise value.
func (a Amount) Paise() int64 { return int64(a) }

// String renders the amount with exactly two decimal places, which is the
// format MySQL's DECIMAL(8,2) expects.
func (a Amount) String() string {
	paise := int64(a)
	sign := ""
	if paise < 0 {
		sign = "-"
		paise = -paise
	}
	return fmt.Sprintf("%s%d.%02d", sign, paise/100, paise%100)
}

// Add returns a + b.
func (a Amount) Add(b Amount) Amount { return a + b }

// Negate returns -a.
func (a Amount) Negate() Amount { return -a }

// IsZero reports whether the amount is exactly zero.
func (a Amount) IsZero() bool { return a == 0 }

// ParseAmount converts a decimal string such as "840.00" or "840" into an
// Amount. More than two fractional digits is an error rather than a silent
// truncation: silently rounding money is how a booking total goes wrong.
func ParseAmount(s string) (Amount, error) {
	s = strings.TrimSpace(s)
	if s == "" {
		// An empty string is not zero money, it is missing data. Returning 0 would
		// let a NULL price column become a free seat.
		return 0, fmt.Errorf("models: %q is not a decimal amount", s)
	}

	negative := false
	switch {
	case strings.HasPrefix(s, "-"):
		negative = true
		s = s[1:]
	case strings.HasPrefix(s, "+"):
		s = s[1:]
	}

	parts := strings.Split(s, ".")
	if len(parts) > 2 {
		return 0, fmt.Errorf("models: %q has more than one decimal point", s)
	}

	whole := int64(0)
	if parts[0] != "" {
		n, err := strconv.ParseInt(parts[0], 10, 64)
		if err != nil {
			return 0, fmt.Errorf("models: %q is not a decimal amount: %w", s, err)
		}
		// whole*100 must not wrap. The bound is (MaxInt64-99)/100 because paise
		// adds at most 99 to whole*100.
		if n < -(math.MaxInt64-99)/100 || n > (math.MaxInt64-99)/100 {
			return 0, fmt.Errorf("models: %q overflows the amount range", s)
		}
		whole = n
	}

	fraction := ""
	if len(parts) == 2 {
		fraction = parts[1]
	}
	switch {
	case len(fraction) > 2:
		return 0, fmt.Errorf("models: %q has sub-paise precision", s)
	case fraction == "":
		fraction = "00"
	default:
		for len(fraction) < 2 {
			fraction += "0"
		}
	}

	f, err := strconv.ParseInt(fraction, 10, 64)
	if err != nil {
		return 0, fmt.Errorf("models: %q is not a decimal amount: %w", s, err)
	}

	paise := whole*100 + f
	if negative {
		paise = -paise
	}
	return Amount(paise), nil
}

// FromMajorUnits converts rupee input (349.7, -5, 0) into paise. Fractions are
// rounded half away from zero at the store's scale, which is "half-up" for every
// positive amount the pricing config uses. It exists for the few places money
// arrives as a number (pricing configuration); DECIMAL strings never need it
// because they already live at the store's scale and ParseAmount rejects
// sub-paise input by design.
func FromMajorUnits(rupees float64) (Amount, error) {
	if math.IsNaN(rupees) || math.IsInf(rupees, 0) {
		return 0, fmt.Errorf("models: %v is not a finite amount", rupees)
	}
	paise := math.Round(rupees * 100)
	if paise < math.MinInt64 || paise > math.MaxInt64 {
		return 0, fmt.Errorf("models: %v overflows the amount range", rupees)
	}
	return Amount(int64(paise)), nil
}

// MustParseAmount is ParseAmount for values that are known-good literals, such
// as tests and configuration defaults.
func MustParseAmount(s string) Amount {
	a, err := ParseAmount(s)
	if err != nil {
		panic(err)
	}
	return a
}

// Scan implements sql.Scanner so DECIMAL columns decode straight into an Amount.
func (a *Amount) Scan(src any) error {
	switch v := src.(type) {
	case nil:
		*a = 0
		return nil
	case int64:
		// Some driver paths already scale DECIMAL to an integer; MySQL returns
		// 1234 for DECIMAL(8,2) meaning 1234.00, so treat it as rupees.
		*a = Amount(v * 100)
		return nil
	case float64:
		return a.scanString(strconv.FormatFloat(v, 'f', 2, 64))
	case []byte:
		return a.scanString(string(v))
	case string:
		return a.scanString(v)
	default:
		return fmt.Errorf("models: cannot scan %T into Amount", src)
	}
}

func (a *Amount) scanString(s string) error {
	parsed, err := ParseAmount(s)
	if err != nil {
		return err
	}
	*a = parsed
	return nil
}

// Value implements driver.Valuer. The amount is sent as a decimal string rather
// than an integer so that MySQL reads paise as rupees: passing 84000 for a
// DECIMAL(8,2) column would silently mean Rs. 84,000.00.
func (a Amount) Value() (driver.Value, error) { return a.String(), nil }

// MarshalJSON emits the decimal string, keeping the JSON payload exact.
func (a Amount) MarshalJSON() ([]byte, error) {
	return []byte(`"` + a.String() + `"`), nil
}

// UnmarshalJSON accepts the decimal string the API emits.
//
// A JSON number is rejected rather than converted: 349.70 is a float once it is
// parsed, and a float is exactly what Amount exists to avoid.
func (a *Amount) UnmarshalJSON(data []byte) error {
	raw := strings.TrimSpace(string(data))
	if raw == "null" {
		*a = 0
		return nil
	}
	if len(raw) < 2 || raw[0] != '"' || raw[len(raw)-1] != '"' {
		return fmt.Errorf("models: amount must be a JSON string of paise, got %s", raw)
	}
	parsed, err := ParseAmount(strings.Trim(raw, `"`))
	if err != nil {
		return err
	}
	*a = parsed
	return nil
}
