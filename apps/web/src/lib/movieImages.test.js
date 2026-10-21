import { getPosterUrl } from "./movieImages";

test("uses the canonical RRR poster when catalogue data has a mismatched path", () => {
  expect(getPosterUrl("RRR", "/wrong-rrr-poster.jpg")).toBe(
    "https://image.tmdb.org/t/p/w500/ndRs5lADYm0PeVjuOxaMcInY0o2.jpg"
  );
});
