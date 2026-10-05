import { useEffect, useMemo, useState } from "react"
import { SeatLayout } from "./components/seats/SeatLayout.jsx"
import { ShowtimePicker } from "./components/showtimes/ShowtimePicker.jsx"
import { CheckoutCountdown } from "./components/checkout/CheckoutCountdown.jsx"
import { SeatSummaryDrawer } from "./components/checkout/SeatSummaryDrawer.jsx"
import { MovieCardRow } from "./components/ui/MovieCardRow.jsx"
import { SkeletonCardRow } from "./components/ui/SkeletonCardRow.jsx"
import { useSeatStream } from "./hooks/useSeatStream.js"
import { totalForSeats } from "./theme/seatModel.js"

const BASE_PRICE_PAISE = 25000

const NOW_SHOWING = [
  {
    id: "m1",
    title: "Interstellar Voyage",
    posterUrl: "https://picsum.photos/seed/interstellar/320/480",
    certificate: "U/A",
    genres: ["Sci-Fi", "Drama"],
    language: "English",
    duration: 169,
    pricePaise: 32000,
  },
  {
    id: "m2",
    title: "Monsoon Letters",
    posterUrl: "https://picsum.photos/seed/monsoon/320/480",
    certificate: "U",
    genres: ["Romance"],
    language: "Hindi",
    duration: 132,
    pricePaise: 24000,
  },
  {
    id: "m3",
    title: "The Silent Audit",
    posterUrl: "https://picsum.photos/seed/audit/320/480",
    certificate: "A",
    genres: ["Thriller", "Crime"],
    language: "English",
    duration: 118,
    pricePaise: 28000,
  },
]

const FIXTURE_ROWS = [
  { id: "A", tier: "RECLINER", seats: Array.from({ length: 12 }, (_, i) => ({ row: "A", number: i + 1 })) },
  { id: "B", tier: "RECLINER", seats: Array.from({ length: 12 }, (_, i) => ({ row: "B", number: i + 1 })) },
  { id: "C", tier: "PRIME", seats: Array.from({ length: 12 }, (_, i) => ({ row: "C", number: i + 1 })) },
  { id: "D", tier: "PRIME", seats: Array.from({ length: 12 }, (_, i) => ({ row: "D", number: i + 1 })) },
  { id: "E", tier: "PRIME", seats: Array.from({ length: 12 }, (_, i) => ({ row: "E", number: i + 1 })) },
  { id: "F", tier: "PRIME", seats: Array.from({ length: 12 }, (_, i) => ({ row: "F", number: i + 1 })) },
  { id: "G", tier: "PRIME", seats: Array.from({ length: 12 }, (_, i) => ({ row: "G", number: i + 1 })) },
  { id: "H", tier: "CLASSIC", seats: Array.from({ length: 12 }, (_, i) => ({ row: "H", number: i + 1 })) },
  { id: "I", tier: "CLASSIC", seats: Array.from({ length: 12 }, (_, i) => ({ row: "I", number: i + 1 })) },
  { id: "J", tier: "CLASSIC", seats: Array.from({ length: 12 }, (_, i) => ({ row: "J", number: i + 1 })) },
  { id: "K", tier: "CLASSIC", seats: Array.from({ length: 12 }, (_, i) => ({ row: "K", number: i + 1 })) },
]

const FIXTURE_THEATRES = [
  {
    id: "t1",
    name: "PVR ICON: Nexus Mall",
    distanceKm: 2.4,
    amenities: ["Recliner", "Food court"],
    showtimes: [
      { id: "s1", startsAt: "2026-10-04T11:00:00", screenType: "2D", seatsLeft: 42 },
      { id: "s2", startsAt: "2026-10-04T14:30:00", screenType: "IMAX", seatsLeft: 8 },
      { id: "s3", startsAt: "2026-10-04T19:00:00", screenType: "2D", seatsLeft: 0 },
    ],
  },
  {
    id: "t2",
    name: "INOX: Garuda Mall",
    distanceKm: 5.1,
    amenities: ["Parking"],
    showtimes: [
      { id: "s4", startsAt: "2026-10-04T10:15:00", screenType: "2D", seatsLeft: 17 },
      { id: "s5", startsAt: "2026-10-04T21:45:00", screenType: "4DX", seatsLeft: 61 },
    ],
  },
]

export default function App() {
  const [selectedSeatIds, setSelectedSeatIds] = useState([])
  const [showId] = useState("demo-show-1")
  const [moviesLoading, setMoviesLoading] = useState(true)

  const { seats, connection } = useSeatStream(showId, { enabled: false })

  useEffect(() => {
    const timer = setTimeout(() => setMoviesLoading(false), 1500)
    return () => clearTimeout(timer)
  }, [])

  const rowsWithStream = useMemo(() => {
    if (!seats || Object.keys(seats).length === 0) return FIXTURE_ROWS
    return FIXTURE_ROWS.map((row) => ({
      ...row,
      seats: row.seats.map((seat) => {
        const id = `${seat.row}${seat.number}`
        const live = seats[id]
        return live ? { ...seat, status: live.status, locked_by: live.locked_by } : seat
      }),
    }))
  }, [seats])

  const selectedSeats = useMemo(
    () =>
      rowsWithStream
        .flatMap((row) => row.seats)
        .filter((seat) => selectedSeatIds.includes(`${seat.row}${seat.number}`)),
    [rowsWithStream, selectedSeatIds],
  )

  const toggleSeat = (seat) => {
    const id = `${seat.row}${seat.number}`
    setSelectedSeatIds((prev) =>
      prev.includes(id) ? prev.filter((value) => value !== id) : [...prev, id],
    )
  }

  const totalPaise = totalForSeats(selectedSeats, BASE_PRICE_PAISE)

  return (
    <div className="min-h-screen bg-canvas">
      <header className="bg-secondary px-5 py-4">
        <h1 className="text-display text-onPrimary">GrabMySeat</h1>
      </header>

      <main className="mx-auto flex max-w-[960px] flex-col gap-8 py-6">
        <section className="flex flex-col gap-4">
          <h2 className="text-title text-inkStrong">Now showing</h2>
          {moviesLoading ? <SkeletonCardRow count={4} /> : <MovieCardRow movies={NOW_SHOWING} />}
        </section>

        <ShowtimePicker theatres={FIXTURE_THEATRES} />

        <SeatLayout
          rows={rowsWithStream}
          selectedSeatIds={selectedSeatIds}
          basePricePaise={BASE_PRICE_PAISE}
          onToggleSeat={toggleSeat}
          streamStatus={connection}
        />
      </main>

      {selectedSeats.length > 0 ? (
        <SeatSummaryDrawer
          selectedSeatLabels={selectedSeats.map((s) => `${s.row}${s.number}`)}
          totalPaise={totalPaise}
        />
      ) : null}

      {selectedSeats.length > 0 ? (
        <div className="mx-auto max-w-[960px] px-5 pb-6">
          <CheckoutCountdown windowMs={10 * 60 * 1000} />
        </div>
      ) : null}
    </div>
  )
}