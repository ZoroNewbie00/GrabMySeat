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

test("resolves API URLs from REACT_APP_API_URL, NEXT_PUBLIC_API_URL, and VITE_API_URL", () => {
  expect(resolveEnvironment({ REACT_APP_API_URL: "https://api.grabmyseat.com" }).apiBase).toBe("https://api.grabmyseat.com/api");
  expect(resolveEnvironment({ NEXT_PUBLIC_API_URL: "https://api.grabmyseat.com/api" }).apiBase).toBe("https://api.grabmyseat.com/api");
  expect(resolveEnvironment({ VITE_API_URL: "http://localhost:8080" }).apiBase).toBe("http://localhost:8080/api");
  expect(resolveEnvironment({ REACT_APP_API_BASE: "/custom/api" }).apiBase).toBe("/custom/api");
});
