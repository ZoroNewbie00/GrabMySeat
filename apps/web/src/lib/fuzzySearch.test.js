import { fuzzySearchMovies, evaluateMovieMatch } from "./fuzzySearch";

const MOCK_MOVIES = [
  {
    movie_id: 1,
    title: "Inception",
    genres: "Action, Sci-Fi",
    cast: [{ name: "Leonardo DiCaprio" }, { name: "Cillian Murphy" }],
    rating: 8.8,
  },
  {
    movie_id: 2,
    title: "Interstellar",
    genres: "Adventure, Drama, Sci-Fi",
    cast: [{ name: "Matthew McConaughey" }, { name: "Anne Hathaway" }],
    rating: 8.7,
  },
  {
    movie_id: 3,
    title: "The Dark Knight",
    genres: "Action, Crime, Drama",
    cast: [{ name: "Christian Bale" }, { name: "Heath Ledger" }],
    rating: 9.0,
  },
  {
    movie_id: 4,
    title: "Oppenheimer",
    genres: "Biography, Drama",
    cast: [{ name: "Cillian Murphy" }, { name: "Emily Blunt" }],
    rating: 8.9,
  },
  {
    movie_id: 5,
    title: "RRR",
    genres: "Action, Drama",
    cast: [{ name: "N.T. Rama Rao Jr." }, { name: "Ram Charan" }],
    rating: 7.8,
  },
  {
    movie_id: 6,
    title: "KGF: Chapter 2",
    genres: "Action, Crime, Drama",
    cast: [{ name: "Yash" }, { name: "Sanjay Dutt" }],
    rating: 8.2,
  },
  {
    movie_id: 7,
    title: "Spider-Man: Across the Spider-Verse",
    genres: "Animation, Action, Adventure",
    cast: [{ name: "Shameik Moore" }, { name: "Hailee Steinfeld" }],
    rating: 8.6,
  },
  {
    movie_id: 8,
    title: "Barbie",
    genres: "Comedy",
    cast: [{ name: "Margot Robbie" }, { name: "Ryan Gosling" }],
    rating: 7.0,
  },
];

describe("Precise Search & Typo Engine", () => {
  test("Query 'ba' returns ONLY Barbie, never RRR, KGF, or Spider-Man", () => {
    const results = fuzzySearchMovies("ba", MOCK_MOVIES);
    const titles = results.map((m) => m.title);
    expect(titles).toContain("Barbie");
    expect(titles).not.toContain("RRR");
    expect(titles).not.toContain("KGF: Chapter 2");
    expect(titles).not.toContain("Spider-Man: Across the Spider-Verse");
    expect(titles).not.toContain("Inception");
    expect(results.length).toBe(1);
  });

  test("Query 'bar' returns ONLY Barbie", () => {
    const results = fuzzySearchMovies("bar", MOCK_MOVIES);
    const titles = results.map((m) => m.title);
    expect(titles).toEqual(["Barbie"]);
  });

  test("Query 'barbie' returns ONLY Barbie", () => {
    const results = fuzzySearchMovies("barbie", MOCK_MOVIES);
    const titles = results.map((m) => m.title);
    expect(titles).toEqual(["Barbie"]);
  });

  test("Query 'incep' returns ONLY Inception (not Interstellar or Parasite)", () => {
    const results = fuzzySearchMovies("incep", MOCK_MOVIES);
    const titles = results.map((m) => m.title);
    expect(titles).toEqual(["Inception"]);
  });

  test("Query 'tdk' matches The Dark Knight by acronym", () => {
    const results = fuzzySearchMovies("tdk", MOCK_MOVIES);
    const titles = results.map((m) => m.title);
    expect(titles).toEqual(["The Dark Knight"]);
  });

  test("Query 'rrr' matches RRR", () => {
    const results = fuzzySearchMovies("rrr", MOCK_MOVIES);
    const titles = results.map((m) => m.title);
    expect(titles).toEqual(["RRR"]);
  });

  test("Typo query 'barbi' (missing e) matches Barbie", () => {
    const results = fuzzySearchMovies("barbi", MOCK_MOVIES);
    const titles = results.map((m) => m.title);
    expect(titles).toContain("Barbie");
    expect(titles).not.toContain("RRR");
  });

  test("Typo query 'drak' (transposed) matches The Dark Knight", () => {
    const results = fuzzySearchMovies("drak", MOCK_MOVIES);
    const titles = results.map((m) => m.title);
    expect(titles).toContain("The Dark Knight");
  });

  test("Cast search 'cillian' matches movies with Cillian Murphy (Inception & Oppenheimer)", () => {
    const results = fuzzySearchMovies("cillian", MOCK_MOVIES);
    const titles = results.map((m) => m.title);
    expect(titles).toContain("Inception");
    expect(titles).toContain("Oppenheimer");
    expect(titles).not.toContain("Barbie");
  });
});
