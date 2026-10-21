import React, { useState, useEffect } from "react";
import { useCountdown } from "../../hooks/useCountdown";
import * as bookingService from "../../services/bookingService";
import * as seatService from "../../services/seatService";
import * as catalogService from "../../services/catalogService";
import { loyaltyService } from "../../services/loyaltyService";
import { TicketQRCode } from "../Ticket/TicketQRCode";
import { useHold } from "../../context/Hold.context";
import { describeApiError } from "../../lib/http/errors";
import { environment } from "../../config/env";

export const PaymentModel = ({
  isOpen,
  onClose,
  holdData, // { bookingId, showId, lockedUntil, totalAmount, seatCount, movieName, theatreName, showTime, venue }
  onSuccess,
  onAbandon,
}) => {
  const { releaseHold } = useHold();
  const [couponCode, setCouponCode] = useState("");
  const [method, setMethod] = useState("MOCK_UPI");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const [couponError, setCouponError] = useState(null);
  const [confirmedBooking, setConfirmedBooking] = useState(null);

  // Loyalty points state
  const [loyaltyBalance, setLoyaltyBalance] = useState(0);
  const [usePoints, setUsePoints] = useState(false);
  const [pointsRedeemed, setPointsRedeemed] = useState(0);

  // Food items
  const [foodItems, setFoodItems] = useState([]);
  const [currentTotal, setCurrentTotal] = useState(holdData?.totalAmount || "0.00");

  // Idempotency key per checkout attempt
  const [idempotencyKey] = useState(() =>
    typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `gms-${Date.now()}`
  );

  useEffect(() => {
    if (holdData?.totalAmount) {
      setCurrentTotal(holdData.totalAmount);
    }
  }, [holdData]);

  // Load food items and loyalty points
  useEffect(() => {
    if (!isOpen) return;
    catalogService.listFood().then(setFoodItems).catch(() => {});
    loyaltyService
      .getLoyalty()
      .then((data) => {
        if (data && typeof data.balance === "number") {
          setLoyaltyBalance(data.balance);
        }
      })
      .catch(() => {});
  }, [isOpen]);

  // Countdown timer
  const { formatted: countdownText, isExpired } = useCountdown(
    holdData?.lockedUntil,
    () => {
      setErrorMessage("Your seat hold has expired. Please select your seats again.");
    }
  );

  if (!isOpen) return null;

  // Amount calculations
  const baseTotal = Number(currentTotal || holdData?.totalAmount || 0);
  const pointsDiscount = usePoints && loyaltyBalance > 0 ? Math.min(loyaltyBalance, Math.floor(baseTotal)) : 0;
  const payableAmount = Math.max(0, baseTotal - pointsDiscount);

  const handleAddFood = async (itemId) => {
    if (!holdData?.bookingId || isExpired) return;
    try {
      const res = await bookingService.addFood(holdData.bookingId, {
        itemId,
        quantity: 1,
      });
      setCurrentTotal(res.total_amount);
    } catch (err) {
      const desc = describeApiError(err);
      setErrorMessage(desc.message);
    }
  };

  const handleConfirm = async (e) => {
    e.preventDefault();
    if (!holdData?.bookingId || isExpired || isSubmitting) return;

    setIsSubmitting(true);
    setErrorMessage(null);
    setCouponError(null);

    // If external Razorpay is selected and script is loaded
    if (
      method === "RAZORPAY" &&
      typeof window !== "undefined" &&
      window.Razorpay &&
      environment.razorpayKey
    ) {
      try {
        const options = {
          key: environment.razorpayKey,
          amount: Math.round(payableAmount * 100),
          currency: "INR",
          name: "GrabMySeat",
          description: `Booking for ${holdData?.movieName || "Movie"}`,
          image: "https://in.bmscdn.com/webin/common/icons/logo.svg",
          handler: async () => {
            try {
              const res = await bookingService.confirmBooking(
                holdData.bookingId,
                {
                  couponCode: couponCode.trim(),
                  method: "MOCK_CARD",
                },
                { idempotencyKey }
              );
              if (res.coupon_error) {
                setCouponError(res.coupon_error);
              }
              if (res.status === "CONFIRMED") {
                if (usePoints && pointsDiscount > 0) {
                  try {
                    await loyaltyService.redeemLoyalty(holdData.bookingId, pointsDiscount);
                    setPointsRedeemed(pointsDiscount);
                  } catch {}
                }
                const earnedPoints = Math.floor(Number(res.total_paid || 0) / 10);
                if (typeof window !== "undefined") {
                  window.dispatchEvent(new CustomEvent("loyalty-updated", { detail: { earned: earnedPoints } }));
                  window.dispatchEvent(new CustomEvent("booking-confirmed", {
                    detail: {
                      bookingId: res.booking_id,
                      showId: holdData?.showId || holdData?.show_id,
                      seatCount: holdData?.seatCount || (holdData?.seatIds ? holdData.seatIds.length : (holdData?.seats ? holdData.seats.length : 1)),
                    }
                  }));
                }
                setConfirmedBooking(res);
                if (onSuccess) {
                  onSuccess(res);
                }
              }
            } catch (err) {
              const desc = describeApiError(err);
              setErrorMessage(desc.message);
            } finally {
              setIsSubmitting(false);
            }
          },
          theme: { color: "#e11d48" },
        };
        const rzp = new window.Razorpay(options);
        rzp.on("payment.failed", function (resp) {
          setErrorMessage(resp.error?.description || "Razorpay payment failed.");
          setIsSubmitting(false);
        });
        rzp.open();
        return;
      } catch {
        // Fall through to standard confirmation
      }
    }

    try {
      const backendMethod = method === "RAZORPAY" ? "MOCK_CARD" : method;
      const res = await bookingService.confirmBooking(
        holdData.bookingId,
        {
          couponCode: couponCode.trim(),
          method: backendMethod,
        },
        { idempotencyKey }
      );

      // Backend returns 200 with coupon_error while seats stay held
      if (res.coupon_error) {
        setCouponError(res.coupon_error);
      }

      if (res.status === "CONFIRMED") {
        if (usePoints && pointsDiscount > 0) {
          try {
            await loyaltyService.redeemLoyalty(holdData.bookingId, pointsDiscount);
            setPointsRedeemed(pointsDiscount);
          } catch {}
        }
        const earnedPoints = Math.floor(Number(res.total_paid || 0) / 10);
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("loyalty-updated", { detail: { earned: earnedPoints } }));
          window.dispatchEvent(new CustomEvent("booking-confirmed", {
            detail: {
              bookingId: res.booking_id,
              showId: holdData?.showId || holdData?.show_id,
              seatCount: holdData?.seatCount || (holdData?.seatIds ? holdData.seatIds.length : (holdData?.seats ? holdData.seats.length : 1)),
            }
          }));
        }
        setConfirmedBooking(res);
        if (onSuccess) {
          onSuccess(res);
        }
      }
    } catch (err) {
      const desc = describeApiError(err);
      setErrorMessage(desc.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAbandon = async () => {
    if (holdData?.bookingId) {
      try {
        if (releaseHold) {
          await releaseHold(holdData.bookingId);
        } else {
          await seatService.releaseLock(holdData.bookingId);
        }
      } catch {
        // Tolerates 404/expired
      }
    }
    if (onAbandon) {
      onAbandon();
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="relative w-full max-w-lg bg-neutral-900 border border-neutral-800 rounded-xl shadow-2xl p-6 text-white max-h-[90vh] flex flex-col">
        {/* Ticket Confirmed Screen */}
        {confirmedBooking ? (
          <div className="text-center py-3 space-y-4 overflow-y-auto">
            <div className="w-12 h-12 bg-green-900/60 border border-green-500 text-green-400 rounded-full flex items-center justify-center mx-auto text-xl font-bold">
              ✓
            </div>
            <div>
              <h2 className="text-xl font-bold text-white">Booking Confirmed!</h2>
              <p className="text-xs text-neutral-400">
                Your tickets are confirmed and ready.
              </p>
            </div>

            {/* Generated Unique QR Code */}
            <TicketQRCode
              value={confirmedBooking.ticket_code}
              movieTitle={holdData?.movieName}
              theatreName={holdData?.theatreName || holdData?.venue}
              showTime={holdData?.showTime}
              size={135}
            />

            <div className="bg-neutral-800/80 border border-neutral-700 p-3 rounded-lg text-left space-y-1.5 font-mono text-xs">
              <div className="flex justify-between">
                <span className="text-neutral-400">Movie:</span>
                <span className="font-bold text-white truncate max-w-[220px]">
                  {holdData?.movieName || "Movie"}
                </span>
              </div>
              {(holdData?.theatreName || holdData?.venue) && (
                <div className="flex justify-between">
                  <span className="text-neutral-400">Venue:</span>
                  <span className="text-neutral-200 truncate max-w-[220px]">
                    {holdData.theatreName || holdData.venue}
                  </span>
                </div>
              )}
              {holdData?.showTime && (
                <div className="flex justify-between">
                  <span className="text-neutral-400">Time Slot:</span>
                  <span className="text-amber-400 font-semibold">{holdData.showTime}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-neutral-400">Booking ID:</span>
                <span className="font-bold text-white">#{confirmedBooking.booking_id}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-400">Total Paid:</span>
                <span className="font-bold text-green-400">₹{confirmedBooking.total_paid}</span>
              </div>
              {confirmedBooking.discount && confirmedBooking.discount !== "0.00" && (
                <div className="flex justify-between text-neutral-400">
                  <span>Coupon Discount:</span>
                  <span>- ₹{confirmedBooking.discount}</span>
                </div>
              )}
              {pointsRedeemed > 0 && (
                <div className="flex justify-between text-amber-300">
                  <span>Points Redeemed:</span>
                  <span>- {pointsRedeemed} pts (-₹{pointsRedeemed})</span>
                </div>
              )}
              <div className="flex justify-between text-amber-400 pt-1 border-t border-neutral-700/60 font-semibold">
                <span>Points Earned:</span>
                <span>+{Math.floor(Number(confirmedBooking.total_paid || 0) / 10)} pts ⭐</span>
              </div>
            </div>

            <button
              onClick={onClose}
              className="w-full py-2.5 bg-red-600 hover:bg-red-700 text-white font-semibold rounded-lg transition text-sm"
            >
              Done
            </button>
          </div>
        ) : (
          <>
            {/* Header: Movie Name, Venue, Time Slot */}
            <div className="flex items-start justify-between pb-4 border-b border-neutral-800">
              <div className="min-w-0 pr-3">
                <span className="text-[10px] font-bold text-red-500 uppercase tracking-wider block">
                  Complete Booking
                </span>
                <h2 className="text-lg md:text-xl font-black text-white mt-0.5 truncate">
                  {holdData?.movieName || "Movie"}
                </h2>
                <div className="text-xs text-neutral-300 mt-1 flex flex-wrap items-center gap-1.5">
                  <span className="font-medium text-neutral-200">
                    📍 {holdData?.theatreName || holdData?.venue || "Cinema"}
                  </span>
                  {holdData?.showTime && (
                    <>
                      <span className="text-neutral-600">•</span>
                      <span className="text-amber-400 font-semibold">
                        🕒 {holdData.showTime}
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Countdown badge */}
              <div
                className={`px-3 py-1 rounded-full text-xs font-mono font-bold flex items-center gap-1.5 flex-shrink-0 ${
                  isExpired
                    ? "bg-red-950 border border-red-800 text-red-400"
                    : "bg-amber-950 border border-amber-800 text-amber-300 animate-pulse"
                }`}
              >
                <span>⏱</span>
                <span>{isExpired ? "EXPIRED" : countdownText}</span>
              </div>
            </div>

            {/* Error alerts */}
            {errorMessage && (
              <div className="mt-3 bg-red-950/80 border border-red-800 text-red-200 px-4 py-2 rounded-lg text-sm">
                {errorMessage}
              </div>
            )}

            {/* Content area */}
            <div className="flex-1 overflow-y-auto py-3 space-y-4">
              {/* Hold summary */}
              <div className="bg-neutral-800/60 border border-neutral-800 p-3.5 rounded-lg space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-neutral-400">Selected Seats:</span>
                  <span className="font-semibold text-white">
                    {holdData?.seatCount || 0} seat(s)
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-neutral-400">Subtotal:</span>
                  <span className="font-bold text-white text-sm">₹{baseTotal.toFixed(2)}</span>
                </div>
                {pointsDiscount > 0 && (
                  <div className="flex justify-between text-green-400 font-semibold">
                    <span>Points Discount (-{pointsDiscount} pts):</span>
                    <span>- ₹{pointsDiscount.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between pt-1 border-t border-neutral-700/60 text-sm">
                  <span className="text-neutral-300 font-medium">Total to Pay:</span>
                  <span className="text-base font-black text-green-400">
                    ₹{payableAmount.toFixed(2)}
                  </span>
                </div>
              </div>

              {/* Add snacks section */}
              {foodItems.length > 0 && !isExpired && (
                <div className="space-y-2">
                  <h3 className="text-xs uppercase font-semibold text-neutral-400 tracking-wider">
                    Add Snacks & Drinks (Optional)
                  </h3>
                  <div className="grid grid-cols-2 gap-2">
                    {foodItems.slice(0, 4).map((food) => (
                      <div
                        key={food.item_id}
                        className="bg-neutral-800/40 border border-neutral-800 p-2 rounded-lg flex items-center justify-between text-xs"
                      >
                        <div className="min-w-0 pr-1">
                          <div className="font-medium text-white truncate">{food.name}</div>
                          <div className="text-neutral-400">₹{food.price}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleAddFood(food.item_id)}
                          className="px-2 py-1 bg-neutral-700 hover:bg-neutral-600 text-white rounded text-xs transition flex-shrink-0"
                        >
                          + Add
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Form */}
              <form onSubmit={handleConfirm} className="space-y-3.5">
                {/* Coupon Code */}
                <div>
                  <label className="block text-xs uppercase font-semibold text-neutral-400 mb-1">
                    Coupon Code
                  </label>
                  <input
                    type="text"
                    value={couponCode}
                    onChange={(e) => setCouponCode(e.target.value.toUpperCase().slice(0, 20))}
                    placeholder="e.g. WELCOME10"
                    disabled={isExpired || isSubmitting}
                    className="w-full bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2 text-white uppercase text-sm focus:outline-none focus:border-red-500"
                  />
                  {couponError && (
                    <p className="text-xs text-amber-400 mt-1">{couponError}</p>
                  )}
                </div>

                {/* Redeem Points Option (Stacked with Coupon) */}
                {loyaltyBalance > 0 && !isExpired && (
                  <div className="bg-amber-950/20 border border-amber-500/30 rounded-xl p-3 flex items-center justify-between transition hover:border-amber-500/50">
                    <div className="flex items-center gap-2.5">
                      <input
                        id="usePointsToggle"
                        type="checkbox"
                        checked={usePoints}
                        onChange={(e) => setUsePoints(e.target.checked)}
                        className="w-4 h-4 text-red-600 bg-neutral-900 border-neutral-700 rounded focus:ring-red-500 cursor-pointer"
                      />
                      <label htmlFor="usePointsToggle" className="text-xs cursor-pointer select-none">
                        <span className="font-semibold text-white">Use My Reward Points</span>
                        <span className="block text-[11px] text-amber-300">
                          Balance: ⭐ {loyaltyBalance} pts (Save up to ₹{Math.min(loyaltyBalance, Math.floor(baseTotal))})
                        </span>
                      </label>
                    </div>
                    {usePoints && (
                      <span className="text-xs font-bold text-green-400 bg-green-950/60 border border-green-800 px-2 py-0.5 rounded">
                        -₹{pointsDiscount}
                      </span>
                    )}
                  </div>
                )}

                {/* Payment Method */}
                <div>
                  <label className="block text-xs uppercase font-semibold text-neutral-400 mb-1">
                    Select Payment Method
                  </label>
                  <div className="grid grid-cols-4 gap-2">
                    {[
                      { id: "MOCK_UPI", label: "UPI" },
                      { id: "MOCK_CARD", label: "Card" },
                      { id: "MOCK_WALLET", label: "Wallet" },
                      { id: "RAZORPAY", label: "Razorpay" },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setMethod(m.id)}
                        disabled={isExpired || isSubmitting}
                        className={`py-2 px-1 text-xs font-medium rounded-lg border transition text-center ${
                          method === m.id
                            ? "bg-red-600/20 border-red-500 text-white font-bold"
                            : "bg-neutral-800 border-neutral-700 text-neutral-400 hover:text-white"
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Submit / Action buttons */}
                <div className="pt-2 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={handleAbandon}
                    disabled={isSubmitting}
                    className="px-4 py-2 text-xs text-neutral-400 hover:text-white transition"
                  >
                    Abandon Hold
                  </button>
                  <button
                    type="submit"
                    disabled={isExpired || isSubmitting}
                    className="flex-1 py-2.5 px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold text-sm disabled:opacity-50 disabled:cursor-not-allowed transition shadow-lg shadow-red-900/40"
                  >
                    {isSubmitting ? "Processing…" : `Pay ₹${payableAmount.toFixed(2)}`}
                  </button>
                </div>
              </form>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default PaymentModel;
