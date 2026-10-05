import { geometry, isInteractiveSeat, seatAriaLabel, seatStateClass } from "../../theme/brand.js"
import { columnsForSeatCount } from "../../theme/seatModel.js"

function Seat({ seat, onToggle }) {
  const interactive = isInteractiveSeat(seat.status)
  const classes = seatStateClass[seat.status] ?? seatStateClass.AVAILABLE

  return (
    <span className="gms-seat-hit shrink-0">
      <button
        type="button"
        onClick={() => interactive && onToggle?.(seat)}
        disabled={!interactive}
        aria-disabled={!interactive}
        aria-pressed={seat.status === "SELECTED"}
        aria-label={seatAriaLabel(seat.row, seat.number, seat.status)}
        style={{ height: geometry.seat, width: geometry.seat }}
        className={[
          "gms-seat relative",
          classes.seat,
          seat.status === "LOCKED" ? "gms-seat-locked-hatch" : "",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <span aria-hidden="true">{seat.number}</span>
      </button>
    </span>
  )
}

export function SeatRow({ row, onToggleSeat }) {
  const gridTemplateColumns = columnsForSeatCount(row.seats.length)

  return (
    <div
      className="grid items-center justify-center"
      style={{
        gridTemplateColumns: `${geometry.rowGutter}px ${gridTemplateColumns} ${geometry.rowGutter}px`,
        columnGap: `${geometry.seatGap}px`,
      }}
    >
      <span aria-hidden="true" className="gms-numeric text-center text-mono text-inkSubtle">
        {row.id}
      </span>

      {row.seats.map((seat) => (
        <Seat key={seat.id} seat={seat} onToggle={onToggleSeat} />
      ))}

      <span aria-hidden="true" className="gms-numeric text-center text-mono text-inkSubtle">
        {row.id}
      </span>
    </div>
  )
}

export default SeatRow