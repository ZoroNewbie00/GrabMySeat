import { request } from "./client";

describe("HTTP client request coalescing", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  test("shares one in-flight GET between concurrent callers", async () => {
    let resolveFetch;
    const response = {
      status: 200,
      ok: true,
      headers: { get: () => null },
      json: () => Promise.resolve({ movies: [] }),
    };

    jest.spyOn(global, "fetch").mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveFetch = () => resolve(response);
        })
    );

    const first = request("/movies");
    const second = request("/movies");

    expect(global.fetch).toHaveBeenCalledTimes(1);

    resolveFetch();
    await expect(Promise.all([first, second])).resolves.toEqual([
      { movies: [] },
      { movies: [] },
    ]);
  });

  test("includes credentials so the HttpOnly refresh cookie persists", async () => {
    const response = {
      status: 200,
      ok: true,
      headers: { get: () => null },
      json: () => Promise.resolve({ status: "ok" }),
    };
    jest.spyOn(global, "fetch").mockResolvedValue(response);

    await request("/auth/refresh", { method: "POST" });

    expect(global.fetch).toHaveBeenCalledWith(
      "/api/auth/refresh",
      expect.objectContaining({ credentials: "include" })
    );
  });
});
