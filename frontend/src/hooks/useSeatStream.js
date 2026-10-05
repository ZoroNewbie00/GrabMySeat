import { useCallback, useEffect, useRef, useState } from "react"

const DEFAULT_RETRY_BASE_MS = 1000
const DEFAULT_RETRY_MAX_MS = 15000

function buildSeatUrl(showId, token) {
  const url = new URL(`/api/shows/${encodeURIComponent(showId)}/seats/stream`, window.location.origin)
  if (token) url.searchParams.set("access_token", token)
  return url.toString()
}

function applyEvent(state, payload) {
  const seatId = payload?.seat_id ?? payload?.seatId
  if (seatId === undefined || seatId === null) return state

  const nextStatus = payload?.status ?? payload?.state
  if (!nextStatus) return state

  const owner = payload?.locked_by ?? payload?.lockedBy ?? payload?.user_id ?? null

  return {
    ...state,
    [seatId]: {
      seat_id: seatId,
      status: nextStatus,
      locked_by: owner,
      expires_at: payload?.expires_at ?? payload?.expiresAt ?? null,
    },
  }
}

export function useSeatStream(showId, { token, initialSeats, enabled = true } = {}) {
  const [seats, setSeats] = useState(() => initialSeats ?? {})
  const [connection, setConnection] = useState("idle")
  const [lastEventAt, setLastEventAt] = useState(null)

  const sourceRef = useRef(null)
  const retryRef = useRef(0)
  const timerRef = useRef(null)
  const closedRef = useRef(false)

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const closeSource = useCallback(() => {
    if (sourceRef.current) {
      sourceRef.current.close()
      sourceRef.current = null
    }
  }, [])

  useEffect(() => {
    if (initialSeats) setSeats(initialSeats)
  }, [initialSeats])

  useEffect(() => {
    if (!enabled || !showId) return undefined

    closedRef.current = false
    setConnection("connecting")

    const connect = () => {
      if (closedRef.current) return

      const source = new EventSource(buildSeatUrl(showId, token))
      sourceRef.current = source

      source.onopen = () => {
        retryRef.current = 0
        setConnection("live")
      }

      source.onmessage = (event) => {
        setLastEventAt(Date.now())
        try {
          const payload = JSON.parse(event.data)
          if (payload.type === "snapshot" && Array.isArray(payload.seats)) {
            const seeded = {}
            for (const seat of payload.seats) {
              seeded[seat.seat_id ?? seat.seatId] = {
                seat_id: seat.seat_id ?? seat.seatId,
                status: seat.status ?? seat.state,
                locked_by: seat.locked_by ?? seat.lockedBy ?? null,
                expires_at: seat.expires_at ?? seat.expiresAt ?? null,
              }
            }
            setSeats(seeded)
            return
          }
          setSeats((prev) => applyEvent(prev, payload))
        } catch {
          setConnection("degraded")
        }
      }

      source.onerror = () => {
        closeSource()
        if (closedRef.current) return

        setConnection("reconnecting")
        const delay = Math.min(
          DEFAULT_RETRY_MAX_MS,
          DEFAULT_RETRY_BASE_MS * 2 ** retryRef.current,
        )
        retryRef.current += 1
        clearTimer()
        timerRef.current = setTimeout(connect, delay)
      }
    }

    connect()

    return () => {
      closedRef.current = true
      clearTimer()
      closeSource()
      setConnection("idle")
    }
  }, [showId, token, enabled, clearTimer, closeSource])

  const selectedCount = Object.values(seats).filter((s) => s.status === "SELECTED").length

  return {
    seats,
    setSeats,
    connection,
    lastEventAt,
    selectedCount,
    isLive: connection === "live",
  }
}

export default useSeatStream