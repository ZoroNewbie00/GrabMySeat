import { getRelatedMovies } from "./recommendations";

describe("getRelatedMovies", () => {
  const movies = [
    { movie_id: 1, title: "Current", genres: "Action, Drama", languages: "Hindi", rating: 8.5 },
    { movie_id: 2, title: "Closest", genres: "Action, Drama", languages: "Hindi", rating: 8.2 },
    { movie_id: 3, title: "Same language", genres: "Comedy", languages: "Hindi", rating: 7.9 },
    { movie_id: 4, title: "Unrelated", genres: "Documentary", languages: "French", rating: 6.1 },
  ];

  it("ranks related titles first and excludes the current movie", () => {
    expect(getRelatedMovies(movies, movies[0], 3).map((movie) => movie.movie_id)).toEqual([2, 3, 4]);
  });

  it("returns an empty list for missing input", () => {
    expect(getRelatedMovies([], null)).toEqual([]);
  });
});
