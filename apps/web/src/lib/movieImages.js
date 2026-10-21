export const MOVIE_MEDIA = {
  "Inception": {
    poster: "https://image.tmdb.org/t/p/w500/oYuLEt3zVCKq57qu2F8dT7NIa6f.jpg",
    backdrop: "https://image.tmdb.org/t/p/w1280/8ZTVqvKDQ8emSGUEMjsS4yHAwrp.jpg",
    rating: 8.4
  },
  "Interstellar": {
    poster: "https://image.tmdb.org/t/p/w500/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg",
    backdrop: "https://image.tmdb.org/t/p/w1280/xJHokMbljvjADYdit5fK5VQsXEG.jpg",
    rating: 8.4
  },
  "The Dark Knight": {
    poster: "https://image.tmdb.org/t/p/w500/qJ2tW6WMUDux911r6m7haRef0WH.jpg",
    backdrop: "https://image.tmdb.org/t/p/w1280/dqK9Hag1054tghRQSqLSfrkvQnA.jpg",
    rating: 8.5
  },
  "Oppenheimer": {
    poster: "https://image.tmdb.org/t/p/w500/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg",
    backdrop: "https://image.tmdb.org/t/p/w1280/fm6KqXpk3M2HVveHwCrBSSBaO0V.jpg",
    rating: 8.1
  },
  "Dangal": {
    poster: "https://upload.wikimedia.org/wikipedia/en/9/99/Dangal_Poster.jpg",
    backdrop: "https://image.tmdb.org/t/p/w1280/l0fNAHLOFReQJsxCOmGWvJDnimn.jpg",
    rating: 8.3
  },
  "3 Idiots": {
    poster: "https://image.tmdb.org/t/p/w500/66A9MqXOyVFCssoloscw79z8Tew.jpg",
    backdrop: "https://image.tmdb.org/t/p/w1280/u7kuUaySqXBVAtqEl9vkTkAzHV9.jpg",
    rating: 8.4
  },
  "RRR": {
    poster: "https://image.tmdb.org/t/p/w500/ndRs5lADYm0PeVjuOxaMcInY0o2.jpg",
    backdrop: "https://image.tmdb.org/t/p/w1280/zXuGXX6IjWRVjHQqMaxaobqzD8O.jpg",
    rating: 7.8
  },
  "Jawan": {
    poster: "https://upload.wikimedia.org/wikipedia/en/3/39/Jawan_film_poster.jpg",
    backdrop: "https://upload.wikimedia.org/wikipedia/en/3/39/Jawan_film_poster.jpg",
    rating: 7.2
  },
  "Parasite": {
    poster: "https://image.tmdb.org/t/p/w500/7IiTTgloJzvGI1TAYymCfbfl3vT.jpg",
    backdrop: "https://image.tmdb.org/t/p/w1280/hiKmpZMGZsrkA3cdce8a7Dpos1j.jpg",
    rating: 8.5
  },
  "KGF: Chapter 2": {
    poster: "https://image.tmdb.org/t/p/w500/27aj5OW1AkFTCb7vlWUaTpDjUwb.jpg",
    backdrop: "https://image.tmdb.org/t/p/w1280/27aj5OW1AkFTCb7vlWUaTpDjUwb.jpg",
    rating: 7.4
  },
  "Spider-Man: Across the Spider-Verse": {
    poster: "https://image.tmdb.org/t/p/w500/8Vt6mWEReuy4Of61Lnj5Xj704m8.jpg",
    backdrop: "https://image.tmdb.org/t/p/w1280/4HodYYKEIsGOdinkGi2Ucz6X9i0.jpg",
    rating: 8.4
  },
  "Barbie": {
    poster: "https://image.tmdb.org/t/p/w500/iuFNMS8U5cb6xfzi51Dbkovj7vM.jpg",
    backdrop: "https://image.tmdb.org/t/p/w1280/ctMserH8g2SeOAnCw5gFjdQF8mo.jpg",
    rating: 7.1
  }
};

/**
 * Normalizes title for loose matching against MOVIE_MEDIA
 */
function normalizeTitle(title = "") {
  return String(title).toLowerCase().replace(/[^a-z0-9]/g, "");
}

const NORMALIZED_MEDIA = Object.entries(MOVIE_MEDIA).reduce((acc, [key, val]) => {
  acc[normalizeTitle(key)] = val;
  return acc;
}, {});

export function getPosterUrl(title = "", poster_path = "") {
  const norm = normalizeTitle(title);
  if (norm === "rrr") {
    return NORMALIZED_MEDIA[norm]?.poster;
  }
  if (norm === "dangal") {
    if (!poster_path || poster_path.includes("l0q6ahLWuhgKGbrSpHYv24eeTha") || !poster_path.startsWith("http")) {
      return NORMALIZED_MEDIA[norm]?.poster || "https://upload.wikimedia.org/wikipedia/en/9/99/Dangal_Poster.jpg";
    }
  }
  if (poster_path) {
    if (poster_path.includes("66A9MqXOyVFCssoloscw79z8OtQ")) {
      return "https://image.tmdb.org/t/p/w500/66A9MqXOyVFCssoloscw79z8Tew.jpg";
    }
    if (poster_path.includes("l0q6ahLWuhgKGbrSpHYv24eeTha")) {
      return "https://upload.wikimedia.org/wikipedia/en/9/99/Dangal_Poster.jpg";
    }
    if (poster_path.startsWith("http")) return poster_path;
    return `https://image.tmdb.org/t/p/w500${poster_path}`;
  }
  if (NORMALIZED_MEDIA[norm]?.poster) {
    return NORMALIZED_MEDIA[norm].poster;
  }
  return "https://via.placeholder.com/500x750?text=" + encodeURIComponent(title || "Movie");
}

export function getBackdropUrl(title = "", backdrop_path = "", poster_path = "") {
  const norm = normalizeTitle(title);
  if (norm === "dangal") {
    if (!backdrop_path || backdrop_path.includes("9t0h6s54nUqH4x9N26JtXhV3m1g")) {
      return NORMALIZED_MEDIA[norm]?.backdrop || "https://image.tmdb.org/t/p/w1280/l0fNAHLOFReQJsxCOmGWvJDnimn.jpg";
    }
  }
  if (backdrop_path) {
    if (backdrop_path.includes("u7kuUeq94u7i09d1mNn920c5k9P")) {
      return "https://image.tmdb.org/t/p/w1280/u7kuUaySqXBVAtqEl9vkTkAzHV9.jpg";
    }
    if (backdrop_path.includes("9t0h6s54nUqH4x9N26JtXhV3m1g")) {
      return "https://image.tmdb.org/t/p/w1280/l0fNAHLOFReQJsxCOmGWvJDnimn.jpg";
    }
    if (backdrop_path.startsWith("http")) return backdrop_path;
    return `https://image.tmdb.org/t/p/w1280${backdrop_path}`;
  }
  if (NORMALIZED_MEDIA[norm]?.backdrop) {
    return NORMALIZED_MEDIA[norm].backdrop;
  }
  return getPosterUrl(title, poster_path);
}

export function getFallbackRating(title = "", currentRating = null) {
  if (currentRating != null && !isNaN(Number(currentRating)) && Number(currentRating) > 0) {
    return Number(currentRating);
  }
  const norm = normalizeTitle(title);
  return NORMALIZED_MEDIA[norm]?.rating || null;
}
