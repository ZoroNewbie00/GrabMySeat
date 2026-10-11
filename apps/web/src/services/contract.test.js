import fs from "fs";
import path from "path";

describe("Backend route contract validation", () => {
  const candidates = [
    path.resolve(__dirname, "../../../../apps/api/internal/handlers/router.go"),
    path.resolve(__dirname, "../../../api/internal/handlers/router.go"),
    path.resolve(__dirname, "../../../../backend/internal/handlers/router.go"),
    path.resolve(process.cwd(), "../api/internal/handlers/router.go"),
    path.resolve(process.cwd(), "apps/api/internal/handlers/router.go"),
  ];

  test("router.go exists and contains all expected route registrations", () => {
    const resolvedPath = candidates.find((p) => fs.existsSync(p));
    expect(Boolean(resolvedPath)).toBe(true);
    const routerSource = fs.readFileSync(resolvedPath, "utf-8");

    // All endpoint path literals registered in router.go
    const requiredEndpoints = [
      "/healthz",
      "/readyz",
      "/login",
      "/register",
      "/refresh",
      "/logout",
      "/me",
      "/cities",
      "/movies",
      "/movies/:id",
      "/movies/:id/shows",
      "/movies/:id/reviews",
      "/shows",
      "/shows/:id",
      "/shows/:id/seats",
      "/stream",
      "/stream/stats",
      "/food",
      "/shows/:id/lock",
      "/holds/:bookingID",
      "/bookings",
      "/bookings/pending",
      "/bookings/:bookingID",
      "/bookings/:bookingID/confirm",
      "/bookings/:bookingID/cancel",
      "/bookings/:bookingID/refund-preview",
      "/bookings/:bookingID/food",
      "/shows/generate",
      "/reports/revenue",
      "/integrity",
      "/audit",
      "/revenue/theatres",
      "/tickets/scan",
      "/analytics/top-movies",
      "/analytics/occupancy",
    ];

    for (const endpoint of requiredEndpoints) {
      expect(routerSource).toContain(endpoint);
    }
  });
});
