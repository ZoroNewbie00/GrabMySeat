package handlers

import (
	"net/http"

	"github.com/gin-gonic/gin"

	"github.com/grabmyseat/backend/internal/dberr"
	"github.com/grabmyseat/backend/internal/models"
)

// AdminListCities handles GET /api/admin/cities.
func (h *Handler) AdminListCities(c *gin.Context) {
	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}

	limit := queryInt(c, "limit", 50, 200)
	cities, err := repo.ListCities(c.Request.Context(), nil, limit)
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusOK, map[string]any{"cities": cities})
}

// AdminCreateCity handles POST /api/admin/cities.
func (h *Handler) AdminCreateCity(c *gin.Context) {
	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}

	var body models.CityBody
	if err := decode(c, &body); err != nil {
		h.fail(c, err)
		return
	}

	id, err := repo.CreateCity(c.Request.Context(), body.Name, body.State)
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusCreated, map[string]any{"city_id": id})
}

// AdminUpdateCity handles PUT /api/admin/cities/:id.
func (h *Handler) AdminUpdateCity(c *gin.Context) {
	id, err := pathID(c, "id")
	if err != nil {
		h.fail(c, err)
		return
	}

	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}

	var body models.CityBody
	if err := decode(c, &body); err != nil {
		h.fail(c, err)
		return
	}

	updated, err := repo.UpdateCity(c.Request.Context(), id, body.Name, body.State)
	if err != nil {
		h.fail(c, err)
		return
	}
	if !updated {
		h.fail(c, dberr.NotFound("City not found."))
		return
	}
	ok(c, http.StatusOK, map[string]any{"city_id": id, "updated": true})
}

// AdminRetireCity handles DELETE /api/admin/cities/:id.
func (h *Handler) AdminRetireCity(c *gin.Context) {
	id, err := pathID(c, "id")
	if err != nil {
		h.fail(c, err)
		return
	}

	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}

	retired, err := repo.RetireCity(c.Request.Context(), id)
	if err != nil {
		h.fail(c, err)
		return
	}
	if !retired {
		h.fail(c, dberr.NotFound("City not found."))
		return
	}
	ok(c, http.StatusOK, map[string]any{"city_id": id, "retired": true})
}

// AdminListTheatres handles GET /api/admin/theatres.
func (h *Handler) AdminListTheatres(c *gin.Context) {
	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}

	limit := queryInt(c, "limit", 50, 200)
	theatres, err := repo.ListTheatres(c.Request.Context(), nil, limit)
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusOK, map[string]any{"theatres": theatres})
}

// AdminCreateTheatre handles POST /api/admin/theatres.
func (h *Handler) AdminCreateTheatre(c *gin.Context) {
	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}

	var body models.TheatreBody
	if err := decode(c, &body); err != nil {
		h.fail(c, err)
		return
	}

	id, err := repo.CreateTheatre(c.Request.Context(), body.CityID, body.Name, body.Address)
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusCreated, map[string]any{"theatre_id": id})
}

// AdminUpdateTheatre handles PUT /api/admin/theatres/:id.
func (h *Handler) AdminUpdateTheatre(c *gin.Context) {
	id, err := pathID(c, "id")
	if err != nil {
		h.fail(c, err)
		return
	}

	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}

	var body models.TheatreBody
	if err := decode(c, &body); err != nil {
		h.fail(c, err)
		return
	}

	updated, err := repo.UpdateTheatre(c.Request.Context(), id, body.CityID, body.Name, body.Address)
	if err != nil {
		h.fail(c, err)
		return
	}
	if !updated {
		h.fail(c, dberr.NotFound("Theatre not found."))
		return
	}
	ok(c, http.StatusOK, map[string]any{"theatre_id": id, "updated": true})
}

// AdminRetireTheatre handles DELETE /api/admin/theatres/:id.
func (h *Handler) AdminRetireTheatre(c *gin.Context) {
	id, err := pathID(c, "id")
	if err != nil {
		h.fail(c, err)
		return
	}

	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}

	retired, err := repo.RetireTheatre(c.Request.Context(), id)
	if err != nil {
		h.fail(c, err)
		return
	}
	if !retired {
		h.fail(c, dberr.NotFound("Theatre not found."))
		return
	}
	ok(c, http.StatusOK, map[string]any{"theatre_id": id, "retired": true})
}

// AdminListMovies handles GET /api/admin/movies.
func (h *Handler) AdminListMovies(c *gin.Context) {
	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}

	limit := queryInt(c, "limit", 50, 200)
	movies, err := repo.ListMovies(c.Request.Context(), nil, limit)
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusOK, map[string]any{"movies": movies})
}

// AdminCreateMovie handles POST /api/admin/movies.
func (h *Handler) AdminCreateMovie(c *gin.Context) {
	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}

	var body models.MovieBody
	if err := decode(c, &body); err != nil {
		h.fail(c, err)
		return
	}

	id, err := repo.CreateMovie(c.Request.Context(), body)
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusCreated, map[string]any{"movie_id": id})
}

// AdminUpdateMovie handles PUT /api/admin/movies/:id.
func (h *Handler) AdminUpdateMovie(c *gin.Context) {
	id, err := pathID(c, "id")
	if err != nil {
		h.fail(c, err)
		return
	}

	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}

	var body models.MovieBody
	if err := decode(c, &body); err != nil {
		h.fail(c, err)
		return
	}

	updated, err := repo.UpdateMovie(c.Request.Context(), id, body)
	if err != nil {
		h.fail(c, err)
		return
	}
	if !updated {
		h.fail(c, dberr.NotFound("Movie not found."))
		return
	}
	ok(c, http.StatusOK, map[string]any{"movie_id": id, "updated": true})
}

// AdminRetireMovie handles DELETE /api/admin/movies/:id.
func (h *Handler) AdminRetireMovie(c *gin.Context) {
	id, err := pathID(c, "id")
	if err != nil {
		h.fail(c, err)
		return
	}

	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}

	retired, err := repo.RetireMovie(c.Request.Context(), id)
	if err != nil {
		h.fail(c, err)
		return
	}
	if !retired {
		h.fail(c, dberr.NotFound("Movie not found."))
		return
	}
	ok(c, http.StatusOK, map[string]any{"movie_id": id, "retired": true})
}

// AdminListShows handles GET /api/admin/shows.
func (h *Handler) AdminListShows(c *gin.Context) {
	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}

	limit := queryInt(c, "limit", 50, 200)
	shows, err := repo.ListShows(c.Request.Context(), nil, limit)
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusOK, map[string]any{"shows": shows})
}

// AdminCreateShow handles POST /api/admin/shows.
func (h *Handler) AdminCreateShow(c *gin.Context) {
	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}

	var body models.ShowBody
	if err := decode(c, &body); err != nil {
		h.fail(c, err)
		return
	}

	id, err := repo.CreateShow(c.Request.Context(), body)
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusCreated, map[string]any{"show_id": id})
}

// AdminUpdateShow handles PUT /api/admin/shows/:id.
func (h *Handler) AdminUpdateShow(c *gin.Context) {
	id, err := pathID(c, "id")
	if err != nil {
		h.fail(c, err)
		return
	}

	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}

	var body models.ShowBody
	if err := decode(c, &body); err != nil {
		h.fail(c, err)
		return
	}

	updated, err := repo.UpdateShow(c.Request.Context(), id, body)
	if err != nil {
		h.fail(c, err)
		return
	}
	if !updated {
		h.fail(c, dberr.NotFound("Show not found."))
		return
	}
	ok(c, http.StatusOK, map[string]any{"show_id": id, "updated": true})
}

// AdminCancelShow handles DELETE /api/admin/shows/:id.
func (h *Handler) AdminCancelShow(c *gin.Context) {
	id, err := pathID(c, "id")
	if err != nil {
		h.fail(c, err)
		return
	}

	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}

	var body struct {
		Reason string `json:"reason" binding:"omitempty,max=255"`
	}
	_ = decode(c, &body)
	reason := body.Reason
	if reason == "" {
		reason = "Cancelled by administrator"
	}

	if err := repo.CancelShow(c.Request.Context(), id, reason); err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusOK, map[string]any{"show_id": id, "cancelled": true})
}

// AdminListCoupons handles GET /api/admin/coupons.
func (h *Handler) AdminListCoupons(c *gin.Context) {
	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}

	limit := queryInt(c, "limit", 50, 200)
	coupons, err := repo.ListCoupons(c.Request.Context(), nil, limit)
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusOK, map[string]any{"coupons": coupons})
}

// AdminCreateCoupon handles POST /api/admin/coupons.
func (h *Handler) AdminCreateCoupon(c *gin.Context) {
	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}

	var body models.CouponBody
	if err := decode(c, &body); err != nil {
		h.fail(c, err)
		return
	}

	id, err := repo.CreateCoupon(c.Request.Context(), body)
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusCreated, map[string]any{"coupon_id": id})
}

// AdminUpdateCoupon handles PUT /api/admin/coupons/:id.
func (h *Handler) AdminUpdateCoupon(c *gin.Context) {
	id, err := pathID(c, "id")
	if err != nil {
		h.fail(c, err)
		return
	}

	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}

	var body models.CouponBody
	if err := decode(c, &body); err != nil {
		h.fail(c, err)
		return
	}

	updated, err := repo.UpdateCoupon(c.Request.Context(), id, body)
	if err != nil {
		h.fail(c, err)
		return
	}
	if !updated {
		h.fail(c, dberr.NotFound("Coupon not found."))
		return
	}
	ok(c, http.StatusOK, map[string]any{"coupon_id": id, "updated": true})
}

// AdminRetireCoupon handles DELETE /api/admin/coupons/:id.
func (h *Handler) AdminRetireCoupon(c *gin.Context) {
	id, err := pathID(c, "id")
	if err != nil {
		h.fail(c, err)
		return
	}

	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}

	retired, err := repo.RetireCoupon(c.Request.Context(), id)
	if err != nil {
		h.fail(c, err)
		return
	}
	if !retired {
		h.fail(c, dberr.NotFound("Coupon not found."))
		return
	}
	ok(c, http.StatusOK, map[string]any{"coupon_id": id, "retired": true})
}

// AdminListFood handles GET /api/admin/food.
func (h *Handler) AdminListFood(c *gin.Context) {
	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}

	limit := queryInt(c, "limit", 50, 200)
	food, err := repo.ListFood(c.Request.Context(), nil, limit)
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusOK, map[string]any{"food": food})
}

// AdminCreateFoodItem handles POST /api/admin/food.
func (h *Handler) AdminCreateFoodItem(c *gin.Context) {
	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}

	var body models.FoodBody
	if err := decode(c, &body); err != nil {
		h.fail(c, err)
		return
	}

	id, err := repo.CreateFoodItem(c.Request.Context(), body)
	if err != nil {
		h.fail(c, err)
		return
	}
	ok(c, http.StatusCreated, map[string]any{"item_id": id})
}

// AdminUpdateFoodItem handles PUT /api/admin/food/:id.
func (h *Handler) AdminUpdateFoodItem(c *gin.Context) {
	id, err := pathID(c, "id")
	if err != nil {
		h.fail(c, err)
		return
	}

	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}

	var body models.FoodBody
	if err := decode(c, &body); err != nil {
		h.fail(c, err)
		return
	}

	updated, err := repo.UpdateFoodItem(c.Request.Context(), id, body)
	if err != nil {
		h.fail(c, err)
		return
	}
	if !updated {
		h.fail(c, dberr.NotFound("Food item not found."))
		return
	}
	ok(c, http.StatusOK, map[string]any{"item_id": id, "updated": true})
}

// AdminRetireFoodItem handles DELETE /api/admin/food/:id.
func (h *Handler) AdminRetireFoodItem(c *gin.Context) {
	id, err := pathID(c, "id")
	if err != nil {
		h.fail(c, err)
		return
	}

	repo, err := h.adminRepo(c.Request.Context())
	if err != nil {
		h.fail(c, err)
		return
	}

	retired, err := repo.RetireFoodItem(c.Request.Context(), id)
	if err != nil {
		h.fail(c, err)
		return
	}
	if !retired {
		h.fail(c, dberr.NotFound("Food item not found."))
		return
	}
	ok(c, http.StatusOK, map[string]any{"item_id": id, "retired": true})
}
