import React, { useMemo } from "react";
import { formatMoney, parseMoney } from "../../lib/money";

export const SeatMatrix = ({
  seats = [],
  selectedIds = [],
  onToggleSeat,
  conflictMessage,
  lockError,
  onClearConflict,
  connectionStatus = "idle",
  showHeader,
  onProceed,
  isLocking = false,
  onClose,
  counts,
}) => {
  // Group seats by tier and row
  const groupedSeats = useMemo(() => {
    const tiers = {};
    for (const seat of seats) {
      const tier = seat.tier || "STANDARD";
      if (!tiers[tier]) {
        tiers[tier] = {
          tierName: tier,
          price: seat.price,
          rows: {},
        };
      }
      const row = seat.row || "A";
      if (!tiers[tier].rows[row]) {
        tiers[tier].rows[row] = [];
      }
      tiers[tier].rows[row].push(seat);
    }

    // Sort seats in each row by seat number
    for (const tier of Object.values(tiers)) {
      for (const rowSeats of Object.values(tier.rows)) {
        rowSeats.sort((a, b) => a.number - b.number);
      }
    }

    return Object.values(tiers);
  }, [seats]);

  // Compute estimated total for selected seats
  const estimatedPaise = useMemo(() => {
    let sum = 0;
    const selectedSet = new Set(selectedIds);
    for (const seat of seats) {
      if (selectedSet.has(seat.showSeatId)) {
        sum += parseMoney(seat.price);
      }
    }
    return sum;
  }, [seats, selectedIds]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="relative w-full max-w-4xl bg-neutral-900 border border-neutral-800 rounded-xl shadow-2xl p-6 text-white flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-start justify-between pb-4 border-b border-neutral-800">
          <div>
            <h2 className="text-xl font-bold text-white">
              {showHeader?.movieName || "Select Seats"}
            </h2>
            <div className="flex items-center gap-2 text-sm text-neutral-400">
              <span>{showHeader?.theatreName} • {showHeader?.screenName}</span>
              {counts?.available !== undefined && (
                <span className="text-emerald-400 font-semibold">• {counts.available} seats left</span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-4">
            {/* Live stream status */}
            <div className="flex items-center gap-2 text-xs">
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  connectionStatus === "live"
                    ? "bg-green-500 animate-pulse"
                    : connectionStatus === "reconnecting"
                    ? "bg-yellow-500 animate-bounce"
                    : "bg-neutral-500"
                }`}
              />
              <span className="text-neutral-400 capitalize">{connectionStatus}</span>
            </div>

            <button
              onClick={onClose}
              className="text-neutral-400 hover:text-white p-1 rounded hover:bg-neutral-800 transition"
              aria-label="Close"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Conflict Alert Banner */}
        {(conflictMessage || lockError) && (
          <div className="mt-3 bg-red-950/80 border border-red-800 text-red-200 px-4 py-2 rounded-lg text-sm flex items-center justify-between">
            <span>{lockError || conflictMessage}</span>
            <button
              onClick={onClearConflict}
              className="text-xs underline hover:text-white ml-2"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Surge Pricing Banner */}
        {showHeader?.surge_applied && (
          <div className="mt-3 bg-amber-950/80 border border-amber-800 text-amber-200 px-4 py-2 rounded-lg text-xs flex items-center gap-2">
            <span>🔥</span>
            <span className="font-semibold">
              High Demand: Dynamic Surge Pricing Applied ({showHeader?.surge_multiplier ? `${showHeader.surge_multiplier}x` : '+15%'})
            </span>
          </div>
        )}

        {/* Screen representation */}
        <div className="my-6 flex flex-col items-center">
          <div className="w-3/4 h-2 bg-gradient-to-r from-transparent via-red-500 to-transparent rounded-full opacity-70 mb-2 shadow-[0_0_15px_rgba(239,68,68,0.5)]" />
          <span className="text-xs uppercase tracking-widest text-neutral-500">
            All eyes this way please
          </span>
        </div>

        {/* Seat Layout */}
        <div className="flex-1 overflow-y-auto px-2 py-4 space-y-6">
          {groupedSeats.map((tierGroup) => (
            <div key={tierGroup.tierName} className="space-y-2">
              <div className="text-xs font-semibold text-neutral-400 uppercase tracking-wider flex items-center justify-between border-b border-neutral-800/60 pb-1">
                <span>{tierGroup.tierName}</span>
                <span>₹{tierGroup.price}</span>
              </div>

              <div className="space-y-2 pt-1">
                {Object.entries(tierGroup.rows).map(([rowLabel, rowSeats]) => (
                  <div key={rowLabel} className="flex items-center justify-center gap-2">
                    <span className="w-6 text-xs text-neutral-500 font-mono text-center">
                      {rowLabel}
                    </span>

                    <div className="flex items-center gap-1.5 flex-wrap justify-center">
                      {rowSeats.map((seat) => {
                        const isSelected = selectedIds.includes(seat.showSeatId);
                        const isAvailable = seat.status === "AVAILABLE";
                        const isMine = seat.mine;
                        const isLocked = seat.status === "LOCKED" && !isMine;
                        const isBlocked = seat.status === "BLOCKED";

                        let buttonClass = "bg-neutral-800 text-neutral-600 cursor-not-allowed";
                        if (isSelected) {
                          buttonClass = "bg-red-600 text-white font-bold ring-2 ring-red-400 shadow-md";
                        } else if (isMine) {
                          buttonClass = "bg-amber-600 text-white ring-1 ring-amber-400";
                        } else if (isAvailable) {
                          buttonClass = "border border-green-600/70 text-green-400 hover:bg-green-600 hover:text-white transition";
                        } else if (isLocked) {
                          buttonClass = "bg-red-950 text-red-300 border border-red-700/80 cursor-not-allowed";
                        } else if (seat.status === "BOOKED") {
                          buttonClass = "bg-neutral-800 text-neutral-400 border border-neutral-700 cursor-not-allowed opacity-60";
                        } else if (isBlocked) {
                          buttonClass = "bg-neutral-900 text-neutral-600 border border-neutral-800 line-through opacity-40 cursor-not-allowed";
                        }

                        const statusLabel =
                          seat.status === "BOOKED"
                            ? "Sold"
                            : seat.status === "LOCKED"
                            ? isMine
                              ? "Held (by you)"
                              : "Held"
                            : seat.status === "AVAILABLE"
                            ? "Available"
                            : seat.status === "BLOCKED"
                            ? "Blocked"
                            : seat.status;

                        return (
                          <button
                            key={seat.showSeatId}
                            disabled={!isAvailable && !isMine && !isSelected}
                            onClick={() => onToggleSeat(seat.showSeatId)}
                            title={`Seat ${seat.row}${seat.number} • ₹${seat.price} • ${statusLabel}`}
                            className={`w-7 h-7 text-xs rounded-t flex items-center justify-center transition-transform active:scale-95 ${buttonClass}`}
                          >
                            {seat.number}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Legend */}
        <div className="flex items-center justify-center gap-6 py-3 border-t border-neutral-800 text-xs text-neutral-400">
          <div className="flex items-center gap-1.5">
            <span className="w-3.5 h-3.5 rounded border border-green-600" />
            <span>Available</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-3.5 h-3.5 rounded bg-red-600" />
            <span>Selected</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-3.5 h-3.5 rounded bg-neutral-800 border border-neutral-700 opacity-60" />
            <span>Sold</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-3.5 h-3.5 rounded bg-red-950 border border-red-700" />
            <span>Held</span>
          </div>
        </div>

        {/* Footer / CTA Bar */}
        <div className="pt-4 border-t border-neutral-800 flex items-center justify-between">
          <div>
            <div className="text-sm font-medium text-neutral-300">
              {selectedIds.length} Seat{selectedIds.length === 1 ? "" : "s"} Selected
            </div>
            {selectedIds.length > 0 && (
              <div className="text-xs text-neutral-500">
                Estimated Total: <span className="font-semibold text-white">{formatMoney(estimatedPaise)}</span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={onClose}
              className="px-4 py-2 text-sm text-neutral-400 hover:text-white transition"
            >
              Cancel
            </button>
            <button
              disabled={selectedIds.length === 0 || isLocking}
              onClick={onProceed}
              className="px-6 py-2.5 rounded-lg bg-red-600 text-white font-semibold text-sm hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed transition shadow-lg shadow-red-900/40"
            >
              {isLocking ? "Locking Seats…" : "Proceed to Checkout"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SeatMatrix;
