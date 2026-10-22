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
	ShowID      int64     `db:"ShowID" json:"show_id"`
	MovieID     int64     `db:"MovieID" json:"movie_id"`
	MovieName   string    `db:"MovieName" json:"movie_name"`
	TheatreName string    `db:"TheatreName" json:"theatre_name"`
	CityName    string    `db:"CityName" json:"city_name"`
	ScreenName  string    `db:"ScreenName" json:"screen_name"`
	StartsAt    time.Time `db:"StartsAt" json:"starts_at"`
	TotalSeats  int       `db:"TotalSeats" json:"total_seats"`
	Available   int       `db:"Available" json:"available"`
	Locked      int       `db:"Locked" json:"locked"`
	Booked      int       `db:"Booked" json:"booked"`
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
	ShowID          int64          `json:"show_id"`
	MovieID         int64          `json:"movie_id"`
	MovieName       string         `json:"movie_name"`
	ScreenID        int64          `json:"screen_id"`
	ScreenName      string         `json:"screen_name"`
	TheatreID       int64          `json:"theatre_id"`
	TheatreName     string         `json:"theatre_name"`
	StartsAt        time.Time      `json:"starts_at"`
	Seats           []Seat         `json:"seats"`
	Counts          map[string]int `json:"counts"`
	SurgeApplied    bool           `json:"surge_applied,omitempty"`
	SurgeMultiplier float64        `json:"surge_multiplier,omitempty"`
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
	RowLabel   string `db:"RowLabel" json:"row_label"`
	SeatNumber int    `db:"SeatNumber" json:"seat_number"`
	TierName   string `db:"TierName" json:"tier_name"`
	PricePaid  Amount `db:"PricePaid" json:"price_paid"`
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
	ItemID   int64  `db:"ItemID" json:"item_id"`
	Name     string `db:"Name" json:"name"`
	Category string `db:"Category" json:"category"`
	Price    Amount `db:"Price" json:"price"`
	Veg      bool   `db:"Veg" json:"veg"`
}

// Movie is one row of the movies list.
type Movie struct {
	MovieID      int64    `db:"MovieID" json:"movie_id"`
	TMDBID       *int64   `db:"TMDBID" json:"tmdb_id,omitempty"`
	Title        string   `db:"Title" json:"title"`
	Overview     *string  `db:"Overview" json:"overview,omitempty"`
	Runtime      int      `db:"Runtime" json:"runtime"`
	ReleaseDate  *string  `db:"ReleaseDate" json:"release_date,omitempty"`
	Rating       *float64 `db:"Rating" json:"rating,omitempty"`
	PosterPath   *string  `db:"PosterPath" json:"poster_path,omitempty"`
	BackdropPath *string  `db:"BackdropPath" json:"backdrop_path,omitempty"`
	Certificate  *string  `db:"Certificate" json:"certificate,omitempty"`
	Genres       *string  `db:"Genres" json:"genres,omitempty"`
	Languages    *string  `db:"Languages" json:"languages,omitempty"`
}

// CastMember is one billing line on a movie.
type CastMember struct {
	Name         string `db:"Name" json:"name"`
	Role         string `db:"Role" json:"role"`
	BillingOrder int    `db:"BillingOrder" json:"billing_order"`
}

// MovieRating is the audience average for a movie. AvgRating is nil when no
// one has reviewed it yet: v_movie_ratings LEFT JOINs, so AVG() is NULL and
// a NULL decimal cannot be scanned into a plain float64.
type MovieRating struct {
	AvgRating   *float64 `json:"avg_rating,omitempty"`
	ReviewCount int      `json:"review_count"`
}

// MovieDetailResponse is the movie detail payload: the title itself plus the
// cast and the audience average the plan asks to show beside it.
type MovieDetailResponse struct {
	Movie
	Cast        []CastMember `json:"cast"`
	AvgRating   *float64     `json:"avg_rating,omitempty"`
	ReviewCount int          `json:"review_count"`
}

// Review is a public movie review.
type Review struct {
	ReviewID  int64     `db:"ReviewID" json:"review_id"`
	MovieID   int64     `db:"MovieID" json:"movie_id"`
	Reviewer  string    `db:"Reviewer" json:"reviewer"`
	Rating    int       `db:"Rating" json:"rating"`
	Comment   *string   `db:"Comment" json:"comment,omitempty"`
	CreatedAt time.Time `db:"CreatedAt" json:"created_at"`
}

// AddReviewRequest is the body for posting a review.
// Rating follows ck_review_rating (1..10); comment is optional because
// reviews.comment is nullable.
type AddReviewRequest struct {
	Rating  int    `json:"rating" binding:"required,min=1,max=10"`
	Comment string `json:"comment" binding:"omitempty,max=1000"`
}

// JoinWaitlistRequest is the body for POST /shows/:id/waitlist. No price: a
// waitlist entry holds nothing, it only records what the caller wanted.
type JoinWaitlistRequest struct {
	SeatsWanted int   `json:"seats_wanted" binding:"required,min=1,max=10"`
	TierID      int64 `json:"tier_id" binding:"required,min=1"`
}

// WaitlistEntry is one of the caller's waitlist rows, with the position the
// procedure derived rather than a page of rows the client has to count.
type WaitlistEntry struct {
	WaitlistID      int64  `json:"waitlist_id"`
	ShowID          int64  `json:"show_id"`
	MovieTitle      string `json:"movie_title"`
	SeatsWanted     int    `json:"seats_wanted"`
	Status          string `json:"status"`
	PositionInQueue int    `json:"position_in_queue"`
}

// Notification is one row of the bell. Only the display columns are exposed;
// user_id never leaves the procedure.
type Notification struct {
	NotificationID int64     `json:"notification_id"`
	Type           string    `json:"type"`
	Message        string    `json:"message"`
	IsRead         bool      `json:"is_read"`
	CreatedAt      time.Time `json:"created_at"`
}

// AddFoodRequest is the body for POST /bookings/:id/food. The unit price comes
// from food_items, so there is deliberately no price field to spoof. Quantity 0
// removes the line item.
type AddFoodRequest struct {
	ItemID   int64 `json:"item_id" binding:"required,min=1"`
	Quantity *int  `json:"quantity" binding:"required,min=0,max=10"`
}

// MovieRevenueRow is one line of the top-movies-per-city report (Q11).
type MovieRevenueRow struct {
	CityName   string `db:"CityName" json:"city_name"`
	MovieTitle string `db:"MovieTitle" json:"movie_title"`
	Revenue    Amount `db:"Revenue" json:"revenue"`
	RankInCity int    `db:"RankInCity" json:"rank_in_city"`
}

// OccupancyRow is one show's fill rate (Q13).
type OccupancyRow struct {
	ShowID        int64   `db:"ShowID" json:"show_id"`
	MovieTitle    string  `db:"MovieTitle" json:"movie_title"`
	TheatreName   string  `db:"TheatreName" json:"theatre_name"`
	StartsAt      string  `db:"StartsAt" json:"starts_at"`
	TotalSeats    int     `db:"TotalSeats" json:"total_seats"`
	OccupiedSeats int     `db:"OccupiedSeats" json:"occupied_seats"`
	OccupancyPct  float64 `db:"OccupancyPct" json:"occupancy_pct"`
}

// TheatreOccupancyRow is a theatre whose average fill beats its own city (Q6).
type TheatreOccupancyRow struct {
	TheatreID    int64   `db:"TheatreID" json:"theatre_id"`
	TheatreName  string  `db:"TheatreName" json:"theatre_name"`
	CityName     string  `db:"CityName" json:"city_name"`
	OccupancyPct float64 `db:"OccupancyPct" json:"occupancy_pct"`
}

// CouponUsageRow is the coupon report (Q14). IsActive uses the MySQL 0/1 shape.
type CouponUsageRow struct {
	CouponID      int64  `db:"CouponID" json:"coupon_id"`
	Code          string `db:"Code" json:"code"`
	DiscountType  string `db:"DiscountType" json:"discount_type"`
	DiscountValue Amount `db:"DiscountValue" json:"discount_value"`
	UsedCount     int    `db:"UsedCount" json:"used_count"`
	MaxUses       int    `db:"MaxUses" json:"max_uses"`
	IsActive      bool   `db:"IsActive" json:"is_active"`
	Redemptions   int    `db:"Redemptions" json:"redemptions"`
	DiscountGiven Amount `db:"DiscountGiven" json:"discount_given"`
}

// FoodPopularityRow is the food report (Q19).
type FoodPopularityRow struct {
	ItemID   int64  `db:"ItemID" json:"item_id"`
	Name     string `db:"Name" json:"name"`
	Category string `db:"Category" json:"category"`
	Quantity int    `db:"Quantity" json:"quantity"`
	Orders   int    `db:"Orders" json:"orders"`
	Revenue  Amount `db:"Revenue" json:"revenue"`
}

// RefundSummaryRow is the cancellation report (Q17). RefundRatio is the fraction
// of the pre-cancellation total that was returned.
type RefundSummaryRow struct {
	RevenueMonth      string   `db:"RevenueMonth" json:"revenue_month"`
	CancelledBookings int      `db:"CancelledBookings" json:"cancelled_bookings"`
	RefundAmount      Amount   `db:"RefundAmount" json:"refund_amount"`
	AvgRefundPercent  float64  `db:"AvgRefundPercent" json:"avg_refund_percent"`
	RefundRatio       *float64 `db:"RefundRatio" json:"refund_ratio"`
}

// ActivityRow is one line of the Q18 timeline, either a confirmation or a
// cancellation; which one is the Event column.
type ActivityRow struct {
	BookingID  int64     `db:"BookingID" json:"booking_id"`
	Event      string    `db:"Event" json:"event"`
	MovieTitle string    `db:"MovieTitle" json:"movie_title"`
	Amount     Amount    `db:"Amount" json:"amount"`
	HappenedAt time.Time `db:"HappenedAt" json:"happened_at"`
}

// TitleWithoutShows is one alert row (Q4).
type TitleWithoutShows struct {
	MovieID     int64   `db:"MovieID" json:"movie_id"`
	Title       string  `db:"Title" json:"title"`
	ReleaseDate *string `db:"ReleaseDate" json:"release_date"`
}

// InactiveCustomer is one account that never booked (Q8).
type InactiveCustomer struct {
	UserID    int64  `db:"UserID" json:"user_id"`
	Name      string `db:"Name" json:"name"`
	CreatedAt string `db:"CreatedAt" json:"created_at"`
}

// AuditRow is one append-only audit_log entry, visible to admins only.
type AuditRow struct {
	LogID     int64     `db:"LogID" json:"log_id"`
	Entity    string    `db:"Entity" json:"entity"`
	EntityID  int64     `db:"EntityID" json:"entity_id"`
	OldStatus *string   `db:"OldStatus" json:"old_status"`
	NewStatus string    `db:"NewStatus" json:"new_status"`
	ChangedBy *int64    `db:"ChangedBy" json:"changed_by"`
	ChangedAt time.Time `db:"ChangedAt" json:"changed_at"`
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
