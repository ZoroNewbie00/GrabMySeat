import { formatINR, geometry } from "../../theme/brand.js"

export function SeatSummaryDrawer({
  selectedSeatLabels = [],
  totalPaise = 0,
  ctaLabel = "Proceed to checkout",
  busy = false,
  onConfirm,
}) {
  if (selectedSeatLabels.length === 0) return null

  const count = selectedSeatLabels.length

  return (
    <div className="gms-drawer px-5 pt-4">
      <div className="mx-auto flex max-w-[960px] items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="truncate text-label text-inkStrong">
            {count} seat{count > 1 ? "s" : ""} · {selectedSeatLabels.join(", ")}
          </p>
          <p aria-live="polite" className="gms-numeric text-meta text-inkSubtle">
            Amount payable {formatINR(totalPaise)}
          </p>
        </div>

        <button
          type="button"
          onClick={onConfirm}
          disabled={busy}
          aria-busy={busy}
          style={{ height: geometry.ctaHeight, minWidth: "180px" }}
          className="gms-numeric shrink-0 rounded-chip bg-primary px-6 text-label text-onPrimary transition-opacity duration-hover ease-brand hover:opacity-90 disabled:opacity-60"
        >
          {busy ? "Processing…" : ctaLabel}
        </button>
      </div>
      <div style={{ height: geometry.spacing[3] }} />
    </div>
  )
}

export default SeatSummaryDrawer