package repository

import (
	"context"

	"github.com/grabmyseat/backend/internal/models"
)

// The admin catalogue CRUD. Every method runs on the gms_admin identity, which
// owns these tables and may SELECT, INSERT and UPDATE them but never DELETE them:
// the plan's DELETE is a soft one (is_active = 0) on the tables that carry that
// column. A retire that affects no row means the id is unknown or already
// retired, and a list with a nil id means "all rows".

// ListCities returns cities, or the single city whose id is given.
func (r *AdminRepo) ListCities(ctx context.Context, cityID *int64, limit int) ([]models.AdminCity, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return nil, err
	}
	if limit < 1 || limit > 200 {
		limit = 50
	}

	rows, err := r.stmts.QueryContext(ctx, "AdminListCities", anyID(cityID), anyID(cityID), limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []models.AdminCity
	for rows.Next() {
		var row models.AdminCity
		if err := rows.StructScan(&row); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

// CreateCity inserts a city and returns its new id.
func (r *AdminRepo) CreateCity(ctx context.Context, name, state string) (int64, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return 0, err
	}

	result, err := r.stmts.ExecContext(ctx, "CreateCity", name, state)
	if err != nil {
		return 0, err
	}
	return result.LastInsertId()
}

// UpdateCity edits a city's editable columns. It reports false when the id is
// unknown, so the handler can answer 404.
func (r *AdminRepo) UpdateCity(ctx context.Context, cityID int64, name, state string) (bool, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return false, err
	}

	result, err := r.stmts.ExecContext(ctx, "UpdateCity", name, state, cityID)
	if err != nil {
		return false, err
	}
	return rowsAffectedOne(result)
}

// RetireCity soft-deletes a city.
func (r *AdminRepo) RetireCity(ctx context.Context, cityID int64) (bool, error) {
	return r.retire(ctx, "RetireCity", cityID)
}

// ListTheatres returns theatres, or the single theatre whose id is given.
func (r *AdminRepo) ListTheatres(ctx context.Context, theatreID *int64, limit int) ([]models.AdminTheatre, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return nil, err
	}
	if limit < 1 || limit > 200 {
		limit = 50
	}

	rows, err := r.stmts.QueryContext(ctx, "AdminListTheatres", anyID(theatreID), anyID(theatreID), limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []models.AdminTheatre
	for rows.Next() {
		var row models.AdminTheatre
		if err := rows.StructScan(&row); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

// CreateTheatre inserts a theatre and returns its new id.
func (r *AdminRepo) CreateTheatre(ctx context.Context, cityID int64, name string, address *string) (int64, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return 0, err
	}

	result, err := r.stmts.ExecContext(ctx, "CreateTheatre", cityID, name, nullStringPtr(address))
	if err != nil {
		return 0, err
	}
	return result.LastInsertId()
}

// UpdateTheatre edits a theatre's editable columns.
func (r *AdminRepo) UpdateTheatre(ctx context.Context, theatreID, cityID int64, name string, address *string) (bool, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return false, err
	}

	result, err := r.stmts.ExecContext(ctx, "UpdateTheatre", cityID, name, nullStringPtr(address), theatreID)
	if err != nil {
		return false, err
	}
	return rowsAffectedOne(result)
}

// RetireTheatre soft-deletes a theatre.
func (r *AdminRepo) RetireTheatre(ctx context.Context, theatreID int64) (bool, error) {
	return r.retire(ctx, "RetireTheatre", theatreID)
}

// ListMovies returns movies, or the single movie whose id is given.
func (r *AdminRepo) ListMovies(ctx context.Context, movieID *int64, limit int) ([]models.AdminMovie, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return nil, err
	}
	if limit < 1 || limit > 200 {
		limit = 50
	}

	rows, err := r.stmts.QueryContext(ctx, "AdminListMovies", anyID(movieID), anyID(movieID), limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []models.AdminMovie
	for rows.Next() {
		var row models.AdminMovie
		if err := rows.StructScan(&row); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

// CreateMovie inserts a movie and returns its new id.
func (r *AdminRepo) CreateMovie(ctx context.Context, body models.MovieBody) (int64, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return 0, err
	}

	result, err := r.stmts.ExecContext(ctx, "CreateMovie",
		nullInt64(body.TmdbID), body.Title, nullStringPtr(body.Overview), body.Runtime,
		nullStringPtr(body.ReleaseDate), nullFloat64(body.Rating),
		nullStringPtr(body.PosterPath), nullStringPtr(body.Backdrop),
		nullStringPtr(body.Certificate))
	if err != nil {
		return 0, err
	}
	return result.LastInsertId()
}

// UpdateMovie edits a movie's editable columns.
func (r *AdminRepo) UpdateMovie(ctx context.Context, movieID int64, body models.MovieBody) (bool, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return false, err
	}

	result, err := r.stmts.ExecContext(ctx, "UpdateMovie",
		nullInt64(body.TmdbID), body.Title, nullStringPtr(body.Overview), body.Runtime,
		nullStringPtr(body.ReleaseDate), nullFloat64(body.Rating),
		nullStringPtr(body.PosterPath), nullStringPtr(body.Backdrop),
		nullStringPtr(body.Certificate), movieID)
	if err != nil {
		return false, err
	}
	return rowsAffectedOne(result)
}

// RetireMovie soft-deletes a movie. Live shows keep playing; only future
// programming and the catalogue listing skip retired movies.
func (r *AdminRepo) RetireMovie(ctx context.Context, movieID int64) (bool, error) {
	return r.retire(ctx, "RetireMovie", movieID)
}

// ListShows returns shows, or the single show whose id is given.
func (r *AdminRepo) ListShows(ctx context.Context, showID *int64, limit int) ([]models.AdminShow, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return nil, err
	}
	if limit < 1 || limit > 200 {
		limit = 50
	}

	rows, err := r.stmts.QueryContext(ctx, "AdminListShows", anyID(showID), anyID(showID), limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []models.AdminShow
	for rows.Next() {
		var row models.AdminShow
		if err := rows.StructScan(&row); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

// CreateShow inserts a show and returns its new id. The show overlap check is a
// database trigger, so a conflicting slot surfaces here as a driver error the
// sqlGuard hook and dberr already understand.
func (r *AdminRepo) CreateShow(ctx context.Context, body models.ShowBody) (int64, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return 0, err
	}

	result, err := r.stmts.ExecContext(ctx, "CreateShow",
		body.MovieID, body.ScreenID, body.ShowDatetime, body.DurationMin, body.BasePrice)
	if err != nil {
		return 0, err
	}
	return result.LastInsertId()
}

// UpdateShow edits a show's programming fields. Status changes are deliberately
// not part of this: a show leaves the schedule through CancelShow, which also
// settles money and seats.
func (r *AdminRepo) UpdateShow(ctx context.Context, showID int64, body models.ShowBody) (bool, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return false, err
	}

	result, err := r.stmts.ExecContext(ctx, "UpdateShow",
		body.MovieID, body.ScreenID, body.ShowDatetime, body.DurationMin, body.BasePrice, showID)
	if err != nil {
		return false, err
	}
	return rowsAffectedOne(result)
}

// CancelShow is the plan's DELETE on a show. It refunds confirmed bookings and
// frees their seats inside sp_cancel_show's transaction, instead of orphaning
// them behind an UPDATE of status.
func (r *AdminRepo) CancelShow(ctx context.Context, showID int64, reason string) error {
	if err := r.requireAdmin(ctx); err != nil {
		return err
	}
	_, err := r.stmts.ExecContext(ctx, "CancelShow", showID, reason)
	return err
}

// ListPricingRules returns pricing rules, or the single rule whose id is given.
func (r *AdminRepo) ListPricingRules(ctx context.Context, ruleID *int64, limit int) ([]models.AdminPricingRule, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return nil, err
	}
	if limit < 1 || limit > 200 {
		limit = 50
	}

	rows, err := r.stmts.QueryContext(ctx, "AdminListPricingRules", anyID(ruleID), anyID(ruleID), limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []models.AdminPricingRule
	for rows.Next() {
		var row models.AdminPricingRule
		if err := rows.StructScan(&row); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

// CreatePricingRule inserts a rule and returns its new id.
func (r *AdminRepo) CreatePricingRule(ctx context.Context, body models.PricingRuleBody) (int64, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return 0, err
	}

	result, err := r.stmts.ExecContext(ctx, "CreatePricingRule", body.DayType, body.TimeBand, body.Multiplier)
	if err != nil {
		return 0, err
	}
	return result.LastInsertId()
}

// UpdatePricingRule edits a rule.
func (r *AdminRepo) UpdatePricingRule(ctx context.Context, ruleID int64, body models.PricingRuleBody) (bool, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return false, err
	}

	result, err := r.stmts.ExecContext(ctx, "UpdatePricingRule", body.DayType, body.TimeBand, body.Multiplier, ruleID)
	if err != nil {
		return false, err
	}
	return rowsAffectedOne(result)
}

// ListCoupons returns coupons, or the single coupon whose id is given.
func (r *AdminRepo) ListCoupons(ctx context.Context, couponID *int64, limit int) ([]models.AdminCoupon, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return nil, err
	}
	if limit < 1 || limit > 200 {
		limit = 50
	}

	rows, err := r.stmts.QueryContext(ctx, "AdminListCoupons", anyID(couponID), anyID(couponID), limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []models.AdminCoupon
	for rows.Next() {
		var row models.AdminCoupon
		if err := rows.StructScan(&row); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

// CreateCoupon inserts a coupon and returns its new id. used_count starts at
// zero and is only ever moved by the redemption routines.
func (r *AdminRepo) CreateCoupon(ctx context.Context, body models.CouponBody) (int64, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return 0, err
	}

	result, err := r.stmts.ExecContext(ctx, "CreateCoupon",
		body.Code, body.DiscountType, body.DiscountValue, body.MinAmount,
		body.MaxUses, body.ValidFrom, body.ValidTo)
	if err != nil {
		return 0, err
	}
	return result.LastInsertId()
}

// UpdateCoupon edits a coupon's editable columns.
func (r *AdminRepo) UpdateCoupon(ctx context.Context, couponID int64, body models.CouponBody) (bool, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return false, err
	}

	result, err := r.stmts.ExecContext(ctx, "UpdateCoupon",
		body.Code, body.DiscountType, body.DiscountValue, body.MinAmount,
		body.MaxUses, body.ValidFrom, body.ValidTo, couponID)
	if err != nil {
		return false, err
	}
	return rowsAffectedOne(result)
}

// RetireCoupon soft-deletes a coupon so new redemptions stop while existing
// bookings keep their discount as history.
func (r *AdminRepo) RetireCoupon(ctx context.Context, couponID int64) (bool, error) {
	return r.retire(ctx, "RetireCoupon", couponID)
}

// ListFood returns food items, or the single item whose id is given.
func (r *AdminRepo) ListFood(ctx context.Context, itemID *int64, limit int) ([]models.AdminFoodItem, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return nil, err
	}
	if limit < 1 || limit > 200 {
		limit = 50
	}

	rows, err := r.stmts.QueryContext(ctx, "AdminListFood", anyID(itemID), anyID(itemID), limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []models.AdminFoodItem
	for rows.Next() {
		var row models.AdminFoodItem
		if err := rows.StructScan(&row); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

// CreateFoodItem inserts a food item and returns its new id.
func (r *AdminRepo) CreateFoodItem(ctx context.Context, body models.FoodBody) (int64, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return 0, err
	}

	result, err := r.stmts.ExecContext(ctx, "CreateFoodItem",
		body.Name, body.Category, body.Price, body.IsVeg, body.Available)
	if err != nil {
		return 0, err
	}
	return result.LastInsertId()
}

// UpdateFoodItem edits a food item.
func (r *AdminRepo) UpdateFoodItem(ctx context.Context, itemID int64, body models.FoodBody) (bool, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return false, err
	}

	result, err := r.stmts.ExecContext(ctx, "UpdateFoodItem",
		body.Name, body.Category, body.Price, body.IsVeg, body.Available, itemID)
	if err != nil {
		return false, err
	}
	return rowsAffectedOne(result)
}

// RetireFoodItem soft-deletes a food item so it leaves the menu but stays on
// existing bookings' receipts.
func (r *AdminRepo) RetireFoodItem(ctx context.Context, itemID int64) (bool, error) {
	return r.retire(ctx, "RetireFoodItem", itemID)
}

// retire runs a :execrows soft delete and reports whether it touched a row.
func (r *AdminRepo) retire(ctx context.Context, name string, id int64) (bool, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return false, err
	}
	result, err := r.stmts.ExecContext(ctx, name, id)
	if err != nil {
		return false, err
	}
	return rowsAffectedOne(result)
}

// rowsAffectedOne reports whether exactly one row was affected, which is the
// contract of an update or retire by primary key.
func rowsAffectedOne(result Result) (bool, error) {
	affected, err := result.RowsAffected()
	if err != nil {
		return false, err
	}
	return affected == 1, nil
}

// anyID converts a nilable id into a driver argument: nil for "all rows".
func anyID(id *int64) any {
	if id == nil {
		return nil
	}
	return *id
}

func nullInt64(value *int64) any {
	if value == nil {
		return nil
	}
	return *value
}

func nullStringPtr(value *string) any {
	if value == nil {
		return nil
	}
	return *value
}

func nullFloat64(value *float64) any {
	if value == nil {
		return nil
	}
	return *value
}
