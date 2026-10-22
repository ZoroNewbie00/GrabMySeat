import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import * as seatService from "../services/seatService";
import { useAuth } from "./Auth.context";

export const HoldContext = createContext({
  activeHold: null,
  isHolding: false,
  lockSeats: async () => {},
  releaseHold: async () => {},
  checkPending: async () => {},
  clearHold: () => {},
  updateHoldTotal: () => {},
});

export const HoldProvider = ({ children }) => {
  const { isAuthenticated } = useAuth();
  const [activeHold, setActiveHold] = useState(null); // { bookingId, showId, lockedUntil, totalAmount, seatCount }

  const checkPending = useCallback(async () => {
    if (!isAuthenticated) {
      setActiveHold(null);
      return null;
    }

    try {
      const pending = await seatService.pendingBooking();
      if (pending && pending.booking_id) {
        const holdData = {
          bookingId: pending.booking_id,
          showId: pending.show_id,
          movieName: pending.movie_name,
          theatreName: pending.theatre_name,
          lockedUntil: pending.locked_until,
          totalAmount: pending.total_amount,
          seatCount: pending.seat_count,
        };
        setActiveHold(holdData);
        return holdData;
      } else {
        setActiveHold(null);
        return null;
      }
    } catch {
      setActiveHold(null);
      return null;
    }
  }, [isAuthenticated]);

  useEffect(() => {
    checkPending();
  }, [checkPending]);

  const lockSeats = useCallback(async (showId, showSeatIds, options = {}, meta = {}) => {
    const res = await seatService.lockSeats(showId, showSeatIds, options);
    const holdData = {
      bookingId: res.booking_id,
      showId: res.show_id,
      seatIds: res.seat_ids,
      seatCount: res.seat_count,
      totalAmount: res.total_amount,
      lockedUntil: res.locked_until,
      lockMinutes: res.lock_minutes,
      tiers: res.tiers,
      movieName: meta.movieName || "",
      theatreName: meta.theatreName || "",
      showTime: meta.showTime || "",
      venue: meta.theatreName || "",
    };
    setActiveHold(holdData);
    return holdData;
  }, []);

  const releaseHold = useCallback(async (bookingId) => {
    const idToRelease = bookingId || activeHold?.bookingId;
    if (idToRelease) {
      try {
        await seatService.releaseLock(idToRelease);
      } catch (err) {
        // Tolerates 404 or lock expired
      }
    }
    setActiveHold(null);
  }, [activeHold]);

  const clearHold = useCallback(() => {
    setActiveHold(null);
  }, []);

  const updateHoldTotal = useCallback((newTotal) => {
    setActiveHold((prev) => (prev ? { ...prev, totalAmount: String(newTotal) } : prev));
  }, []);

  const value = {
    activeHold,
    isHolding: Boolean(activeHold),
    lockSeats,
    releaseHold,
    checkPending,
    clearHold,
    updateHoldTotal,
  };

  return <HoldContext.Provider value={value}>{children}</HoldContext.Provider>;
};

export function useHold() {
  return useContext(HoldContext);
}

export default HoldContext;
