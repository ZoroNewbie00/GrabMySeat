import { useCallback, useMemo } from "react"
import { geometry, tierMeta } from "../../theme/brand.js"
import { groupRowsByTier, normaliseRows, totalForSeats } from "../../theme/seatModel.js"
import { SeatLegend } from "./SeatLegend.jsx"
import { SeatRow } from "./SeatRow.jsx"
import { ScreenCurve } from "./ScreenCurve.jsx"

function TierDivider({ tier }) {
  const meta = tierMeta[tier]
  return (
    <div className="pt-5">
      <div className="gms-tier-divider">
        <span className="text-meta uppercase tracking-[0.18em] text-inkSubtle">{meta.label}</span>
      </div>
      <p className="pt-1 text-center text-meta text-inkSubtle">{meta.blurb}</p>
    </div>
  )
}

export function SeatLayout({
  rows,
  selectedSeatIds = [],
  basePricePaise = 0,
  onToggleSeat,
  streamStatus = "idle",
  banner = null,
}) {
  const groups = useMemo(() => groupRowsByTier(normaliseRows(rows)), [rows])

  const handleToggle = useCallback(
    (seat) => {
      onToggleSeat?.(seat)
    },
    [onToggleSeat],
  )

  const flatSeats = useMemo(() => normaliseRows(rows).flatMap((row) => row.seats), [rows])

  const availableCount = flatSeats.filter((s) => s.status === "AVAILABLE").length

  const selectedSeats = useMemo(
    () => flatSeats.filter((seat) => selectedSeatIds.includes(seat.id)),
    [flatSeats, selectedSeatIds],
  )

  const totalPaise = useMemo(
    () => totalForSeats(selectedSeats, basePricePaise),
    [selectedSeats, basePricePaise],
  )

  return (
    <section className="bg-canvas" aria-label="Seat map">
      <ScreenCurve />

      <div className="flex justify-center px-2 pt-5">
        <div className="overflow-x-auto pb-1">
          <div
            className="flex flex-col gap-3"
            style={{ minWidth: `${geometry.seat * 14 + geometry.rowGutter * 2}px` }}
          >
            {groups.map((group) => (
              <div key={group.tier}>
                <TierDivider tier={group.tier} />
                <div className="flex flex-col gap-2 pt-3">
                  {group.rows.map((row) => (
                    <SeatRow key={row.id} row={row} onToggleSeat={handleToggle} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-6">
        <SeatLegend />

        <div className="flex flex-col items-end gap-1">
          <span aria-live="polite" className="gms-numeric text-meta text-inkSubtle">
            {availableCount} seat{availableCount === 1 ? "" : "s"} available
            {selectedSeats.length > 0
              ? ` · ${selectedSeats.length} selected`
              : " · none selected"}
            {totalPaise > 0 ? ` · ₹${(totalPaise / 100).toLocaleString("en-IN")}` : ""}
          </span>

          <span className="inline-flex items-center gap-2 text-meta">
            <span
              aria-hidden="true"
              className={[
                "h-[8px] w-[8px] rounded-pill",
                streamStatus === "live" ? "bg-success" : "bg-muted",
              ].join(" ")}
            />
            <span className="text-inkSubtle">
              {streamStatus === "live"
                ? "Live availability"
                : streamStatus === "reconnecting"
                  ? "Reconnecting…"
                  : "Not streaming"}
            </span>
          </span>
        </div>
      </div>

      {banner}
    </section>
  )
}

export default SeatLayout