import { useState, useEffect, useRef, useCallback, useReducer } from "react";
import { seatMap } from "../services/catalogService";
import { useSeatStream } from "./useSeatStream";
import { environment } from "../config/env";

export const SeatStatus = {
  AVAILABLE: "AVAILABLE",
  LOCKED: "LOCKED",
  BOOKED: "BOOKED",
  BLOCKED: "BLOCKED",
  UNKNOWN: "UNKNOWN",
};

/**
 * Normalise a status string from the backend.
 * Unknown or BLOCKED becomes UNKNOWN (rendered as unavailable).
 */
export function normaliseSeatStatus(rawStatus) {
  if (rawStatus === "AVAILABLE") return SeatStatus.AVAILABLE;
  if (rawStatus === "LOCKED") return SeatStatus.LOCKED;
  if (rawStatus === "BOOKED") return SeatStatus.BOOKED;
  if (rawStatus === "BLOCKED") return SeatStatus.BLOCKED;
  return SeatStatus.UNKNOWN;
}

/**
 * Pure seat reducer for delta updates.
 * Guarantees:
 * 1. A delta cannot downgrade a seat that is currently `mine`.
 * 2. Unknown or unsupported status maps to UNKNOWN.
 * 3. Prunes local selection if a selected seat became LOCKED/BOOKED by someone else.
 *
 * @param {Object} state
 * @param {Object} action
 * @returns {Object}
 */
export function seatReducer(state, action) {
  switch (action.type) {
    case "SET_SEATS": {
      const seatsById = {};
      const seatList = action.payload || [];

      for (const seat of seatList) {
        seatsById[seat.show_seat_id] = {
          showSeatId: seat.show_seat_id,
          seatId: seat.seat_id,
          row: seat.row_label,
          number: seat.seat_number,
          tier: seat.tier_name,
          price: seat.price,
          status: normaliseSeatStatus(seat.status),
          mine: Boolean(seat.mine),
        };
      }

      // Prune selections that are no longer available or mine
      const newSelected = new Set();
      const conflictMessages = [];

      for (const id of state.selectedIds) {
        const s = seatsById[id];
        if (s && (s.status === SeatStatus.AVAILABLE || s.mine)) {
          newSelected.add(id);
        } else if (s) {
          conflictMessages.push(`Seat ${s.row}${s.number} was taken by another user.`);
        }
      }

      return {
        ...state,
        seatsById,
        selectedIds: newSelected,
        conflictMessage: conflictMessages[0] || null,
        counts: action.counts || state.counts,
      };
    }

    case "APPLY_DELTA": {
      const changes = action.payload?.changes || [];
      if (!changes.length) return state;

      const updated = { ...state.seatsById };
      const newSelected = new Set(state.selectedIds);
      const conflicts = [];

      for (const ch of changes) {
        const current = updated[ch.show_seat_id];
        if (!current) continue;

        // Invariant: a delta cannot downgrade a seat that is `mine`
        if (current.mine) {
          continue;
        }

        const newStatus = normaliseSeatStatus(ch.status);
        updated[ch.show_seat_id] = {
          ...current,
          status: newStatus,
        };

        // If seat was in local selection and is now locked/booked by someone else, prune it
        if (newSelected.has(ch.show_seat_id) && newStatus !== SeatStatus.AVAILABLE) {
          newSelected.delete(ch.show_seat_id);
          conflicts.push(`Seat ${current.row}${current.number} was just booked or held.`);
        }
      }

      return {
        ...state,
        seatsById: updated,
        selectedIds: newSelected,
        conflictMessage: conflicts[0] || state.conflictMessage,
      };
    }

    case "TOGGLE_SELECTION": {
      const id = action.id;
      const seat = state.seatsById[id];
      if (!seat) return state;

      // Cannot select if not available and not mine
      if (seat.status !== SeatStatus.AVAILABLE && !seat.mine) {
        return state;
      }

      const nextSelected = new Set(state.selectedIds);
      if (nextSelected.has(id)) {
        nextSelected.delete(id);
      } else {
        if (nextSelected.size >= (action.maxSeats || 10)) {
          return {
            ...state,
            conflictMessage: `You can select a maximum of ${action.maxSeats || 10} seats.`,
          };
        }
        nextSelected.add(id);
      }

      return {
        ...state,
        selectedIds: nextSelected,
        conflictMessage: null,
      };
    }

    case "CLEAR_SELECTION": {
      return {
        ...state,
        selectedIds: new Set(),
        conflictMessage: null,
      };
    }

    case "CLEAR_CONFLICT": {
      return {
        ...state,
        conflictMessage: null,
      };
    }

    default:
      return state;
  }
}

export function useSeats(showId) {
  const [state, dispatch] = useReducer(seatReducer, {
    seatsById: {},
    selectedIds: new Set(),
    conflictMessage: null,
    counts: {},
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showHeader, setShowHeader] = useState(null);

  const requestSeqRef = useRef(0);

  const loadSeats = useCallback(async () => {
    if (!showId) return;
    const seq = ++requestSeqRef.current;

    try {
      setError(null);
      const res = await seatMap(showId);
      if (seq === requestSeqRef.current) {
        setShowHeader({
          showId: res.show_id,
          movieName: res.movie_name,
          screenName: res.screen_name,
          theatreName: res.theatre_name,
          startsAt: res.starts_at,
          surge_applied: res.surge_applied || false,
          surge_multiplier: res.surge_multiplier || 1.0,
        });
        dispatch({
          type: "SET_SEATS",
          payload: res.seats,
          counts: res.counts,
        });
        setLoading(false);
      }
    } catch (err) {
      if (seq === requestSeqRef.current) {
        setError(err);
        setLoading(false);
      }
    }
  }, [showId]);

  useEffect(() => {
    setLoading(true);
    loadSeats();
  }, [loadSeats]);

  // Tab visibility reconciliation
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        loadSeats();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [loadSeats]);

  // SSE Stream
  const { connectionStatus } = useSeatStream(showId, {
    onUpdate: (event) => {
      if (event?.changes && event.changes.length > 0) {
        dispatch({ type: "APPLY_DELTA", payload: event });
      } else {
        // Delta had no specific seat list (e.g. broadcast release/cancel/booked event)
        loadSeats();
      }
    },
    onReconnect: () => {
      loadSeats();
    },
  });

  // Polling fallback when SSE is not live
  useEffect(() => {
    if (connectionStatus === "live" || !showId) return;

    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        loadSeats();
      }
    }, environment.seatPollMs || 5000);

    return () => clearInterval(interval);
  }, [connectionStatus, showId, loadSeats]);

  const toggleSeat = useCallback((showSeatId) => {
    dispatch({ type: "TOGGLE_SELECTION", id: showSeatId, maxSeats: environment.maxSeats });
  }, []);

  const clearSelection = useCallback(() => {
    dispatch({ type: "CLEAR_SELECTION" });
  }, []);

  const clearConflict = useCallback(() => {
    dispatch({ type: "CLEAR_CONFLICT" });
  }, []);

  const seatList = Object.values(state.seatsById);
  const availableCount = seatList.filter((s) => s.status === SeatStatus.AVAILABLE).length;
  const lockedCount = seatList.filter((s) => s.status === SeatStatus.LOCKED).length;
  const bookedCount = seatList.filter((s) => s.status === SeatStatus.BOOKED).length;
  const counts = {
    available: seatList.length > 0 ? availableCount : (state.counts?.available ?? 0),
    locked: seatList.length > 0 ? lockedCount : (state.counts?.locked ?? 0),
    booked: seatList.length > 0 ? bookedCount : (state.counts?.booked ?? 0),
    total: seatList.length || (state.counts?.total ?? 100),
  };

  return {
    seats: seatList,
    seatsById: state.seatsById,
    selectedIds: Array.from(state.selectedIds),
    selectedCount: state.selectedIds.size,
    conflictMessage: state.conflictMessage,
    clearConflict,
    toggleSeat,
    clearSelection,
    loading,
    error,
    showHeader,
    connectionStatus,
    refreshSeats: loadSeats,
    counts,
  };
}

export default useSeats;
