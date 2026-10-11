import { resolveEnvironment } from "./env";

test("uses same-origin API defaults and caps seat selection", () => {
  expect(resolveEnvironment({})).toEqual({
    apiBase: "/api",
    maxSeats: 10,
    seatPollMs: 5000,
    debugHttp: false,
    googleClientId: "",
    razorpayKey: "",
    tmdbApiKey: "",
  });
});

test("rejects malformed values and caps configured seats", () => {
  expect(resolveEnvironment({ REACT_APP_MAX_SEATS: "99" }).maxSeats).toBe(10);
  expect(() => resolveEnvironment({ REACT_APP_SEAT_POLL_MS: "no" })).toThrow("REACT_APP_SEAT_POLL_MS");
});
