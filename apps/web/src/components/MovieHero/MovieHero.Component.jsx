import React from "react";
import MovieInfo from "./MovieInfo.Component";
import { getPosterUrl, getBackdropUrl } from "../../lib/movieImages";

const MovieHero = ({ movie, onBookTickets }) => {
  if (!movie) return null;

  const posterUrl = getPosterUrl(movie.title, movie.poster_path);
  const backdropUrl = getBackdropUrl(movie.title, movie.backdrop_path, movie.poster_path);

  return (
    <div className="relative w-full bg-neutral-950 overflow-hidden">
      {/* Mobile view */}
      <div className="lg:hidden p-4 space-y-4">
        <div className="w-full aspect-[2/3] max-w-xs mx-auto rounded-xl overflow-hidden shadow-2xl">
          <img
            src={posterUrl}
            alt={movie.title}
            className="w-full h-full object-cover"
            onError={(e) => {
              if (movie.title && movie.title.toLowerCase().includes("dangal")) {
                if (e.target.src !== "https://upload.wikimedia.org/wikipedia/en/9/99/Dangal_Poster.jpg") {
                  e.target.src = "https://upload.wikimedia.org/wikipedia/en/9/99/Dangal_Poster.jpg";
                  return;
                }
              }
              const fallback = getPosterUrl(movie.title, "");
              if (e.target.src !== fallback) e.target.src = fallback;
            }}
          />
        </div>
        <MovieInfo movie={movie} onBookTickets={onBookTickets} />
      </div>

      {/* Large screen backdrop hero */}
      <div className="hidden lg:block relative min-h-[480px]">
        {/* Backdrop image */}
        <div className="absolute inset-0">
          <img
            src={backdropUrl}
            alt={movie.title}
            className="w-full h-full object-cover object-center filter brightness-50"
            onError={(e) => {
              const fallback = getPosterUrl(movie.title, movie.poster_path);
              if (e.target.src !== fallback) {
                e.target.src = fallback;
              } else if (movie.title && movie.title.toLowerCase().includes("dangal")) {
                e.target.src = "https://upload.wikimedia.org/wikipedia/en/9/99/Dangal_Poster.jpg";
              }
            }}
          />
          <div className="absolute inset-0 bg-gradient-to-r from-neutral-950 via-neutral-950/80 to-transparent" />
        </div>

        {/* Hero content overlay */}
        <div className="relative container mx-auto px-8 py-12 flex items-center gap-10">
          <div className="w-64 aspect-[2/3] flex-shrink-0 rounded-xl overflow-hidden shadow-2xl border border-neutral-800">
            <img
              src={posterUrl}
              alt={movie.title}
              className="w-full h-full object-cover"
              onError={(e) => {
                if (movie.title && movie.title.toLowerCase().includes("dangal")) {
                  if (e.target.src !== "https://upload.wikimedia.org/wikipedia/en/9/99/Dangal_Poster.jpg") {
                    e.target.src = "https://upload.wikimedia.org/wikipedia/en/9/99/Dangal_Poster.jpg";
                    return;
                  }
                }
                const fallback = getPosterUrl(movie.title, "");
                if (e.target.src !== fallback) e.target.src = fallback;
              }}
            />
          </div>

          <MovieInfo movie={movie} onBookTickets={onBookTickets} />
        </div>
      </div>
    </div>
  );
};

export default MovieHero;
