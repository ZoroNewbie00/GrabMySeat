import { useState, useEffect, useRef } from "react";
import { remainingSeconds, formatCountdown } from "../lib/time";
import { getServerClockOffsetMs } from "../lib/http/client";

/**
 * Hook to manage countdown to a server-authored locked_until timestamp.
 *
 * @param {string|Date|null} lockedUntil
 * @param {Function} [onExpire]
 * @returns {{ secondsLeft: number, formatted: string, isExpired: boolean }}
 */
export function useCountdown(lockedUntil, onExpire) {
  const [secondsLeft, setSecondsLeft] = useState(() => {
    if (!lockedUntil) return 0;
    return remainingSeconds(lockedUntil, getServerClockOffsetMs());
  });

  const onExpireRef = useRef(onExpire);
  onExpireRef.current = onExpire;

  const firedRef = useRef(false);

  useEffect(() => {
    firedRef.current = false;
    if (!lockedUntil) {
      setSecondsLeft(0);
      return;
    }

    const update = () => {
      const remaining = remainingSeconds(lockedUntil, getServerClockOffsetMs());
      setSecondsLeft(remaining);

      if (remaining <= 0) {
        if (!firedRef.current) {
          firedRef.current = true;
          if (onExpireRef.current) {
            onExpireRef.current();
          }
        }
      }
    };

    update();
    const timer = setInterval(update, 1000);

    return () => clearInterval(timer);
  }, [lockedUntil]);

  return {
    secondsLeft,
    formatted: formatCountdown(secondsLeft),
    isExpired: lockedUntil ? secondsLeft <= 0 : false,
  };
}

export default useCountdown;
