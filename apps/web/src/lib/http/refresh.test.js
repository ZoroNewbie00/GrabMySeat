import {
  request,
  setAccessToken,
  getAccessToken,
  setSessionExpiredHandler,
} from "./client";

describe("HTTP client interceptor refresh & retry", () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    setAccessToken(null);
    setSessionExpiredHandler(null);
    jest.clearAllMocks();
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  test("single-flight refresh: N concurrent 401s trigger exactly one POST /auth/refresh", async () => {
    let refreshCalls = 0;
    let moviesCalls = 0;

    global.fetch = jest.fn().mockImplementation((url) => {
      if (url.endsWith("/auth/refresh")) {
        refreshCalls++;
        return Promise.resolve({
          ok: true,
          status: 200,
          headers: new Headers({ "Content-Type": "application/json" }),
          json: () => Promise.resolve({ access_token: "new-valid-token-123" }),
        });
      }

      if (url.includes("/bookings")) {
        moviesCalls++;
        // First 2 calls return 401
        if (moviesCalls <= 2) {
          return Promise.resolve({
            ok: false,
            status: 401,
            headers: new Headers({ "Content-Type": "application/json" }),
            json: () =>
              Promise.resolve({ error: "Token expired", code: "UNAUTHORIZED" }),
          });
        }
        // Replayed calls succeed
        return Promise.resolve({
          ok: true,
          status: 200,
          headers: new Headers({ "Content-Type": "application/json" }),
          json: () => Promise.resolve({ bookings: [] }),
        });
      }

      return Promise.reject(new Error(`Unhandled URL: ${url}`));
    });

    setAccessToken("stale-token");

    // Use distinct cache keys so both requests reach the refresh path rather
    // than being coalesced as one identical GET.
    const [res1, res2] = await Promise.all([
      request("/bookings?request=1"),
      request("/bookings?request=2"),
    ]);

    // Exactly one refresh call must have occurred
    expect(refreshCalls).toBe(1);
    // Access token updated in memory
    expect(getAccessToken()).toBe("new-valid-token-123");
    expect(res1).toEqual({ bookings: [] });
    expect(res2).toEqual({ bookings: [] });
  });

  test("auth routes (e.g. /auth/login) never trigger refresh on 401", async () => {
    let refreshCalls = 0;

    global.fetch = jest.fn().mockImplementation((url) => {
      if (url.endsWith("/auth/refresh")) {
        refreshCalls++;
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({ access_token: "abc" }),
        });
      }

      if (url.endsWith("/auth/login")) {
        return Promise.resolve({
          ok: false,
          status: 401,
          headers: new Headers({ "Content-Type": "application/json" }),
          json: () =>
            Promise.resolve({
              error: "Invalid email or password",
              code: "UNAUTHORIZED",
            }),
        });
      }

      return Promise.reject(new Error(`Unhandled URL: ${url}`));
    });

    await expect(request("/auth/login", { method: "POST" })).rejects.toMatchObject({
      status: 401,
      code: "UNAUTHORIZED",
    });

    // Refresh must NOT be triggered
    expect(refreshCalls).toBe(0);
  });

  test("failed refresh triggers onSessionExpired callback and clears access token", async () => {
    let sessionExpiredFired = false;
    setSessionExpiredHandler(() => {
      sessionExpiredFired = true;
    });

    global.fetch = jest.fn().mockImplementation((url) => {
      if (url.endsWith("/auth/refresh")) {
        return Promise.resolve({
          ok: false,
          status: 401,
          headers: new Headers({ "Content-Type": "application/json" }),
          json: () =>
            Promise.resolve({
              error: "Refresh token revoked",
              code: "UNAUTHORIZED",
            }),
        });
      }

      if (url.endsWith("/bookings")) {
        return Promise.resolve({
          ok: false,
          status: 401,
          headers: new Headers({ "Content-Type": "application/json" }),
          json: () =>
            Promise.resolve({ error: "Token expired", code: "UNAUTHORIZED" }),
        });
      }

      return Promise.reject(new Error(`Unhandled URL: ${url}`));
    });

    setAccessToken("expired-token");

    await expect(request("/bookings")).rejects.toMatchObject({
      status: 401,
    });

    expect(sessionExpiredFired).toBe(true);
    expect(getAccessToken()).toBeNull();
  });
});
