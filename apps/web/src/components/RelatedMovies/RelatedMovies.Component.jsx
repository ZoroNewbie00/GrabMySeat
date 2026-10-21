import React from "react";
import Poster from "../Poster/Poster.Component";

const RelatedMovies = ({ movies }) => {
  if (!movies.length) return null;

  return (
    <section aria-labelledby="related-movies-title" className="space-y-4">
      <div>
        <h2 id="related-movies-title" className="text-xl font-bold text-white">
          You Might Also Like
        </h2>
        <p className="text-sm text-neutral-400">More movies picked from your taste profile</p>
      </div>
      <div className="grid grid-cols-5 gap-4">
        {movies.slice(0, 5).map((relatedMovie) => (
          <Poster
            {...relatedMovie}
            isDark
            key={relatedMovie.movie_id || relatedMovie.id}
          />
        ))}
      </div>
    </section>
  );
};

export default RelatedMovies;
