import { SEAT_STATES, seatStateClass } from "../../theme/brand.js"

const STATE_COPY = {
  AVAILABLE: "Available",
  SELECTED: "Your selection",
  LOCKED: "Locked by another customer",
  BOOKED: "Booked",
}

export function SeatLegend() {
  return (
    <ul className="flex flex-wrap items-center gap-x-6 gap-y-2" aria-label="Seat state legend">
      {SEAT_STATES.map((state) => {
        const classes = seatStateClass[state]
        return (
          <li key={state} className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className={[
                "gms-seat shrink-0",
                classes.seat,
                state === "LOCKED" ? "gms-seat-locked-hatch" : "",
              ]
                .filter(Boolean)
                .join(" ")}
            />
            <span className="text-meta text-inkDefault">{STATE_COPY[state]}</span>
          </li>
        )
      })}
    </ul>
  )
}

export default SeatLegend