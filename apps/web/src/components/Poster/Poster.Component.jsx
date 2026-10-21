import React from "react";
import { Link } from "react-router-dom";
import { getPosterUrl, getFallbackRating } from "../../lib/movieImages";

const Poster = ({
  movie_id,
  id,
  title,
  original_title,
  poster_path,
  rating,
  certificate,
  genres,
  isDark = false,
}) => {
  const movieId = movie_id || id;
  const movieTitle = title || original_title || "Untitled";
  const posterUrl = getPosterUrl(movieTitle, poster_path);
  const displayRating = getFallbackRating(movieTitle, rating);

  return (
    <Link to={`/movie/${movieId}`} className="poster-card block group">
      <div className="flex flex-col items-start gap-2 px-1 md:px-2">
        <div className="relative w-full aspect-[2/3] overflow-hidden rounded-lg bg-neutral-800 shadow-md group-hover:shadow-xl transition-all duration-300">
          <img
            src={posterUrl}
            alt={movieTitle}
            className="w-full h-full object-cover transition-[filter] duration-300 group-hover:brightness-110"
            loading="lazy"
            onError={(e) => {
              if (movieTitle && movieTitle.toLowerCase().includes("dangal")) {
                if (e.target.src !== "https://upload.wikimedia.org/wikipedia/en/9/99/Dangal_Poster.jpg") {
                  e.target.src = "https://upload.wikimedia.org/wikipedia/en/9/99/Dangal_Poster.jpg";
                  return;
                }
              }
              const fallback = getPosterUrl(movieTitle, "");
              if (e.target.src !== fallback) {
                e.target.src = fallback;
              }
            }}
          />
          {displayRating && (
            <div className="absolute bottom-2 left-2 bg-neutral-950/95 border border-neutral-700 text-white text-xs px-2 py-0.5 rounded font-bold tabular-nums">
              ★ {Number(displayRating).toFixed(1)}
            </div>
          )}
          {certificate && (
            <div className="absolute top-2 right-2 bg-neutral-900/80 text-neutral-300 text-[10px] font-semibold px-1.5 py-0.5 rounded">
              {certificate}
            </div>
          )}
        </div>

        <div className="w-full">
          <h3
            className={`text-sm md:text-base font-bold truncate ${
              isDark ? "text-white" : "text-neutral-900"
            }`}
          >
            {movieTitle}
          </h3>
          {genres && (
            <p className="text-xs text-neutral-400 truncate">{genres}</p>
          )}
        </div>
      </div>
    </Link>
  );
};

export default Poster;
