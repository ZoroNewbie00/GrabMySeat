import React from "react";

const MovieInfo = ({ movie, onBookTickets }) => {
  if (!movie) return null;

  const genres = movie.genres || "";
  const languages = movie.languages || "Hindi, English";

  return (
    <div className="flex flex-col gap-4 text-white max-w-2xl">
      <h1 className="text-4xl md:text-5xl font-black tracking-tight">
        {movie.title}
      </h1>

      <div className="flex flex-wrap items-center gap-3 text-sm text-neutral-300">
        {(movie.avg_rating || movie.rating) ? (
          <span className="flex items-center gap-1 bg-amber-500/20 text-amber-400 border border-amber-500/30 font-bold px-2.5 py-0.5 rounded">
            ★ {Number(movie.avg_rating || movie.rating).toFixed(1)} / 10
            {movie.review_count ? ` (${movie.review_count} reviews)` : " (IMDb)"}
          </span>
        ) : (
          <span className="bg-neutral-800 text-neutral-400 px-2 py-0.5 rounded text-xs">
            No ratings yet
          </span>
        )}

        {movie.certificate && (
          <span className="border border-neutral-600 px-2 py-0.5 rounded text-xs font-semibold">
            {movie.certificate}
          </span>
        )}

        {movie.runtime > 0 && <span>{movie.runtime} min</span>}
      </div>

      <div className="text-sm text-neutral-400 space-y-1">
        <p>
          <strong className="text-neutral-200">Languages:</strong> {languages}
        </p>
        {genres && (
          <p>
            <strong className="text-neutral-200">Genres:</strong> {genres}
          </p>
        )}
      </div>

      <div className="pt-2 flex items-center gap-4">
        <button
          onClick={onBookTickets}
          className="bg-red-600 hover:bg-red-700 text-white font-bold py-3 px-8 rounded-lg shadow-lg shadow-red-900/40 transition transform active:scale-95"
        >
          Book Tickets
        </button>
      </div>
    </div>
  );
};

export default MovieInfo;
