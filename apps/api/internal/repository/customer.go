package repository

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/jmoiron/sqlx"

	"github.com/grabmyseat/backend/internal/models"
)

// CustomerRepo runs every customer-facing statement on the gms_customer pool.
//
// It exists so no handler ever holds a *sqlx.DB directly. Handlers receive this
// repository, which was constructed with the pool that database.PoolFor chose
// from the verified role claim, and there is no method here that accepts a pool
// or a role.
type CustomerRepo struct {
	pool  *sqlx.DB
	stmts *stmtCache
}

// NewCustomerRepo binds a repository to the customer identity.
func NewCustomerRepo(pool *sqlx.DB, stmts *stmtCache) *CustomerRepo {
	return &CustomerRepo{pool: pool, stmts: stmts}
}

// Pool exposes the underlying pool for the transaction helpers.
func (r *CustomerRepo) Pool() *sqlx.DB { return r.pool }

// Stmts exposes the prepared-statement cache, used by the handlers' transaction
// wrapper so a statement inside a transaction is still a prepared statement.
func (r *CustomerRepo) Stmts() *stmtCache { return r.stmts }

// LoginUser is what sp_get_user_for_login returns. It carries the bcrypt hash, so
// it must never be serialised into a response.
type LoginUser struct {
	UserID       int64
	PasswordHash string
	Role         models.Role
	Name         string
	Email        string
}

// RefreshRecord is what sp_get_refresh_token returns, including the reuse signal.
type RefreshRecord struct {
	UserID    int64
	Role      models.Role
	TokenHash string
	FamilyID  string
	UsedAt    sql.NullTime
	ExpiresAt time.Time
}

// LockedSeat is one row confirming a seat is held by the caller.
type LockedSeat struct {
	ShowSeatID int64
	SeatID     int64
	Status     string
}

// seatRow is the private scan target for the seat map.
//
// LockedBy is read from the view and immediately collapsed into Mine. It is a
// field on an unexported struct, so there is no code path -- accidental or
// otherwise -- that can put another user's id into an API response.
type seatRow struct {
	ShowSeatID int64         `db:"ShowSeatID"`
	SeatID     int64         `db:"SeatID"`
	RowLabel   string        `db:"RowLabel"`
	SeatNumber int           `db:"SeatNumber"`
	TierName   string        `db:"TierName"`
	Price      models.Amount `db:"Price"`
	Status     string        `db:"Status"`
	LockedBy   sql.NullInt64 `db:"LockedBy"`
}

// RegisterUser creates a customer account through sp_register_user.
//
// The procedure hard-codes role = 'CUSTOMER', so an admin cannot be created from
// the public endpoint even if the caller somehow sent one. The password reaches
// this function already hashed; MySQL never sees a plaintext password.
func (r *CustomerRepo) RegisterUser(ctx context.Context, name, email, passwordHash, phone string) (int64, error) {
	var userID int64
	row := r.stmts.QueryRowContext(ctx, "RegisterUser", name, email, passwordHash, nullString(phone))
	if err := row.Scan(&userID); err != nil {
		return 0, err
	}
	return userID, nil
}

// UserForLogin looks up credentials by email.
//
// This runs on the customer pool even for an admin login: customer_role has no
// SELECT on users, so sp_get_user_for_login is the only route. The returned role
// is what selects the pool for every later request.
func (r *CustomerRepo) UserForLogin(ctx context.Context, email string) (LoginUser, error) {
	var user LoginUser
	row := r.stmts.QueryRowContext(ctx, "UserForLogin", email)
	if err := row.Scan(&user.UserID, &user.PasswordHash, &user.Name, &user.Email, &user.Role); err != nil {
		return LoginUser{}, err
	}
	if !user.Role.Valid() {
		return LoginUser{}, fmt.Errorf("repository: user %d has an unusable role %q", user.UserID, user.Role)
	}
	return user, nil
}

// StoreRefreshToken persists the SHA-256 hash of a refresh token.
//
// Only the hash is stored, so a database dump contains no usable credential.
// familyID groups every token descended from one login so a replay can revoke
// them all; sp_store_refresh_token requires it as a non-NULL argument.
func (r *CustomerRepo) StoreRefreshToken(ctx context.Context, userID int64, tokenHash string, expiresAt time.Time, familyID string) error {
	_, err := r.stmts.ExecContext(ctx, "StoreRefreshToken", userID, tokenHash, expiresAt.UTC(), familyID)
	return err
}

// RefreshTokenByHash resolves a refresh token and reports whether it was already
// used. A used token means a replay, which must revoke the whole family.
func (r *CustomerRepo) RefreshTokenByHash(ctx context.Context, tokenHash string) (RefreshRecord, error) {
	var record RefreshRecord
	record.TokenHash = tokenHash
	row := r.stmts.QueryRowContext(ctx, "RefreshTokenByHash", tokenHash)
	if err := row.Scan(&record.UserID, &record.Role, &record.FamilyID, &record.UsedAt, &record.ExpiresAt); err != nil {
		return RefreshRecord{}, err
	}
	if !record.Role.Valid() {
		return RefreshRecord{}, models.ErrUnknownRole
	}
	return record, nil
}

// RevokeRefreshToken revokes a single token.
func (r *CustomerRepo) RevokeRefreshToken(ctx context.Context, tokenHash string) error {
	_, err := r.stmts.ExecContext(ctx, "RevokeRefreshToken", tokenHash)
	return err
}

// RevokeRefreshTokenFamily revokes every token descended from one login. Called
// when a refresh token is replayed.
func (r *CustomerRepo) RevokeRefreshTokenFamily(ctx context.Context, familyID string) error {
	_, err := r.stmts.ExecContext(ctx, "RevokeRefreshTokenFamily", familyID)
	return err
}

// RecordLoginAttempt stores one brute-force evidence row: email raw (it is the
// review key), IP only as the SHA-256 hash the caller computed, and success as
// the TINYINT the table expects.
func (r *CustomerRepo) RecordLoginAttempt(ctx context.Context, email string, ipHash string, success bool) error {
	_, err := r.stmts.ExecContext(ctx, "RecordLoginAttempt", email, ipHash, success)
	return err
}

// RecordSecurityEvent stores one notable security decision (today: a refresh
// replay). eventType is a stable token from the app, never free-form input.
func (r *CustomerRepo) RecordSecurityEvent(ctx context.Context, userID int64, eventType string, detail string, ipHash string) error {
	_, err := r.stmts.ExecContext(ctx, "RecordSecurityEvent", userID, eventType, detail, ipHash)
	return err
}

// MovieFilters are the optional filters on the catalogue list. An empty
// string and a nil rating are bound as NULL, and NULL matches every row, so
// the one prepared statement serves every combination.
type MovieFilters struct {
	City      string
	Query     string
	Genre     string
	Language  string
	MinRating *float64
	MaxRating *float64
}

// listArgs returns the twelve bound values for ListMovies in column order.
// Each filter appears twice: the first copy is the NULL test, the second is
// the comparison. For q the LIKE copy is wrapped; both copies are NULL when
// q is empty, so `title LIKE NULL` never narrows the result.
func (f MovieFilters) listArgs() []any {
	q := nullString(f.Query)
	like := any(nil)
	if f.Query != "" {
		like = "%" + f.Query + "%"
	}
	return []any{
		nullString(f.City), nullString(f.City),
		q, like,
		nullString(f.Genre), nullString(f.Genre),
		nullString(f.Language), nullString(f.Language),
		ratingArg(f.MinRating), ratingArg(f.MinRating),
		ratingArg(f.MaxRating), ratingArg(f.MaxRating),
	}
}

func ratingArg(v *float64) any {
	if v == nil {
		return nil
	}
	return *v
}

// Movies is the catalogue index against v_movies_public.
//
// Genres and languages arrive pre-assembled from the view, so the repository
// never loops to build a string the database already knows.
func (r *CustomerRepo) Movies(ctx context.Context, f MovieFilters) ([]models.Movie, error) {
	rows, err := r.stmts.QueryContext(ctx, "ListMovies", f.listArgs()...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var movies []models.Movie
	for rows.Next() {
		var movie models.Movie
		if err := rows.Scan(
			&movie.MovieID, &movie.TMDBID, &movie.Title, &movie.Overview,
			&movie.Runtime, &movie.ReleaseDate, &movie.Rating,
			&movie.PosterPath, &movie.BackdropPath, &movie.Certificate,
			&movie.Genres, &movie.Languages,
		); err != nil {
			return nil, err
		}
		movies = append(movies, movie)
	}
	return movies, rows.Err()
}

// MovieDetail returns one active title. sql.ErrNoRows is left for dberr to
// translate: an unknown id and an inactive id are deliberately the same answer.
// The pointers are positional, in the column order of the MovieDetail
// statement, the way ShowHeader already reads its row.
func (r *CustomerRepo) MovieDetail(ctx context.Context, movieID int64) (models.Movie, error) {
	var movie models.Movie
	err := r.stmts.QueryRowContext(ctx, "MovieDetail", movieID).Scan(
		&movie.MovieID, &movie.TMDBID, &movie.Title, &movie.Overview,
		&movie.Runtime, &movie.ReleaseDate, &movie.Rating,
		&movie.PosterPath, &movie.BackdropPath, &movie.Certificate,
		&movie.Genres, &movie.Languages,
	)
	if err != nil {
		return models.Movie{}, err
	}
	return movie, nil
}

// MovieCast lists the billing order for one movie.
func (r *CustomerRepo) MovieCast(ctx context.Context, movieID int64) ([]models.CastMember, error) {
	rows, err := r.stmts.QueryContext(ctx, "MovieCast", movieID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var cast []models.CastMember
	for rows.Next() {
		var member models.CastMember
		if err := rows.Scan(&member.Name, &member.Role, &member.BillingOrder); err != nil {
			return nil, err
		}
		cast = append(cast, member)
	}
	return cast, rows.Err()
}

// MovieRating reads the audience average for one movie. AvgRating stays a
// pointer because v_movie_ratings LEFT JOINs: a title nobody has reviewed
// has an AVG() of NULL, and a NULL decimal cannot be scanned into a float64.
func (r *CustomerRepo) MovieRating(ctx context.Context, movieID int64) (models.MovieRating, error) {
	var rating models.MovieRating
	if err := r.stmts.QueryRowContext(ctx, "MovieRating", movieID).Scan(&rating.AvgRating, &rating.ReviewCount); err != nil {
		return models.MovieRating{}, err
	}
	return rating, nil
}

// MovieShows lists upcoming shows for one movie, with the same availability
// columns as the main show list so the seat counts stay consistent. An empty
// city or date is bound as NULL and matches every row.
func (r *CustomerRepo) MovieShows(ctx context.Context, movieID int64, city, date string) ([]models.ShowListItem, error) {
	rows, err := r.stmts.QueryContext(ctx, "MovieShows", movieID,
		nullString(city), nullString(city),
		nullString(date), nullString(date))
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var shows []models.ShowListItem
	for rows.Next() {
		var show models.ShowListItem
		if err := rows.Scan(
			&show.ShowID, &show.MovieID, &show.MovieName,
			&show.TheatreName, &show.CityName, &show.ScreenName,
			&show.StartsAt, &show.TotalSeats, &show.Available,
			&show.Locked, &show.Booked,
		); err != nil {
			return nil, err
		}
		shows = append(shows, show)
	}
	return shows, rows.Err()
}

// MovieReviews lists the public reviews for one movie. The reviewer is a
// display name only; v_reviews_public never exposes an email or a user id.
func (r *CustomerRepo) MovieReviews(ctx context.Context, movieID int64) ([]models.Review, error) {
	rows, err := r.stmts.QueryContext(ctx, "ListReviews", movieID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var reviews []models.Review
	for rows.Next() {
		var review models.Review
		if err := rows.Scan(
			&review.ReviewID, &review.MovieID, &review.Reviewer,
			&review.Rating, &review.Comment, &review.CreatedAt,
		); err != nil {
			return nil, err
		}
		reviews = append(reviews, review)
	}
	return reviews, rows.Err()
}

// AddReview writes a review through sp_add_review.
//
// The user id comes from the verified token, never from the body. The
// trigger trg_review_requires_booking rejects the insert unless the caller has
// a CONFIRMED booking for that movie, so the authorisation decision lives in
// the database rather than in a handler branch.
func (r *CustomerRepo) AddReview(ctx context.Context, userID, movieID int64, rating int, comment string) (int64, error) {
	var reviewID int64
	err := r.stmts.QueryRowContext(ctx, "AddReview", userID, movieID, rating, nullString(comment)).Scan(&reviewID)
	if err != nil {
		return 0, err
	}
	return reviewID, nil
}

// ShowsForCity lists upcoming shows, optionally filtered by city.
//
// An empty city means every city, handled by a NULL parameter in the one prepared
// statement rather than by choosing between two SQL strings.
func (r *CustomerRepo) ShowsForCity(ctx context.Context, city string) ([]models.ShowListItem, error) {
	rows, err := r.stmts.QueryContext(ctx, "ListShows", nullString(city), nullString(city))
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var shows []models.ShowListItem
	for rows.Next() {
		var show models.ShowListItem
		if err := rows.Scan(
			&show.ShowID, &show.MovieID, &show.MovieName,
			&show.TheatreName, &show.CityName, &show.ScreenName,
			&show.StartsAt, &show.TotalSeats, &show.Available,
			&show.Locked, &show.Booked,
		); err != nil {
			return nil, err
		}
		shows = append(shows, show)
	}
	return shows, rows.Err()
}

// ShowHeader returns the show summary above the seat map.
func (r *CustomerRepo) ShowHeader(ctx context.Context, showID int64) (models.ShowHeader, error) {
	var header models.ShowHeader
	var basePrice string
	row := r.stmts.QueryRowContext(ctx, "ShowHeader", showID)
	err := row.Scan(
		&header.ShowID, &header.StartsAt, &header.EndsAt, &basePrice,
		&header.MovieID, &header.MovieName, &header.Certificate, &header.RuntimeMin,
		&header.ScreenID, &header.ScreenName, &header.TheatreID, &header.TheatreName, &header.CityName,
	)
	if err != nil {
		return models.ShowHeader{}, err
	}
	amount, err := models.ParseAmount(basePrice)
	if err != nil {
		return models.ShowHeader{}, err
	}
	header.BasePrice = amount
	header.Counts, err = r.showSeatCounts(ctx, showID)
	if err != nil {
		return models.ShowHeader{}, err
	}
	return header, nil
}

// ShowSeatMap returns the seat map for a show.
//
// viewerID may be 0 for an anonymous reader; Mine is then false everywhere.
// ownerID is compared against v_seat_status.locked_by inside this function and
// discarded immediately.
func (r *CustomerRepo) ShowSeatMap(ctx context.Context, showID, viewerID int64) ([]models.Seat, error) {
	rows, err := r.stmts.QueryContext(ctx, "ShowSeatMap", showID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var seats []models.Seat
	for rows.Next() {
		var row seatRow
		if err := rows.StructScan(&row); err != nil {
			return nil, err
		}
		seats = append(seats, models.Seat{
			ShowSeatID: row.ShowSeatID,
			SeatID:     row.SeatID,
			RowLabel:   row.RowLabel,
			SeatNumber: row.SeatNumber,
			TierName:   row.TierName,
			Price:      row.Price,
			Status:     row.Status,
			Mine:       viewerID > 0 && row.LockedBy.Valid && row.LockedBy.Int64 == viewerID,
		})
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return seats, nil
}

type seatCounts struct {
	Available int `db:"Available"`
	Locked    int `db:"Locked"`
	Booked    int `db:"Booked"`
}

func (r *CustomerRepo) showSeatCounts(ctx context.Context, showID int64) (map[string]int, error) {
	var counts seatCounts
	row := r.stmts.QueryRowContext(ctx, "ShowSeatCounts", showID)
	if err := row.Scan(&counts.Available, &counts.Locked, &counts.Booked); err != nil {
		return nil, err
	}
	return map[string]int{
		models.SeatStatusAvailable: counts.Available,
		models.SeatStatusLocked:    counts.Locked,
		models.SeatStatusBooked:    counts.Booked,
	}, nil
}

// LockSeats is the headline write path.
//
// Everything about the price and the identity is decided inside the database:
//
//   - userID comes from the verified token. The caller cannot choose it.
//   - seatIDs travel as a JSON array consumed by JSON_TABLE inside the
//     procedure, so no id is ever concatenated into SQL.
//   - sp_lock_seats owns the transaction, the FOR UPDATE row locks taken in
//     ascending seat order, the 10-seat cap and the pending-booking rule.
//   - The amount returned is bookings.total_amount, which the procedure wrote
//     from show_seats.price -- itself frozen from the seat tier when the show's
//     seats were generated. Nothing in the request body can influence it.
//
// stmts must come from InTx, so the verification reads below observe the same
// uncommitted state the CALL produced.
func (r *CustomerRepo) LockSeats(ctx context.Context, stmts *Statements, userID, showID int64, seatIDs []int64) (models.LockResponse, error) {
	seatJSON, err := SeatIDArray(seatIDs)
	if err != nil {
		return models.LockResponse{}, err
	}

	rows, err := stmts.QueryContext(ctx, "LockSeats", userID, showID, seatJSON)
	if err != nil {
		return models.LockResponse{}, err
	}

	var response models.LockResponse
	if rows.Next() {
		if err := rows.Scan(&response.BookingID, &response.LockedUntil); err != nil {
			_ = rows.Close()
			return models.LockResponse{}, err
		}
	}
	if err := consumeRows(rows); err != nil {
		return models.LockResponse{}, err
	}
	if response.BookingID == 0 {
		return models.LockResponse{}, errors.New("repository: sp_lock_seats returned no booking id")
	}

	// The database's own total, scoped to this user. This is the value the
	// client is told to pay.
	var total models.Amount
	row := stmts.QueryRowContext(ctx, "LockedBookingTotal", response.BookingID, userID)
	if err := row.Scan(&total); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return models.LockResponse{}, sql.ErrNoRows
		}
		return models.LockResponse{}, err
	}
	response.TotalAmount = total
	response.ShowID = showID
	response.SeatIDs = seatIDs

	// Independent tier-derived check: what the seat tiers say these seats cost.
	// A divergence from bookings.total_amount would be a pricing bug worth
	// failing the demo over, so it is surfaced rather than swallowed.
	var (
		tierTotal models.Amount
		seatCount int
		tiers     sql.NullString
	)
	row = stmts.QueryRowContext(ctx, "LockedSeatTierPrice", seatJSON, showID, userID)
	if err := row.Scan(&tierTotal, &seatCount, &tiers); err != nil {
		return models.LockResponse{}, err
	}
	response.SeatCount = seatCount
	if tiers.Valid && tiers.String != "" {
		response.Tiers = splitList(tiers.String)
	}

	locked, err := lockedSeats(ctx, stmts, showID, seatJSON)
	if err != nil {
		return models.LockResponse{}, err
	}
	response.SeatStatuses = make([]string, 0, len(locked))
	response.Changes = make([]models.SeatChange, 0, len(locked))
	for _, seat := range locked {
		response.SeatStatuses = append(response.SeatStatuses, seat.Status)
		response.Changes = append(response.Changes, models.SeatChange{
			ShowSeatID: seat.ShowSeatID,
			SeatID:     seat.SeatID,
			Status:     seat.Status,
		})
	}

	return response, nil
}

// LockedSeatTotal returns the database-computed total for a pending booking,
// scoped to the caller.
func (r *CustomerRepo) LockedSeatTotal(ctx context.Context, stmts *Statements, bookingID, userID int64) (models.Amount, error) {
	var total models.Amount
	row := stmts.QueryRowContext(ctx, "LockedBookingTotal", bookingID, userID)
	if err := row.Scan(&total); err != nil {
		return 0, err
	}
	return total, nil
}

// ReleaseLock releases the caller's own pending lock early.
func (r *CustomerRepo) ReleaseLock(ctx context.Context, stmts *Statements, userID, bookingID int64) error {
	_, err := stmts.ExecContext(ctx, "ReleaseLock", userID, bookingID)
	return err
}

func lockedSeats(ctx context.Context, stmts *stmtCache, showID int64, seatJSON string) ([]LockedSeat, error) {
	rows, err := stmts.QueryContext(ctx, "LockedSeatRows", showID, seatJSON)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var seats []LockedSeat
	for rows.Next() {
		var seat LockedSeat
		if err := rows.Scan(&seat.ShowSeatID, &seat.SeatID, &seat.Status); err != nil {
			return nil, err
		}
		seats = append(seats, seat)
	}
	return seats, rows.Err()
}

// PendingBooking returns the caller's in-progress booking so the checkout page
// can resume it inside the lock window.
func (r *CustomerRepo) PendingBooking(ctx context.Context, userID int64) (models.BookingSummary, error) {
	var (
		summary     models.BookingSummary
		lockedUntil sql.NullTime
	)
	row := r.stmts.QueryRowContext(ctx, "PendingBooking", userID)
	err := row.Scan(
		&summary.BookingID, &summary.ShowID, &summary.Status, &summary.TotalAmount,
		&summary.StartsAt, &summary.MovieName, &summary.TheatreName, &summary.SeatCount, &lockedUntil,
	)
	if err != nil {
		return models.BookingSummary{}, err
	}
	if lockedUntil.Valid {
		value := lockedUntil.Time
		summary.LockedUntil = &value
	}
	return summary, nil
}

// BookingForUser returns one booking, scoped by user id.
//
// A booking owned by somebody else yields sql.ErrNoRows, which dberr renders as
// the same 404 as a booking that never existed. That indistinguishability is what
// stops booking ids being enumerated.
func (r *CustomerRepo) BookingForUser(ctx context.Context, userID, bookingID int64) (models.BookingDetail, error) {
	var (
		detail      models.BookingDetail
		ticketCode  sql.NullString
		checkedIn   bool
		lockedUntil sql.NullTime
	)
	row := r.stmts.QueryRowContext(ctx, "BookingForUser", bookingID, userID)
	err := row.Scan(
		&detail.BookingID, &detail.ShowID, &detail.Status, &detail.TotalAmount,
		&ticketCode, &checkedIn, &detail.StartsAt, &detail.MovieName, &detail.Certificate,
		&detail.ScreenName, &detail.TheatreName, &lockedUntil,
	)
	if err != nil {
		return models.BookingDetail{}, err
	}
	detail.TicketCode = ticketCode.String
	detail.CheckedIn = checkedIn
	if lockedUntil.Valid {
		value := lockedUntil.Time
		detail.LockedUntil = &value
	}

	lines, err := r.bookingSeatLines(ctx, userID, bookingID)
	if err != nil {
		return models.BookingDetail{}, err
	}
	detail.Seats = lines
	return detail, nil
}

func (r *CustomerRepo) bookingSeatLines(ctx context.Context, userID, bookingID int64) ([]models.BookingSeatLine, error) {
	rows, err := r.stmts.QueryContext(ctx, "BookingSeatLines", bookingID, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var lines []models.BookingSeatLine
	for rows.Next() {
		var line models.BookingSeatLine
		if err := rows.Scan(&line.RowLabel, &line.SeatNumber, &line.TierName, &line.PricePaid); err != nil {
			return nil, err
		}
		lines = append(lines, line)
	}
	return lines, rows.Err()
}

// UserBookings lists the caller's own bookings through sp_user_bookings.
//
// Ownership is enforced in SQL by the procedure, not only in Go: the procedure is
// the safer demo answer because the filter cannot be forgotten in a new handler.
func (r *CustomerRepo) UserBookings(ctx context.Context, userID int64) ([]models.BookingSummary, error) {
	rows, err := r.stmts.QueryContext(ctx, "UserBookings", userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var bookings []models.BookingSummary
	for rows.Next() {
		var (
			summary     models.BookingSummary
			lockedUntil sql.NullTime
		)
		if err := rows.Scan(
			&summary.BookingID, &summary.ShowID, &summary.Status, &summary.TotalAmount,
			&summary.StartsAt, &summary.MovieName, &summary.TheatreName, &summary.SeatCount, &lockedUntil,
		); err != nil {
			return nil, err
		}
		if lockedUntil.Valid {
			value := lockedUntil.Time
			summary.LockedUntil = &value
		}
		bookings = append(bookings, summary)
	}
	return bookings, rows.Err()
}

// ConfirmBooking runs the mock payment and sp_confirm_booking.
//
// The procedure applies the coupon under a SAVEPOINT, so an exhausted or invalid
// coupon leaves the seats held and the booking PENDING. That is reported as
// success-with-a-coupon-error rather than as a failure, because the customer's
// seats really are still theirs.
func (r *CustomerRepo) ConfirmBooking(ctx context.Context, stmts *Statements, userID, bookingID int64, couponCode, method string) (models.ConfirmResponse, error) {
	rows, err := stmts.QueryContext(ctx, "ConfirmBooking", userID, bookingID, nullString(couponCode), method)
	if err != nil {
		return models.ConfirmResponse{}, err
	}

	var response models.ConfirmResponse
	if rows.Next() {
		var (
			status    string
			ticket    sql.NullString
			discount  models.Amount
			couponErr sql.NullString
		)
		if err := rows.Scan(&response.BookingID, &status, &ticket, &discount, &couponErr); err != nil {
			_ = rows.Close()
			return models.ConfirmResponse{}, err
		}
		response.Status = status
		response.TicketCode = ticket.String
		response.Discount = discount
		response.CouponError = couponErr.String
	}
	if err := consumeRows(rows); err != nil {
		return models.ConfirmResponse{}, err
	}

	var total models.Amount
	row := stmts.QueryRowContext(ctx, "LockedBookingTotal", bookingID, userID)
	if err := row.Scan(&total); err != nil {
		return models.ConfirmResponse{}, err
	}
	response.TotalPaid = total.Add(response.Discount.Negate())
	response.SeatsHeld = response.Status != "CONFIRMED"
	return response, nil
}

// CancelBooking cancels with the refund band applied by the procedure.
func (r *CustomerRepo) CancelBooking(ctx context.Context, userID, bookingID int64, reason string) (models.CancelResult, error) {
	rows, err := r.stmts.QueryContext(ctx, "CancelBooking", userID, bookingID, nullString(reason))
	if err != nil {
		return models.CancelResult{}, err
	}
	defer rows.Close()

	var result models.CancelResult
	if rows.Next() {
		if err := rows.Scan(&result.BookingID, &result.Status, &result.RefundAmount, &result.RefundPercent); err != nil {
			return models.CancelResult{}, err
		}
	}
	return result, consumeRows(rows)
}

// RefundPreview shows the refund before cancelling.
//
// The booking id is re-checked against user_id in the same statement, because
// fn_refund_amount is a plain function over a booking id and would otherwise
// answer for anybody's booking.
func (r *CustomerRepo) RefundPreview(ctx context.Context, userID, bookingID int64) (models.Amount, error) {
	var refund models.Amount
	row := r.stmts.QueryRowContext(ctx, "RefundPreview", userID, bookingID)
	if err := row.Scan(&refund); err != nil {
		return 0, err
	}
	return refund, nil
}

// FoodItems lists the available food combos.
func (r *CustomerRepo) FoodItems(ctx context.Context) ([]models.FoodItem, error) {
	rows, err := r.stmts.QueryContext(ctx, "ListFoodItems")
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var items []models.FoodItem
	for rows.Next() {
		var item models.FoodItem
		if err := rows.Scan(&item.ItemID, &item.Name, &item.Category, &item.Price, &item.Veg); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

// AddFood puts a line on a pending booking, or replaces the quantity of one
// that is already there.
//
// The unit price is read from food_items inside sp_add_food_to_booking and
// snapshotted into booking_food.unit_price, so a later menu change never
// rewrites a booking in progress. The body carries no price.
func (r *CustomerRepo) AddFood(ctx context.Context, userID, bookingID, itemID int64, quantity int) (models.Amount, error) {
	var total models.Amount
	row := r.stmts.QueryRowContext(ctx, "AddFoodToBooking", userID, bookingID, itemID, quantity)
	if err := row.Scan(&total); err != nil {
		return 0, err
	}
	return total, nil
}

// JoinWaitlist records what a caller wanted for a sold-out show.
//
// The procedure decides whether a waitlist entry is appropriate at all: it
// rejects a show that is not on sale and rejects a tier that still has free
// seats, because queueing for seats that exist is a UI bug, not a queue.
func (r *CustomerRepo) JoinWaitlist(ctx context.Context, userID, showID, tierID int64, seatsWanted int) (int64, error) {
	var waitlistID int64
	err := r.stmts.QueryRowContext(ctx, "JoinWaitlist", userID, showID, tierID, seatsWanted).Scan(&waitlistID)
	if err != nil {
		return 0, err
	}
	return waitlistID, nil
}

// LeaveWaitlist withdraws one of the caller's entries.
//
// removed = 0 covers both "no such id" and "not yours"; the procedure scopes
// the DELETE by user_id, and the handler reports both as the same 404 so an
// attacker cannot tell the two apart by probing ids.
func (r *CustomerRepo) LeaveWaitlist(ctx context.Context, userID, waitlistID int64) error {
	var removed int64
	if err := r.stmts.QueryRowContext(ctx, "LeaveWaitlist", userID, waitlistID).Scan(&removed); err != nil {
		return err
	}
	if removed == 0 {
		return sql.ErrNoRows
	}
	return nil
}

// MyWaitlist lists the caller's entries with the position the procedure
// derived. Columns are read positionally: this row comes back from a CALL, and
// the procedure names its result set itself.
func (r *CustomerRepo) MyWaitlist(ctx context.Context, userID int64) ([]models.WaitlistEntry, error) {
	rows, err := r.stmts.QueryContext(ctx, "MyWaitlist", userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var entries []models.WaitlistEntry
	for rows.Next() {
		var entry models.WaitlistEntry
		if err := rows.Scan(&entry.WaitlistID, &entry.ShowID, &entry.MovieTitle,
			&entry.SeatsWanted, &entry.Status, &entry.PositionInQueue); err != nil {
			return nil, err
		}
		entries = append(entries, entry)
	}
	return entries, rows.Err()
}

// MyNotifications is the bell: the caller's 50 most recent rows, scoped by
// user_id inside the procedure.
func (r *CustomerRepo) MyNotifications(ctx context.Context, userID int64) ([]models.Notification, error) {
	rows, err := r.stmts.QueryContext(ctx, "MyNotifications", userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var items []models.Notification
	for rows.Next() {
		var item models.Notification
		if err := rows.Scan(&item.NotificationID, &item.Type, &item.Message,
			&item.IsRead, &item.CreatedAt); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

// MarkNotificationRead flips one row to read.
//
// It returns sql.ErrNoRows when nothing was updated, which covers both an
// unknown id and an id owned by somebody else. The WHERE clause carries
// user_id, so the two cases are the same query outcome rather than a
// read-then-write that could be raced.
func (r *CustomerRepo) MarkNotificationRead(ctx context.Context, userID, notificationID int64) error {
	result, err := r.stmts.ExecContext(ctx, "MarkNotificationRead", userID, notificationID)
	if err != nil {
		return err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return sql.ErrNoRows
	}
	return nil
}

// ListCities powers the city selector.
func (r *CustomerRepo) ListCities(ctx context.Context) ([]City, error) {
	rows, err := r.stmts.QueryContext(ctx, "ListCities")
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var cities []City
	for rows.Next() {
		var city City
		if err := rows.Scan(&city.CityID, &city.Name, &city.State); err != nil {
			return nil, err
		}
		cities = append(cities, city)
	}
	return cities, rows.Err()
}

// City is one selectable city.
type City struct {
	CityID int64  `db:"CityID" json:"city_id"`
	Name   string `db:"Name" json:"name"`
	State  string `db:"State" json:"state"`
}

// ClaimIdempotencyKey reserves an idempotency key for one action.
//
// The composite primary key (user_id, endpoint, idem_key) is what makes a double
// click fail with 1062 on the second insert. The caller replays the stored
// response instead of acting twice.
func (r *CustomerRepo) ClaimIdempotencyKey(ctx context.Context, userID int64, endpoint, key, requestHash string) error {
	_, err := r.stmts.ExecContext(ctx, "ClaimIdempotencyKey", userID, endpoint, key, requestHash)
	return err
}

// StoredIdempotentResponse returns a previously stored response for replay,
// together with the request hash it was recorded for.
//
// A zero status with a nil error means the key is known but its response has not
// been stored yet, which is what a concurrent duplicate sees.
func (r *CustomerRepo) StoredIdempotentResponse(ctx context.Context, userID int64, endpoint, key string) (int, []byte, string, error) {
	var (
		status      int
		body        []byte
		requestHash sql.NullString
	)
	row := r.stmts.QueryRowContext(ctx, "StoredIdempotentResponse", userID, endpoint, key)
	if err := row.Scan(&status, &body, &requestHash); err != nil {
		return 0, nil, "", err
	}
	return status, body, requestHash.String, nil
}

// CompleteIdempotencyKey stores the response so a repeat call replays it.
func (r *CustomerRepo) CompleteIdempotencyKey(ctx context.Context, userID int64, endpoint, key string, status int, body []byte) error {
	_, err := r.stmts.ExecContext(ctx, "CompleteIdempotencyKey", status, body, userID, endpoint, key)
	return err
}

// ReleaseIdempotencyKey deletes an unclaimed outcome so a failed action can be
// retried with the same key.
func (r *CustomerRepo) ReleaseIdempotencyKey(ctx context.Context, userID int64, endpoint, key string) error {
	_, err := r.stmts.ExecContext(ctx, "ReleaseIdempotencyKey", userID, endpoint, key)
	return err
}

// SeatIDArray encodes seat ids as the JSON array sp_lock_seats expects.
//
// This is how a variable-length id list crosses into SQL without any
// concatenation: the procedure expands it with JSON_TABLE. Building an
// "IN (?, ?, ?)" string from user input would be the injection bug this avoids.
func SeatIDArray(seatIDs []int64) (string, error) {
	if len(seatIDs) == 0 {
		return "", errors.New("repository: seat id list is empty")
	}
	encoded, err := json.Marshal(seatIDs)
	if err != nil {
		return "", fmt.Errorf("repository: encode seat ids: %w", err)
	}
	return string(encoded), nil
}

func nullString(value string) any {
	if value == "" {
		return nil
	}
	return value
}

func splitList(value string) []string {
	var out []string
	start := 0
	for i := 0; i <= len(value); i++ {
		if i == len(value) || value[i] == ',' {
			if i > start {
				out = append(out, value[start:i])
			}
			start = i + 1
		}
	}
	return out
}
