import { useCallback, useEffect, useRef, useState } from "react"
import { countdownTone, durations } from "../theme/brand.js"

export function useCountdown(expiresAt, { onExpire, windowMs = durations.holdWindowMs } = {}) {
  const resolveDeadline = useCallback(() => {
    if (expiresAt) {
      const parsed = typeof expiresAt === "number" ? expiresAt : Date.parse(expiresAt)
      return Number.isNaN(parsed) ? Date.now() + windowMs : parsed
    }
    return Date.now() + windowMs
  }, [expiresAt, windowMs])

  const [deadline, setDeadline] = useState(resolveDeadline)
  const [remainingMs, setRemainingMs] = useState(() => Math.max(0, resolveDeadline() - Date.now()))
  const expiredRef = useRef(false)
  const onExpireRef = useRef(onExpire)

  useEffect(() => {
    onExpireRef.current = onExpire
  }, [onExpire])

  useEffect(() => {
    const next = resolveDeadline()
    setDeadline(next)
    setRemainingMs(Math.max(0, next - Date.now()))
    expiredRef.current = false
  }, [resolveDeadline])

  useEffect(() => {
    if (remainingMs <= 0) return undefined

    const tick = () => {
      const left = Math.max(0, deadline - Date.now())
      setRemainingMs(left)
      if (left === 0 && !expiredRef.current) {
        expiredRef.current = true
        if (typeof onExpireRef.current === "function") onExpireRef.current()
      }
    }

    const interval = setInterval(tick, 250)
    return () => clearInterval(interval)
  }, [deadline, remainingMs <= 0])

  const extend = useCallback(
    (ms = windowMs) => {
      const next = Date.now() + ms
      setDeadline(next)
      setRemainingMs(ms)
      expiredRef.current = false
    },
    [windowMs],
  )

  const reset = useCallback(() => {
    const next = resolveDeadline()
    setDeadline(next)
    setRemainingMs(Math.max(0, next - Date.now()))
    expiredRef.current = false
  }, [resolveDeadline])

  return {
    remainingMs,
    deadline,
    expired: remainingMs <= 0,
    tone: countdownTone(remainingMs),
    extend,
    reset,
  }
}

export default useCountdown