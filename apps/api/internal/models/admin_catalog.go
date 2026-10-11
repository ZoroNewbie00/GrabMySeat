package models

import "time"

// The admin catalogue DTOs mirror the editable columns of the catalogue tables,
// plus each row's primary key so a GET can be followed by a PUT. Money is Amount
// and nullable columns are pointers, because the driver returns NULL as nil and
// errors on a NULL sent to a plain value.

// AdminCity is one row of the cities table.
type AdminCity struct {
	CityID   int64  `json:"city_id"`
	Name     string `json:"name"`
	State    string `json:"state"`
	IsActive bool   `json:"is_active"`
}

// AdminTheatre is one row of the theatres table.
type AdminTheatre struct {
	TheatreID int64   `json:"theatre_id"`
	CityID    int64   `json:"city_id"`
	Name      string  `json:"name"`
	Address   *string `json:"address"`
	IsActive  bool    `json:"is_active"`
}

// AdminMovie is the editable core of a movies row. Genres, languages and cast
// live in their link tables and are not part of this DTO.
type AdminMovie struct {
	MovieID     int64    `json:"movie_id"`
	TmdbID      *int64   `json:"tmdb_id"`
	Title       string   `json:"title"`
	Overview    *string  `json:"overview"`
	Runtime     int      `json:"runtime"`
	ReleaseDate *string  `json:"release_date"`
	Rating      *float64 `json:"rating"`
	PosterPath  *string  `json:"poster_path"`
	Backdrop    *string  `json:"backdrop_path"`
	Certificate *string  `json:"certificate"`
	IsActive    bool     `json:"is_active"`
}

// AdminShow is one row of the shows table.
type AdminShow struct {
	ShowID       int64     `json:"show_id"`
	MovieID      int64     `json:"movie_id"`
	ScreenID     int64     `json:"screen_id"`
	ShowDatetime time.Time `json:"show_datetime"`
	DurationMin  int       `json:"duration_min"`
	BasePrice    Amount    `json:"base_price"`
	Status       string    `json:"status"`
}

// AdminPricingRule is one day_type/time_band multiplier row.
type AdminPricingRule struct {
	RuleID     int64  `json:"rule_id"`
	DayType    string `json:"day_type"`
	TimeBand   string `json:"time_band"`
	Multiplier Amount `json:"multiplier"`
}

// AdminCoupon is one row of the coupons table. UsedCount is returned but never
// editable: it belongs to the redemption ledger.
type AdminCoupon struct {
	CouponID      int64     `json:"coupon_id"`
	Code          string    `json:"code"`
	DiscountType  string    `json:"discount_type"`
	DiscountValue Amount    `json:"discount_value"`
	MinAmount     Amount    `json:"min_amount"`
	MaxUses       int       `json:"max_uses"`
	UsedCount     int       `json:"used_count"`
	ValidFrom     time.Time `json:"valid_from"`
	ValidTo       time.Time `json:"valid_to"`
	IsActive      bool      `json:"is_active"`
}

// AdminFoodItem is one row of the food_items table.
type AdminFoodItem struct {
	ItemID    int64  `json:"item_id"`
	Name      string `json:"name"`
	Category  string `json:"category"`
	Price     Amount `json:"price"`
	IsVeg     bool   `json:"is_veg"`
	Available bool   `json:"available"`
	IsActive  bool   `json:"is_active"`
}

// The request bodies for create and update. Every field maps to an editable
// column; the CHECK constraints do the validating that a UI checkbox cannot.

type CityBody struct {
	Name  string `json:"name" binding:"required,max=80"`
	State string `json:"state" binding:"required,max=80"`
}

type TheatreBody struct {
	CityID  int64   `json:"city_id" binding:"required,min=1"`
	Name    string  `json:"name" binding:"required,max=120"`
	Address *string `json:"address" binding:"omitempty,max=255"`
}

type MovieBody struct {
	TmdbID      *int64   `json:"tmdb_id"`
	Title       string   `json:"title" binding:"required,max=200"`
	Overview    *string  `json:"overview"`
	Runtime     int      `json:"runtime" binding:"required,min=1"`
	ReleaseDate *string  `json:"release_date" binding:"omitempty,datetime=2006-01-02"`
	Rating      *float64 `json:"rating" binding:"omitempty,min=0,max=10"`
	PosterPath  *string  `json:"poster_path" binding:"omitempty,max=255"`
	Backdrop    *string  `json:"backdrop_path" binding:"omitempty,max=255"`
	Certificate *string  `json:"certificate" binding:"omitempty,max=10"`
}

type ShowBody struct {
	MovieID      int64     `json:"movie_id" binding:"required,min=1"`
	ScreenID     int64     `json:"screen_id" binding:"required,min=1"`
	ShowDatetime time.Time `json:"show_datetime" binding:"required"`
	DurationMin  int       `json:"duration_min" binding:"required,min=1"`
	BasePrice    Amount    `json:"base_price" binding:"required,gt=0"`
}

type PricingRuleBody struct {
	DayType    string `json:"day_type" binding:"required,oneof=WEEKDAY WEEKEND HOLIDAY"`
	TimeBand   string `json:"time_band" binding:"required,oneof=MORNING AFTERNOON EVENING NIGHT"`
	Multiplier Amount `json:"multiplier" binding:"required,gt=0"`
}

type CouponBody struct {
	Code          string    `json:"code" binding:"required,max=20"`
	DiscountType  string    `json:"discount_type" binding:"required,oneof=FLAT PERCENT"`
	DiscountValue Amount    `json:"discount_value" binding:"required,gt=0"`
	MinAmount     Amount    `json:"min_amount" binding:"required,min=0"`
	MaxUses       int       `json:"max_uses" binding:"required,min=1"`
	ValidFrom     time.Time `json:"valid_from" binding:"required"`
	ValidTo       time.Time `json:"valid_to" binding:"required"`
}

type FoodBody struct {
	Name      string `json:"name" binding:"required,max=80"`
	Category  string `json:"category" binding:"required,oneof=COMBO SNACK BEVERAGE"`
	Price     Amount `json:"price" binding:"required,gt=0"`
	IsVeg     bool   `json:"is_veg"`
	Available bool   `json:"available"`
}