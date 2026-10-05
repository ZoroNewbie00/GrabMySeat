import { useMemo, useState } from "react"
import { DateStrip, buildDateStrip } from "./DateStrip.jsx"
import { TheatreShowCard } from "./TheatreShowCard.jsx"

export function ShowtimePicker({ theatres = [], days, onSelectShowtime }) {
  const [selectedDate, setSelectedDate] = useState(days?.[0]?.value)
  const [selectedShowtimeId, setSelectedShowtimeId] = useState(null)

  const strip = useMemo(() => days ?? buildDateStrip(7), [days])

  const chooseShowtime = (showtime, theatreId) => {
    setSelectedShowtimeId(showtime.id)
    onSelectShowtime?.({ ...showtime, theatreId, date: selectedDate })
  }

  return (
    <section className="flex flex-col gap-6" aria-label="Choose a showtime">
      <DateStrip days={strip} selectedDate={selectedDate} onSelectDate={setSelectedDate} />

      {theatres.length === 0 ? (
        <p className="px-1 text-body text-inkDefault">
          No shows on this date. Pick another day.
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          {theatres.map((theatre) => (
            <TheatreShowCard
              key={theatre.id}
              theatre={theatre}
              selectedShowtimeId={selectedShowtimeId}
              onSelectShowtime={(showtime) => chooseShowtime(showtime, theatre.id)}
            />
          ))}
        </div>
      )}
    </section>
  )
}

export default ShowtimePicker