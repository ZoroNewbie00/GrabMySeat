function TimeChip({ showtime, selected, onSelect }) {
  const soldOut = showtime.seatsLeft === 0

  const classes = soldOut
    ? "gms-chip gms-chip-disabled"
    : selected
      ? "gms-chip gms-chip-selected"
      : "gms-chip hover:border-inkSubtle"

  return (
    <button
      type="button"
      disabled={soldOut}
      aria-disabled={soldOut}
      aria-pressed={selected}
      onClick={() => !soldOut && onSelect?.(showtime)}
      className={classes}
    >
      <span className="gms-numeric">{showtime.startsAt.slice(11, 16)}</span>
      {showtime.screenType && showtime.screenType !== "2D" ? (
        <span className="pl-2 text-meta opacity-80">{showtime.screenType}</span>
      ) : null}
    </button>
  )
}

export function TheatreShowCard({ theatre, selectedShowtimeId, onSelectShowtime }) {
  return (
    <article className="rounded-card border border-line bg-surface p-4 shadow-level0">
      <header className="flex flex-wrap items-baseline justify-between gap-2 pb-3">
        <h3 className="text-title text-inkStrong">{theatre.name}</h3>
        <p className="text-meta text-inkSubtle">
          {theatre.distanceKm != null ? `${theatre.distanceKm} km` : theatre.address}
        </p>
      </header>

      {theatre.amenities?.length ? (
        <ul className="flex flex-wrap gap-2 pb-3">
          {theatre.amenities.map((amenity) => (
            <li
              key={amenity}
              className="rounded-pill border border-line bg-surface px-3 py-1 text-meta text-inkDefault"
            >
              {amenity}
            </li>
          ))}
        </ul>
      ) : null}

      <div className="flex flex-wrap gap-3">
        {theatre.showtimes.map((showtime) => (
          <TimeChip
            key={showtime.id}
            showtime={showtime}
            selected={showtime.id === selectedShowtimeId}
            onSelect={onSelectShowtime}
          />
        ))}
      </div>
    </article>
  )
}

export default TheatreShowCard