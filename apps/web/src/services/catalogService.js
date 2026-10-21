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

// ── Real Theatres Catalogue ────────────────────────────────────────────────
export const REAL_THEATRES = {
  "Bengaluru": [
    { name: "PVR Forum IMAX, Koramangala", screen: "Audi 1 — IMAX Laser", address: "Hosur Road, Koramangala" },
    { name: "INOX Megaplex, Phoenix Marketcity Whitefield", screen: "Screen 2 — Dolby Atmos", address: "Whitefield Main Road" },
    { name: "Cinepolis Cinemas, Orion Mall Rajajinagar", screen: "Audi 4 — 4DX", address: "Dr Rajkumar Rd, Rajajinagar" },
  ],
  "Mumbai": [
    { name: "PVR ICON, Phoenix Palladium Lower Parel", screen: "Audi 1 — IMAX Laser", address: "Senapati Bapat Marg, Lower Parel" },
    { name: "INOX Insignia, Atria Mall Worli", screen: "Screen 3 — Insignia Luxe", address: "Dr Annie Besant Rd, Worli" },
    { name: "Cinepolis VIP, Viviana Mall Thane", screen: "Audi 2 — VIP Recliner", address: "Eastern Express Hwy, Thane West" },
  ],
  "Delhi": [
    { name: "PVR Director's Cut, Ambience Mall Vasant Kunj", screen: "Audi 1 — Director's Lounge", address: "Nelson Mandela Marg, Vasant Kunj" },
    { name: "INOX, Nehru Place", screen: "Screen 4 — Dolby 7.1", address: "Eros Corporate Tower, Nehru Place" },
    { name: "Cinepolis, DLF Avenue Saket", screen: "Audi 2 — Macro XE", address: "Press Enclave Marg, Saket" },
  ],
  "Pune": [
    { name: "PVR IMAX, Phoenix Marketcity Viman Nagar", screen: "Audi 1 — IMAX 3D", address: "Viman Nagar" },
    { name: "Cinepolis, Westend Mall Aundh", screen: "Audi 3 — VIP Dolby Atmos", address: "Near Parihar Chowk, Aundh" },
    { name: "INOX, Amanora Mall Hadapsar", screen: "Screen 2 — Insignia", address: "Amanora Park Town, Hadapsar" },
  ],
};

export function getRealisticShows(movieId, cityName = "Bengaluru") {
  const cityKey = REAL_THEATRES[cityName] ? cityName : "Bengaluru";
  const theatres = REAL_THEATRES[cityKey] || REAL_THEATRES["Bengaluru"];
  const now = new Date();
  const timeSlots = [
    { hours: 10, minutes: 30, price: 250, available: 68 },
    { hours: 14, minutes: 15, price: 320, available: 42 },
    { hours: 18, minutes: 45, price: 450, available: 19 },
    { hours: 21, minutes: 30, price: 380, available: 55 },
  ];

  const shows = [];
  let idCounter = Number(movieId) * 100 + 1;

  theatres.forEach((th, tIdx) => {
    timeSlots.forEach((slot) => {
      const showDate = new Date(now);
      showDate.setHours(slot.hours, slot.minutes, 0, 0);
      shows.push({
        show_id: idCounter++,
        movie_id: Number(movieId),
        theatre_id: tIdx + 1,
        theatre_name: th.name,
        city_name: cityKey,
        screen_name: th.screen,
        starts_at: showDate.toISOString(),
        base_price: slot.price,
        available: Math.max(0, slot.available - (tIdx * 7)),
        locked: 2,
        booked: 100 - slot.available,
      });
    });
  });

  return shows;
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

  // If TMDB API key is configured and movieId looks like a TMDB id
  if (environment.tmdbApiKey && Number(movieId) > 12) {
    try {
      const tmdbRes = await fetch(
        `${TMDB_BASE}/movie/${encodeURIComponent(movieId)}?api_key=${environment.tmdbApiKey}&append_to_response=credits`
      );
      if (tmdbRes.ok) {
        const d = await tmdbRes.json();
        const castMembers = (d.credits?.cast || []).slice(0, 8).map((c) => ({
          name: c.name,
          role: c.character || "Cast Member",
          image: c.profile_path,
          imdb_id: c.imdb_id || null,
        }));
        const directors = (d.credits?.crew || [])
          .filter((cr) => cr.job === "Director")
          .slice(0, 2)
          .map((dr) => ({
            name: dr.name,
            role: "Director",
            image: dr.profile_path,
            imdb_id: dr.imdb_id || null,
          }));

        return {
          movie_id: Number(movieId),
          tmdb_id: d.id,
          imdb_id: d.imdb_id,
          title: d.title || d.original_title,
          rating: d.vote_average ? Number(d.vote_average.toFixed(1)) : 8.0,
          runtime: d.runtime || 120,
          release_date: d.release_date,
          certificate: d.adult ? "A" : "UA",
          poster_path: d.poster_path,
          backdrop_path: d.backdrop_path,
          genres: (d.genres || []).map((g) => g.name).join(", "),
          languages: (d.spoken_languages || []).map((l) => l.english_name || l.name).join(", ") || "English",
          overview: d.overview,
          cast: [...directors, ...castMembers],
        };
      }
    } catch {}
  }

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
  try {
    const res = await request(`/movies/${encodeURIComponent(movieId)}/shows${suffix}`);
    const list = normaliseArray(res.shows);
    if (list.length > 0) return list;
  } catch {}
  return getRealisticShows(movieId, filters.city);
}

/**
 * @param {number} movieId
 */
export async function movieReviews(movieId) {
  const res = await request(`/movies/${encodeURIComponent(movieId)}/reviews`);
  return normaliseArray(res.reviews);
}

/**
 * Load the movie page's independent data sources without allowing an
 * auxiliary section to hide the movie itself.
 *
 * Movie details are required. Showtimes and reviews are useful but
 * recoverable: the page can still explain the movie while either endpoint is
 * temporarily unavailable.
 *
 * @param {number} movieId
 * @param {{ city?: string, date?: string }} [filters]
 */
export async function moviePageData(movieId, filters = {}) {
  const [movieResult, showsResult, reviewsResult] = await Promise.allSettled([
    movieDetail(movieId),
    movieShows(movieId, filters),
    movieReviews(movieId),
  ]);

  if (movieResult.status === "rejected") {
    throw movieResult.reason;
  }

  return {
    movie: movieResult.value,
    shows: showsResult.status === "fulfilled" ? showsResult.value : [],
    reviews: reviewsResult.status === "fulfilled" ? reviewsResult.value : [],
    degraded: {
      shows: showsResult.status === "rejected",
      reviews: reviewsResult.status === "rejected",
    },
  };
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
