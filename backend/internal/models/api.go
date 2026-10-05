package models

import "time"

// Seat statuses as reported to the browser. These are the values produced by
// v_seat_status.effective_status, which already folds expired locks into
// AVAILABLE so the read path never shows a ghost lock.
const (
	SeatStatusAvailable = "AVAILABLE"
	SeatStatusLocked    = "LOCKED"
	SeatStatusBooked    = "BOOKED"
	SeatStatusBlocked   = "BLOCKED"
)

// LockResponse is the body of a successful seat lock.
//
// TotalAmount is the value the DATABASE wrote to bookings.total_amount. It is
// derived from show_seats.price, which was frozen from the seat tier when the
// show's seats were generated. No field on this struct originates from the
// request body.
type LockResponse struct {
	BookingID    int64        `json:"booking_id"`
	ShowID       int64        `json:"show_id"`
	SeatIDs      []int64      `json:"seat_ids"`
	SeatCount    int          `json:"seat_count"`
	Tiers        []string     `json:"tiers"`
	TotalAmount  Amount       `json:"total_amount"`
	LockedUntil  time.Time    `json:"locked_until"`
	LockMinutes  int          `json:"lock_minutes"`
	SeatStatuses []string     `json:"seat_statuses"`
	Changes      []SeatChange `json:"changes"`
}

// ShowListItem is one row of the show list.
type ShowListItem struct {
	ShowID      int64     `json:"show_id"`
	MovieID     int64     `json:"movie_id"`
	MovieName   string    `json:"movie_name"`
	TheatreName string    `json:"theatre_name"`
	CityName    string    `json:"city_name"`
	ScreenName  string    `json:"screen_name"`
	StartsAt    time.Time `json:"starts_at"`
	TotalSeats  int       `json:"total_seats"`
	Available   int       `json:"available"`
	Locked      int       `json:"locked"`
	Booked      int       `json:"booked"`
}

// Seat is one cell of the seat map.
//
// There is deliberately no LockedBy field. v_seat_status exposes locked_by for
// internal use, but the repository converts it into the Mine boolean while the
// value is still inside the package, so another user's user id cannot reach the
// browser even by accident.
type Seat struct {
	ShowSeatID int64  `json:"show_seat_id"`
	SeatID     int64  `json:"seat_id"`
	RowLabel   string `json:"row_label"`
	SeatNumber int    `json:"seat_number"`
	TierName   string `json:"tier_name"`
	Price      Amount `json:"price"`
	Status     string `json:"status"`
	Mine       bool   `json:"mine"`
}

// SeatMapResponse is the body of GET /api/shows/:id/seats.
type SeatMapResponse struct {
	ShowID      int64          `json:"show_id"`
	MovieID     int64          `json:"movie_id"`
	MovieName   string         `json:"movie_name"`
	ScreenID    int64          `json:"screen_id"`
	ScreenName  string         `json:"screen_name"`
	TheatreID   int64          `json:"theatre_id"`
	TheatreName string         `json:"theatre_name"`
	StartsAt    time.Time      `json:"starts_at"`
	Seats       []Seat         `json:"seats"`
	Counts      map[string]int `json:"counts"`
}

// ShowHeader is the summary shown above the seat map.
type ShowHeader struct {
	ShowID      int64          `json:"show_id"`
	MovieID     int64          `json:"movie_id"`
	MovieName   string         `json:"movie_name"`
	Certificate string         `json:"certificate"`
	RuntimeMin  int            `json:"runtime_min"`
	TheatreID   int64          `json:"theatre_id"`
	TheatreName string         `json:"theatre_name"`
	CityName    string         `json:"city_name"`
	ScreenID    int64          `json:"screen_id"`
	ScreenName  string         `json:"screen_name"`
	StartsAt    time.Time      `json:"starts_at"`
	EndsAt      time.Time      `json:"ends_at"`
	BasePrice   Amount         `json:"base_price"`
	Counts      map[string]int `json:"counts"`
}

// SeatChange is one seat's new state, used by the SSE stream. It carries the
// status only: no user id, no price, no lock owner.
type SeatChange struct {
	ShowSeatID int64  `json:"show_seat_id"`
	SeatID     int64  `json:"seat_id"`
	Status     string `json:"status"`
}

// SeatUpdateEvent is the payload of an SSE "seat_update" message.
type SeatUpdateEvent struct {
	ShowID     int64        `json:"show_id"`
	Changes    []SeatChange `json:"changes"`
	Reason     string       `json:"reason"`
	ServerTime time.Time    `json:"server_time"`
}

// BookingSummary is one row of GET /api/bookings or the pending-booking lookup.
type BookingSummary struct {
	BookingID   int64      `json:"booking_id"`
	ShowID      int64      `json:"show_id"`
	MovieName   string     `json:"movie_name"`
	TheatreName string     `json:"theatre_name"`
	StartsAt    time.Time  `json:"starts_at"`
	Status      string     `json:"status"`
	TotalAmount Amount     `json:"total_amount"`
	SeatCount   int        `json:"seat_count"`
	LockedUntil *time.Time `json:"locked_until,omitempty"`
}

// BookingSeatLine is one seat on a ticket.
type BookingSeatLine struct {
	RowLabel   string `json:"row_label"`
	SeatNumber int    `json:"seat_number"`
	TierName   string `json:"tier_name"`
	PricePaid  Amount `json:"price_paid"`
}

// BookingDetail is GET /api/bookings/:id, including the e-ticket fields.
type BookingDetail struct {
	BookingID   int64             `json:"booking_id"`
	ShowID      int64             `json:"show_id"`
	Status      string            `json:"status"`
	MovieName   string            `json:"movie_name"`
	Certificate string            `json:"certificate"`
	TheatreName string            `json:"theatre_name"`
	ScreenName  string            `json:"screen_name"`
	StartsAt    time.Time         `json:"starts_at"`
	TotalAmount Amount            `json:"total_amount"`
	TicketCode  string            `json:"ticket_code,omitempty"`
	CheckedIn   bool              `json:"checked_in"`
	Seats       []BookingSeatLine `json:"seats"`
	LockedUntil *time.Time        `json:"locked_until,omitempty"`
}

// ConfirmRequest is the body of POST /api/bookings/:id/confirm.
//
// Only these two fields are accepted. Coupon code is looked up server-side and
// the discount is computed by sp_confirm_booking; a "total" or "amount" field
// in the request body is rejected by strict binding rather than ignored.
type ConfirmRequest struct {
	CouponCode string `json:"coupon_code" binding:"omitempty,max=20,alphanum"`
	Method     string `json:"method" binding:"required,oneof=MOCK_UPI MOCK_CARD MOCK_WALLET"`
}

// ConfirmResponse is returned by the mock-payment checkout.
type ConfirmResponse struct {
	BookingID   int64  `json:"booking_id"`
	Status      string `json:"status"`
	TicketCode  string `json:"ticket_code,omitempty"`
	TotalPaid   Amount `json:"total_paid"`
	Discount    Amount `json:"discount"`
	CouponError string `json:"coupon_error,omitempty"`
	SeatsHeld   bool   `json:"seats_still_held"`
}

// CancelResult is the outcome of a cancellation, returned by sp_cancel_booking.
//
// The refund band is decided by fn_refund_amount inside the procedure, so the
// client is told what the database decided rather than what it hoped for.
type CancelResult struct {
	BookingID     int64  `json:"booking_id"`
	Status        string `json:"status"`
	RefundAmount  Amount `json:"refund_amount"`
	RefundPercent int    `json:"refund_percent"`
}

// FoodItem is one row of GET /api/food.
type FoodItem struct {
	ItemID   int64  `json:"item_id"`
	Name     string `json:"name"`
	Category string `json:"category"`
	Price    Amount `json:"price"`
	Veg      bool   `json:"veg"`
}

// AuditRow is one append-only audit_log entry, visible to admins only.
type AuditRow struct {
	LogID     int64     `json:"log_id"`
	Entity    string    `json:"entity"`
	EntityID  int64     `json:"entity_id"`
	OldStatus string    `json:"old_status"`
	NewStatus string    `json:"new_status"`
	ChangedBy int64     `json:"changed_by"`
	ChangedAt time.Time `json:"changed_at"`
}

// RevenueRow is one row of the revenue report.
type RevenueRow struct {
	Date    string `json:"date"`
	Theatre string `json:"theatre"`
	Revenue Amount `json:"revenue"`
	Tickets int    `json:"tickets"`
}

// IntegrityViolation is one row returned by sp_check_integrity. A healthy
// database returns zero rows.
type IntegrityViolation struct {
	SubjectID int64  `json:"subject_id"`
	Problem   string `json:"problem"`
}

// APIError is the single error shape used by every endpoint.
//
// Code is a stable machine-readable token the frontend switches on; Error is a
// human message safe to display. Neither ever carries MySQL text, SQL, or a
// stack trace.
type APIError struct {
	Error     string         `json:"error"`
	Code      string         `json:"code"`
	Details   map[string]any `json:"details,omitempty"`
	RequestID string         `json:"request_id,omitempty"`
}
