import { useEffect, useRef } from "react"
import { countdownClass, formatDuration } from "../../theme/brand.js"
import { useCountdown } from "../../hooks/useCountdown.js"

const TONE_LABEL = {
  neutral: "Seats held for",
  amber: "Hurry — held for",
  crimson: "Expiring in",
  expired: "Hold expired",
}

export function CheckoutCountdown({
  expiresAt,
  onExpire,
  windowMs,
  onExtend,
  className = "",
}) {
  const notifiedRef = useRef(false)
  const { remainingMs, expired, tone, extend } = useCountdown(expiresAt, {
    onExpire,
    windowMs,
  })

  useEffect(() => {
    notifiedRef.current = false
  }, [expiresAt])

  useEffect(() => {
    if (expired && !notifiedRef.current) notifiedRef.current = true
  }, [expired])

  const label = expired ? "EXPIRED" : formatDuration(remainingMs)

  return (
    <div
      className={["inline-flex items-center gap-2", className].filter(Boolean).join(" ")}
      role="timer"
      aria-live={tone === "crimson" || expired ? "assertive" : "polite"}
      aria-atomic="true"
    >
      <span
        className={[
          "gms-numeric rounded-pill border px-[14px] py-[6px] text-price",
          countdownClass[tone],
        ].join(" ")}
      >
        {label}
      </span>

      <span className="text-meta text-inkDefault">{TONE_LABEL[tone]}</span>

      {expired && onExtend ? (
        <button
          type="button"
          onClick={() => {
            extend()
            onExtend()
          }}
          className="gms-chip"
        >
          Try again
        </button>
      ) : null}
    </div>
  )
}

export default CheckoutCountdown