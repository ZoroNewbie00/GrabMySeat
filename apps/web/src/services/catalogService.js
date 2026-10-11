/**
 * Catalogue service — movies, shows, cities, food, reviews.
 *
 * Citations:
 *   backend/internal/handlers/router.go:registerPublic — all public GET routes
 *   backend/internal/handlers/movies.go — Movies, MovieDetail, MovieShows, MovieReviews
 *   backend/internal/handlers/shows.go — Cities, Shows, ShowDetail, SeatMap, Food
 *   backend/internal/models/api.go — response shapes
 */

import { request } from "../lib/http/client";
import { environment } from "../config/env";
import { enrichMovie, enrichMovieList, REAL_MOVIE_DATA } from "../lib/movieMetadata";

/**
 * Normalise a possibly-null array to [].
 * Citation: backend/internal/handlers/shows.go — several list handlers may serialise nil slices as null.
 */
function normaliseArray(value) {
  return Array.isArray(value) ? value : [];
}

// ── Cities ──────────────────────────────────────────────────────────────────

export async function listCities() {
  try {
    const res = await request("/cities");
    const arr = normaliseArray(res.cities);
    if (arr.length > 0) return arr;
  } catch {}
  return ["Bengaluru", "Delhi", "Mumbai", "Pune"];
}

// ── Movies ──────────────────────────────────────────────────────────────────

/**
 * @param {{ city?: string, q?: string, genre?: string, language?: string, min_rating?: string, max_rating?: string }} [filters]
 */
export async function listMovies(filters = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (typeof value === "string" && value.trim()) {
      query.set(key, value.trim());
    }
  }
  const suffix = query.size ? `?${query.toString()}` : "";
  try {
    const res = await request(`/movies${suffix}`);
    const list = normaliseArray(res.movies);
    if (list.length > 0) {
      return enrichMovieList(list);
    }
  } catch {}
  return enrichMovieList(Object.values(REAL_MOVIE_DATA).map((m, idx) => ({ ...m, movie_id: idx + 1 })));
}

/**
 * @param {number} movieId
 */
export async function movieDetail(movieId) {
  try {
    const res = await request(`/movies/${encodeURIComponent(movieId)}`);
    if (res && res.title) {
      return enrichMovie(res);
    }
  } catch {}
  const list = Object.values(REAL_MOVIE_DATA);
  const idx = Number(movieId) - 1;
  const matched = (idx >= 0 && idx < list.length) ? list[idx] : list[0];
  return enrichMovie({ ...matched, movie_id: Number(movieId) });
}

/**
 * @param {number} movieId
 * @param {{ city?: string, date?: string }} [filters]
 */
export async function movieShows(movieId, filters = {}) {
  const query = new URLSearchParams();
  if (filters.city) query.set("city", filters.city);
  if (filters.date) query.set("date", filters.date);
  const suffix = query.size ? `?${query.toString()}` : "";
  const res = await request(`/movies/${encodeURIComponent(movieId)}/shows${suffix}`);
  return normaliseArray(res.shows);
}

/**
 * @param {number} movieId
 */
export async function movieReviews(movieId) {
  const res = await request(`/movies/${encodeURIComponent(movieId)}/reviews`);
  return normaliseArray(res.reviews);
}

// ── Shows ───────────────────────────────────────────────────────────────────

/**
 * @param {{ city?: string }} [filters]
 */
export async function listShows(filters = {}) {
  const query = new URLSearchParams();
  if (filters.city) query.set("city", filters.city);
  const suffix = query.size ? `?${query.toString()}` : "";
  const res = await request(`/shows${suffix}`);
  return normaliseArray(res.shows);
}

/**
 * @param {number} showId
 */
export async function showDetail(showId) {
  return request(`/shows/${encodeURIComponent(showId)}`);
}

// ── Seat map ────────────────────────────────────────────────────────────────

/**
 * @param {number} showId
 * @param {{ signal?: AbortSignal }} [options]
 */
export async function seatMap(showId, options = {}) {
  return request(`/shows/${encodeURIComponent(showId)}/seats`, {
    signal: options.signal,
  });
}

// ── Food ────────────────────────────────────────────────────────────────────

export async function listFood() {
  const res = await request("/food");
  return normaliseArray(res.items);
}

// ── Reviews (write, authenticated) ──────────────────────────────────────────

/**
 * @param {number} movieId
 * @param {{ rating: number, comment?: string }} data
 */
export async function addReview(movieId, data) {
  const body = { rating: data.rating };
  if (data.comment) body.comment = data.comment;
  return request(`/movies/${encodeURIComponent(movieId)}/reviews`, {
    method: "POST",
    body,
  });
}

// ── Supplemental External TMDB Integration ──────────────────────────────────
const TMDB_BASE = "https://api.themoviedb.org/3";

export async function fetchTMDBTopRated() {
  if (!environment.tmdbApiKey) {
    return listMovies();
  }
  try {
    const res = await fetch(`${TMDB_BASE}/movie/top_rated?api_key=${environment.tmdbApiKey}`);
    if (!res.ok) throw new Error("TMDB request failed");
    const data = await res.json();
    return normaliseArray(data.results);
  } catch {
    return listMovies();
  }
}

export async function fetchTMDBPopular() {
  if (!environment.tmdbApiKey) {
    return listMovies();
  }
  try {
    const res = await fetch(`${TMDB_BASE}/movie/popular?api_key=${environment.tmdbApiKey}`);
    if (!res.ok) throw new Error("TMDB request failed");
    const data = await res.json();
    return normaliseArray(data.results);
  } catch {
    return listMovies();
  }
}

export async function fetchTMDBUpcoming() {
  if (!environment.tmdbApiKey) {
    return listMovies();
  }
  try {
    const res = await fetch(`${TMDB_BASE}/movie/upcoming?api_key=${environment.tmdbApiKey}`);
    if (!res.ok) throw new Error("TMDB request failed");
    const data = await res.json();
    return normaliseArray(data.results);
  } catch {
    return listMovies();
  }
}
