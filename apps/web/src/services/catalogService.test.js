import { movieDetail, moviePageData, movieShows } from "./catalogService";
import { request } from "../lib/http/client";

jest.mock("../lib/http/client", () => ({
  request: jest.fn(),
}));

describe("catalogService.movieDetail", () => {
  test("uses the flattened movie detail response returned by the API", async () => {
    request.mockResolvedValue({
      movie_id: 42,
      title: "Database Movie",
      cast: [{ name: "Actor", role: "Lead", billing_order: 1 }],
      avg_rating: 8.5,
      review_count: 3,
    });

    await expect(movieDetail(42)).resolves.toMatchObject({
      movie_id: 42,
      title: "Database Movie",
      cast: [{ name: "Actor", role: "Lead", billing_order: 1 }],
      avg_rating: 8.5,
      review_count: 3,
    });
  });

  test("falls back to demo showtimes when the showtimes endpoint is unavailable", async () => {
    request.mockRejectedValue(new Error("showtimes unavailable"));

    await expect(movieShows(42)).resolves.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          movie_id: 42,
          theatre_name: expect.any(String),
        }),
      ])
    );
  });

  describe("catalogService.moviePageData", () => {
    test("uses fallback showtimes when the showtimes endpoint is temporarily unavailable", async () => {
      request.mockImplementation((path) => {
        if (path.endsWith("/shows")) {
          return Promise.reject(new Error("showtimes unavailable"));
        }
        if (path.endsWith("/reviews")) {
          return Promise.resolve({ reviews: [] });
        }
        return Promise.resolve({
          movie_id: 42,
          title: "Database Movie",
        });
      });

      await expect(moviePageData(42)).resolves.toMatchObject({
        movie: { movie_id: 42, title: "Database Movie" },
        shows: expect.arrayContaining([
          expect.objectContaining({ movie_id: 42 }),
        ]),
        reviews: [],
        degraded: { shows: false, reviews: false },
      });
    });
  });
});
