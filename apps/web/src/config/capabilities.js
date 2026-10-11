/**
 * Feature-gate map keyed to routes confirmed in backend/internal/handlers/router.go.
 *
 * A feature is ENABLED only if the corresponding backend route exists.
 * UI nav entries and route components check this map to hide unimplemented features
 * rather than showing a broken screen or fabricating a mock endpoint.
 *
 * Citation: backend/internal/handlers/router.go:registerPublic, registerCustomer, registerAdmin.
 */

export const capabilities = Object.freeze({
  // Public catalogue
  cities: true,
  movies: true,
  movieDetail: true,
  movieShows: true,
  movieReviews: true,
  shows: true,
  showDetail: true,
  seatMap: true,
  seatStream: true,
  seatStreamStats: true,
  food: true,

  // Auth
  login: true,
  register: true,
  refresh: true,
  logout: true,
  me: true,

  // Customer
  lockSeats: true,
  releaseLock: true,
  bookings: true,
  pendingBooking: true,
  bookingDetail: true,
  confirmBooking: true,
  cancelBooking: true,
  refundPreview: true,
  addFood: true,
  addReview: true,
  joinWaitlist: true,
  myWaitlist: true,
  leaveWaitlist: true,
  notifications: true,
  markNotificationRead: true,

  // Admin
  generateShows: true,
  dailyRevenue: true,
  integrity: true,
  auditLog: true,
  theatreRevenue: true,
  scanTicket: true,
  topMovies: true,
  occupancy: true,
  aboveAverageTheatres: true,
  couponUsage: true,
  foodPopularity: true,
  refundSummary: true,
  activity: true,
  moviesWithoutShows: true,
  inactiveCustomers: true,

  // Newly implemented or enabled capabilities:
  adminMovieCrud: true,
  adminTheatreCrud: true,
  adminScreenCrud: false, // Physical screens defined in layout migration
  adminSeatCrud: false,   // Physical seats defined in layout migration
  adminShowCrud: true,
  adminPricingCrud: true,
  adminCouponCrud: true,
  adminFoodCrud: true,
  couponValidate: true,
  passwordReset: true,
  passwordChange: true,
  googleOAuth: true,
  appleOAuth: true,
  razorpay: true,
  tmdbApi: true,
  opencageGeocode: true,
  sqlInspector: true,
  loyaltyLedger: true,
  surgePricing: true,
  dailySummary: true,
  auditVerification: true,
  showReminders: true,
  seatBlocking: true,
  totp2FA: true,
  sessionManager: true,
  paymentWebhook: true,
});
