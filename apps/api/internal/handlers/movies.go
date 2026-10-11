package handlers

import (
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/grabmyseat/backend/internal/models"
	"github.com/grabmyseat/backend/internal/repository"
)

// Movies is the catalogue index.
//
// Public and rate limited, like Shows: it reads v_movies_public only, so an
// anonymous visitor and a customer see the same titles. Every filter is bound
// by the repository as a parameter, never spliced into SQL.
func (h *Handler) Movies(c *gin.Context) {
	filters := repository.MovieFilters{
		City:      strings.TrimSpace(c.Query("city")),
		Query:     strings.TrimSpace(c.Query("q")),
		Genre:     strings.TrimSpace(c.Query("genre")),
		Language:  strings.TrimSpace(c.Query("language")),
		MinRating: optionalRating(c, "min_rating"),
		MaxRating: optionalRating(c, "max_rating"),
	}

	movies, err := h.customer.Movies(c.Request.Context(), filters)
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusOK, map[string]any{"movies": movies})
}

// MovieDetail returns one title with its cast and audience average.
func (h *Handler) MovieDetail(c *gin.Context) {
	movieID, err := pathID(c, "id")
	if err != nil {
		h.fail(c, err)
		return
	}
	ctx := c.Request.Context()

	movie, err := h.customer.MovieDetail(ctx, movieID)
	if err != nil {
		h.fail(c, err)
		return
	}
	cast, err := h.customer.MovieCast(ctx, movieID)
	if err != nil {
		h.fail(c, err)
		return
	}
	rating, err := h.customer.MovieRating(ctx, movieID)
	if err != nil {
		h.fail(c, err)
		return
	}

	ok(c, http.StatusOK, models.MovieDetailResponse{
		Movie:       movie,
		Cast:        cast,
		AvgRating:   rating.AvgRating,
		ReviewCount: rating.ReviewCount,
	})
}

// MovieShows lists the upcoming screenings for one title.
//
// language is deliberately absent: shows has no language column, so a
// language filter on a single movie's own screenings would be a guess.
func (h *Handler) MovieShows(c *gin.Context) {
	movieID, err := pathID(c, "id")
	if err != nil {
		h.fail(c, err)
		return
	}

	shows, err := h.customer.MovieShows(c.Request.Context(), movieID,
		strings.TrimSpace(c.Query("city")), showDate(c))
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusOK, map[string]any{"shows": shows})
}

// MovieReviews lists the public reviews for one title.
func (h *Handler) MovieReviews(c *gin.Context) {
	movieID, err := pathID(c, "id")
	if err != nil {
		h.fail(c, err)
		return
	}

	reviews, err := h.customer.MovieReviews(c.Request.Context(), movieID)
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusOK, map[string]any{"reviews": reviews})
}

// AddReview records a review for a title the caller has paid for.
//
// The user id comes from the verified token. Whether the review is allowed at
// all is decided by trg_review_requires_booking inside sp_add_review, so a
// rejected review surfaces here as the same error body as any other
// database-level rejection.
func (h *Handler) AddReview(c *gin.Context) {
	movieID, err := pathID(c, "id")
	if err != nil {
		h.fail(c, err)
		return
	}
	userID, err := UserID(c)
	if err != nil {
		h.fail(c, err)
		return
	}
	repo, err := h.customerRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}

	var body models.AddReviewRequest
	if err := decode(c, &body); err != nil {
		h.fail(c, err)
		return
	}

	reviewID, err := repo.AddReview(c.Request.Context(), userID, movieID, body.Rating, body.Comment)
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusCreated, map[string]any{"review_id": reviewID})
}

// optionalRating reads a numeric filter. A value outside the schema's
// 0..10 rating range is ignored rather than rejected, the way queryInt treats
// a page size it does not like.
func optionalRating(c *gin.Context, name string) *float64 {
	raw := strings.TrimSpace(c.Query(name))
	if raw == "" {
		return nil
	}
	value, err := strconv.ParseFloat(raw, 64)
	if err != nil || value < 0 || value > 10 {
		return nil
	}
	return &value
}

// showDate accepts only an ISO date, so a malformed ?date= becomes "no date
// filter" instead of a query that silently returns nothing.
func showDate(c *gin.Context) string {
	raw := strings.TrimSpace(c.Query("date"))
	if len(raw) != 10 {
		return ""
	}
	if raw[4] != '-' || raw[7] != '-' {
		return ""
	}
	if _, err := time.Parse("2006-01-02", raw); err != nil {
		return ""
	}
	return raw
}
