/**
 * Admin service — reports, audit log, integrity check, ticket scanner, show generation.
 *
 * Citations:
 *   backend/internal/handlers/router.go:registerAdmin — all /api/admin/* routes
 *   backend/internal/models/api.go — RevenueRow, AuditRow, IntegrityViolation, etc.
 */

import { request } from "../lib/http/client";

/**
 * Scan and validate an e-ticket at the cinema entrance.
 * Citation: backend/internal/handlers/admin.go:ScanTicket — POST /api/admin/tickets/scan
 * @param {string} ticketCode 32-char hex ticket code
 * @returns {Promise<{ valid: boolean, message: string, detail?: any }>}
 */
export async function scanTicket(ticketCode, options = {}) {
  return request("/admin/tickets/scan", {
    method: "POST",
    body: { ticket_code: ticketCode, force: Boolean(options.force) },
  });
}

/**
 * Check schema and database integrity constraints.
 * Citation: backend/internal/handlers/admin.go:Integrity — GET /api/admin/integrity
 * Returns empty array when database is 100% integral.
 * @returns {Promise<Array<{ subject_id: number, problem: string }>>}
 */
export async function checkIntegrity() {
  const res = await request("/admin/integrity");
  return Array.isArray(res.violations) ? res.violations : (Array.isArray(res) ? res : []);
}

/**
 * Get append-only audit trail logs.
 * Citation: backend/internal/handlers/admin.go:AuditLog — GET /api/admin/audit
 * @returns {Promise<Array<import('../models').AuditRow>>}
 */
export async function getAuditLog() {
  const res = await request("/admin/audit");
  return Array.isArray(res.entries) ? res.entries : (Array.isArray(res.logs) ? res.logs : []);
}

/**
 * Generate shows in bulk.
 * Citation: backend/internal/handlers/admin.go:GenerateShows — POST /api/admin/shows/generate
 * @param {{ movie_id: number, screen_id: number, start_date: string, end_date: string, times: string[], base_price: string }} data
 */
export async function generateShows(data) {
  return request("/admin/shows/generate", {
    method: "POST",
    body: data,
  });
}

/**
 * Generate daily revenue report.
 * Citation: backend/internal/handlers/admin.go:DailyRevenue — POST /api/admin/reports/revenue
 * @param {{ date: string }} [data]
 */
export async function getDailyRevenue(data = {}) {
  return request("/admin/reports/revenue", {
    method: "POST",
    body: data,
  });
}

/**
 * Get theatre revenue breakdown.
 * Citation: backend/internal/handlers/admin.go:TheatreRevenue — GET /api/admin/revenue/theatres
 */
export async function getTheatreRevenue() {
  const res = await request("/admin/revenue/theatres");
  const list = Array.isArray(res.theatres) ? res.theatres : (Array.isArray(res.rows) ? res.rows : []);
  return list.map((item) => ({
    ...item,
    revenue: typeof item.revenue === "string" && item.revenue.endsWith("=") ? atob(item.revenue) : item.revenue,
    revenue_month: typeof item.revenue_month === "string" && item.revenue_month.endsWith("=") ? atob(item.revenue_month) : item.revenue_month,
  }));
}

/**
 * Analytics: Top movies per city.
 * Citation: GET /api/admin/analytics/top-movies
 */
export async function getTopMovies() {
  const res = await request("/admin/analytics/top-movies");
  return Array.isArray(res.rows) ? res.rows : (Array.isArray(res) ? res : []);
}

/**
 * Analytics: Occupancy rate.
 * Citation: GET /api/admin/analytics/occupancy
 */
export async function getOccupancy() {
  const res = await request("/admin/analytics/occupancy");
  return Array.isArray(res.rows) ? res.rows : (Array.isArray(res) ? res : []);
}

/**
 * Analytics: Theatres beating city average occupancy.
 * Citation: GET /api/admin/analytics/occupancy/theatres
 */
export async function getAboveAverageTheatres() {
  const res = await request("/admin/analytics/occupancy/theatres");
  return Array.isArray(res.rows) ? res.rows : (Array.isArray(res) ? res : []);
}

/**
 * Analytics: Coupon usage and discounts given.
 * Citation: GET /api/admin/analytics/coupons
 */
export async function getCouponAnalytics() {
  const res = await request("/admin/analytics/coupons");
  return Array.isArray(res.rows) ? res.rows : (Array.isArray(res) ? res : []);
}

/**
 * Analytics: Food item popularity and order counts.
 * Citation: GET /api/admin/analytics/food
 */
export async function getFoodAnalytics() {
  const res = await request("/admin/analytics/food");
  return Array.isArray(res.rows) ? res.rows : (Array.isArray(res) ? res : []);
}

/**
 * Analytics: Refund summary and ratios.
 * Citation: GET /api/admin/analytics/refunds
 */
export async function getRefundAnalytics() {
  const res = await request("/admin/analytics/refunds");
  return Array.isArray(res.rows) ? res.rows : (Array.isArray(res) ? res : []);
}

/**
 * Analytics: Recent booking activity timeline.
 * Citation: GET /api/admin/activity
 */
export async function getActivityTimeline() {
  const res = await request("/admin/activity");
  return Array.isArray(res.entries) ? res.entries : (Array.isArray(res.rows) ? res.rows : []);
}

/**
 * Alerts: Movies without any scheduled shows.
 * Citation: GET /api/admin/alerts/no-shows
 */
export async function getMoviesWithoutShows() {
  const res = await request("/admin/alerts/no-shows");
  return Array.isArray(res.movies) ? res.movies : [];
}

/**
 * Customers who have never booked.
 * Citation: GET /api/admin/customers/inactive
 */
export async function getInactiveCustomers() {
  const res = await request("/admin/customers/inactive");
  return Array.isArray(res.customers) ? res.customers : (Array.isArray(res.rows) ? res.rows : []);
}

// ==========================================
// Admin Catalogue CRUD
// ==========================================

export async function listAdminCities() {
  const res = await request("/admin/cities");
  return Array.isArray(res.cities) ? res.cities : [];
}

export async function createAdminCity(data) {
  return request("/admin/cities", { method: "POST", body: data });
}

export async function updateAdminCity(id, data) {
  return request(`/admin/cities/${id}`, { method: "PUT", body: data });
}

export async function retireAdminCity(id) {
  return request(`/admin/cities/${id}`, { method: "DELETE" });
}

export async function listAdminTheatres() {
  const res = await request("/admin/theatres");
  return Array.isArray(res.theatres) ? res.theatres : [];
}

export async function createAdminTheatre(data) {
  return request("/admin/theatres", { method: "POST", body: data });
}

export async function updateAdminTheatre(id, data) {
  return request(`/admin/theatres/${id}`, { method: "PUT", body: data });
}

export async function retireAdminTheatre(id) {
  return request(`/admin/theatres/${id}`, { method: "DELETE" });
}

export async function listAdminMovies() {
  const res = await request("/admin/movies");
  return Array.isArray(res.movies) ? res.movies : [];
}

export async function createAdminMovie(data) {
  return request("/admin/movies", { method: "POST", body: data });
}

export async function updateAdminMovie(id, data) {
  return request(`/admin/movies/${id}`, { method: "PUT", body: data });
}

export async function retireAdminMovie(id) {
  return request(`/admin/movies/${id}`, { method: "DELETE" });
}

export async function listAdminShows() {
  const res = await request("/admin/shows");
  return Array.isArray(res.shows) ? res.shows : [];
}

export async function createAdminShow(data) {
  return request("/admin/shows", { method: "POST", body: data });
}

export async function updateAdminShow(id, data) {
  return request(`/admin/shows/${id}`, { method: "PUT", body: data });
}

export async function cancelAdminShow(id, reason = "Cancelled by admin") {
  return request(`/admin/shows/${id}`, { method: "DELETE", body: { reason } });
}

export async function listAdminCoupons() {
  const res = await request("/admin/coupons");
  return Array.isArray(res.coupons) ? res.coupons : [];
}

export async function createAdminCoupon(data) {
  return request("/admin/coupons", { method: "POST", body: data });
}

export async function updateAdminCoupon(id, data) {
  return request(`/admin/coupons/${id}`, { method: "PUT", body: data });
}

export async function retireAdminCoupon(id) {
  return request(`/admin/coupons/${id}`, { method: "DELETE" });
}

export async function listAdminFood() {
  const res = await request("/admin/food");
  return Array.isArray(res.food) ? res.food : [];
}

export async function createAdminFood(data) {
  return request("/admin/food", { method: "POST", body: data });
}

export async function updateAdminFood(id, data) {
  return request(`/admin/food/${id}`, { method: "PUT", body: data });
}

export async function retireAdminFood(id) {
  return request(`/admin/food/${id}`, { method: "DELETE" });
}
