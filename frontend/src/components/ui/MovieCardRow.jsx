import { CERTIFICATE_RATINGS, formatINR } from "../../theme/brand.js"

function CertificateBadge({ rating }) {
  if (!CERTIFICATE_RATINGS.includes(rating)) return null
  return (
    <span className="absolute left-2 top-2 rounded-chip border border-line bg-surface px-2 py-[2px] text-meta text-inkStrong">
      {rating}
    </span>
  )
}

export function MovieCard({ movie, onSelect }) {
  return (
    <button
      type="button"
      onClick={() => onSelect?.(movie)}
      className="gms-card-hover w-[160px] shrink-0 rounded-card text-left"
    >
      <span className="relative block w-full overflow-hidden rounded-card bg-muted">
        <img
          src={movie.posterUrl}
          alt={`${movie.title} poster`}
          loading="lazy"
          className="aspect-poster w-full object-cover"
        />
        <CertificateBadge rating={movie.certificate} />
      </span>

      <span className="block pt-3">
        <span className="line-clamp-2 block text-label text-inkStrong">{movie.title}</span>

        <span className="flex flex-wrap gap-2 pt-2">
          {movie.genres.map((genre) => (
            <span
              key={genre}
              className="rounded-pill border border-line bg-surface px-3 py-1 text-meta text-inkDefault"
            >
              {genre}
            </span>
          ))}
        </span>

        <span className="gms-numeric block pt-2 text-meta text-inkSubtle">
          {movie.language}
          {movie.duration ? ` · ${movie.duration} min` : ""}
          {movie.pricePaise != null ? ` · ${formatINR(movie.pricePaise)}` : ""}
        </span>
      </span>
    </button>
  )
}

export function MovieCardRow({ movies = [], onSelect }) {
  if (movies.length === 0) {
    return <p className="px-1 text-body text-inkDefault">No movies today. Pick another date.</p>
  }

  return (
    <div className="flex gap-5 overflow-x-auto pb-2">
      {movies.map((movie) => (
        <MovieCard key={movie.id} movie={movie} onSelect={onSelect} />
      ))}
    </div>
  )
}

export default MovieCardRow