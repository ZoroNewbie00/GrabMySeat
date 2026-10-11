package repository

import (
	"context"

	"github.com/grabmyseat/backend/internal/models"
)

// TopMoviesByCity is Q11: the five titles that bring in the most revenue per
// city. RANK is used rather than ROW_NUMBER so a tie for fifth is shown, not cut.
func (r *AdminRepo) TopMoviesByCity(ctx context.Context, limit int) ([]models.MovieRevenueRow, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return nil, err
	}
	if limit < 1 || limit > 200 {
		limit = 50
	}

	rows, err := r.stmts.QueryContext(ctx, "TopMoviesByCity", limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []models.MovieRevenueRow
	for rows.Next() {
		var row models.MovieRevenueRow
		if err := rows.StructScan(&row); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

// OccupancyByShow is Q13: each show with its fill rate.
func (r *AdminRepo) OccupancyByShow(ctx context.Context, limit int) ([]models.OccupancyRow, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return nil, err
	}
	if limit < 1 || limit > 200 {
		limit = 50
	}

	rows, err := r.stmts.QueryContext(ctx, "OccupancyByShow", limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []models.OccupancyRow
	for rows.Next() {
		var row models.OccupancyRow
		if err := rows.StructScan(&row); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

// AboveAverageTheatres is Q6: theatres whose average occupancy beats the average
// of their own city, decided inside HAVING after the grouping.
func (r *AdminRepo) AboveAverageTheatres(ctx context.Context, limit int) ([]models.TheatreOccupancyRow, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return nil, err
	}
	if limit < 1 || limit > 200 {
		limit = 50
	}

	rows, err := r.stmts.QueryContext(ctx, "AboveAverageTheatres", limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []models.TheatreOccupancyRow
	for rows.Next() {
		var row models.TheatreOccupancyRow
		if err := rows.StructScan(&row); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

// CouponUsage is Q14. The LEFT JOIN keeps never-redeemed coupons in the report.
func (r *AdminRepo) CouponUsage(ctx context.Context, limit int) ([]models.CouponUsageRow, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return nil, err
	}
	if limit < 1 || limit > 200 {
		limit = 50
	}

	rows, err := r.stmts.QueryContext(ctx, "CouponUsage", limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []models.CouponUsageRow
	for rows.Next() {
		var row models.CouponUsageRow
		if err := rows.StructScan(&row); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

// FoodPopularity is Q19, priced from the snapshotted unit prices.
func (r *AdminRepo) FoodPopularity(ctx context.Context, limit int) ([]models.FoodPopularityRow, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return nil, err
	}
	if limit < 1 || limit > 200 {
		limit = 50
	}

	rows, err := r.stmts.QueryContext(ctx, "FoodPopularity", limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []models.FoodPopularityRow
	for rows.Next() {
		var row models.FoodPopularityRow
		if err := rows.StructScan(&row); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

// RefundSummary is Q17: cancellations and refunds per month.
func (r *AdminRepo) RefundSummary(ctx context.Context, limit int) ([]models.RefundSummaryRow, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return nil, err
	}
	if limit < 1 || limit > 200 {
		limit = 50
	}

	rows, err := r.stmts.QueryContext(ctx, "RefundSummary", limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []models.RefundSummaryRow
	for rows.Next() {
		var row models.RefundSummaryRow
		if err := rows.StructScan(&row); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

// ActivityFeed is Q18: one UNION ALL timeline of confirmations and cancellations.
func (r *AdminRepo) ActivityFeed(ctx context.Context, limit int) ([]models.ActivityRow, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return nil, err
	}
	if limit < 1 || limit > 200 {
		limit = 50
	}

	rows, err := r.stmts.QueryContext(ctx, "ActivityFeed", limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []models.ActivityRow
	for rows.Next() {
		var row models.ActivityRow
		if err := rows.StructScan(&row); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

// MoviesWithoutShows is Q4: active titles with nothing scheduled in the next week.
func (r *AdminRepo) MoviesWithoutShows(ctx context.Context, limit int) ([]models.TitleWithoutShows, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return nil, err
	}
	if limit < 1 || limit > 200 {
		limit = 50
	}

	rows, err := r.stmts.QueryContext(ctx, "MoviesWithoutShows", limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []models.TitleWithoutShows
	for rows.Next() {
		var row models.TitleWithoutShows
		if err := rows.StructScan(&row); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}

// InactiveCustomers is Q8: customer accounts that have never held a booking.
func (r *AdminRepo) InactiveCustomers(ctx context.Context, limit int) ([]models.InactiveCustomer, error) {
	if err := r.requireAdmin(ctx); err != nil {
		return nil, err
	}
	if limit < 1 || limit > 200 {
		limit = 50
	}

	rows, err := r.stmts.QueryContext(ctx, "InactiveCustomers", limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []models.InactiveCustomer
	for rows.Next() {
		var row models.InactiveCustomer
		if err := rows.StructScan(&row); err != nil {
			return nil, err
		}
		out = append(out, row)
	}
	return out, rows.Err()
}
