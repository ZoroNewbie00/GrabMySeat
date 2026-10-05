const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
]

export function isoDate(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

export function buildDateStrip(days = 7, from = new Date()) {
  return Array.from({ length: days }, (_, offset) => {
    const date = new Date(from)
    date.setDate(from.getDate() + offset)
    return {
      value: isoDate(date),
      weekday: WEEKDAYS[date.getDay()],
      day: String(date.getDate()),
      month: MONTHS[date.getMonth()],
      isToday: offset === 0,
    }
  })
}

export function DateStrip({ days, selectedDate, onSelectDate }) {
  return (
    <div
      role="tablist"
      aria-label="Show date"
      className="flex gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {days.map((day) => {
        const selected = day.value === selectedDate
        return (
          <button
            key={day.value}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onSelectDate?.(day.value)}
            className={[
              "flex min-w-[56px] shrink-0 snap-start flex-col items-center gap-[2px] rounded-chip border px-3 py-2",
              "transition-colors duration-hover ease-brand",
              selected
                ? "border-primary bg-primary text-onPrimary"
                : "border-line bg-surface text-inkDefault hover:border-inkSubtle",
            ].join(" ")}
          >
            <span className="text-meta uppercase">{day.isToday ? "Today" : day.weekday}</span>
            <span className="gms-numeric text-label">{day.day}</span>
            <span className="text-meta opacity-80">{day.month}</span>
          </button>
        )
      })}
    </div>
  )
}

export default DateStrip