function toTokens(value) {
  return String(value || "")
    .split(",")
    .map((token) => token.trim().toLowerCase())
    .filter(Boolean);
}

function overlap(left, right) {
  return left.filter((token) => right.includes(token)).length;
}

export function getRelatedMovies(movies, currentMovie, limit = 6) {
  if (!Array.isArray(movies) || !currentMovie || limit <= 0) return [];

  const currentId = Number(currentMovie.movie_id ?? currentMovie.id);
  const genres = toTokens(currentMovie.genres);
  const languages = toTokens(currentMovie.languages);
  const rating = Number(currentMovie.rating) || 0;

  return movies
    .filter((movie) => Number(movie.movie_id ?? movie.id) !== currentId)
    .map((movie, index) => {
      const genreScore = overlap(genres, toTokens(movie.genres));
      const languageScore = overlap(languages, toTokens(movie.languages));
      const ratingScore = Math.max(0, 1 - Math.abs((Number(movie.rating) || 0) - rating) / 10);
      return {
        movie,
        score: genreScore * 10 + languageScore * 4 + ratingScore + (1 / (index + 1)) * 0.01,
      };
    })
    .sort((left, right) => right.score - left.score)
    .slice(0, limit)
    .map(({ movie }) => movie);
}
