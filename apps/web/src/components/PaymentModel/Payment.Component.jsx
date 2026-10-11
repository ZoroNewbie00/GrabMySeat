import React, { useState, useEffect } from "react";
import { useCountdown } from "../../hooks/useCountdown";
import * as bookingService from "../../services/bookingService";
import * as catalogService from "../../services/catalogService";
import { describeApiError } from "../../lib/http/errors";
import { environment } from "../../config/env";

export const PaymentModel = ({
  isOpen,
  onClose,
  holdData, // { bookingId, showId, lockedUntil, totalAmount, seatCount, movieName, theatreName }
  onSuccess,
}) => {
  const [couponCode, setCouponCode] = useState("");
  const [method, setMethod] = useState("MOCK_UPI");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const [couponError, setCouponError] = useState(null);
  const [confirmedBooking, setConfirmedBooking] = useState(null);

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

  // Load food items
  useEffect(() => {
    if (!isOpen) return;
    catalogService.listFood().then(setFoodItems).catch(() => {});
  }, [isOpen]);

  // Countdown timer
  const { formatted: countdownText, isExpired } = useCountdown(
    holdData?.lockedUntil,
    () => {
      setErrorMessage("Your seat hold has expired. Please select your seats again.");
    }
  );

  if (!isOpen) return null;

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
          amount: Math.round(Number(currentTotal || 0) * 100),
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
        await bookingService.cancelBooking(holdData.bookingId, "Customer abandoned checkout");
      } catch {
        // Tolerates 404/expired
      }
    }
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="relative w-full max-w-lg bg-neutral-900 border border-neutral-800 rounded-xl shadow-2xl p-6 text-white max-h-[90vh] flex flex-col">
        {/* Ticket Confirmed Screen */}
        {confirmedBooking ? (
          <div className="text-center py-6 space-y-4">
            <div className="w-16 h-16 bg-green-900/60 border border-green-500 text-green-400 rounded-full flex items-center justify-center mx-auto text-2xl font-bold">
              ✓
            </div>
            <h2 className="text-2xl font-bold text-white">Booking Confirmed!</h2>
            <p className="text-sm text-neutral-400">
              Your tickets are confirmed and ready.
            </p>

            <div className="bg-neutral-800/80 border border-neutral-700 p-4 rounded-lg text-left space-y-2 font-mono text-sm">
              <div className="flex justify-between">
                <span className="text-neutral-400">Booking ID:</span>
                <span className="font-bold text-white">#{confirmedBooking.booking_id}</span>
              </div>
              {confirmedBooking.ticket_code && (
                <div className="flex justify-between items-center bg-neutral-900 p-2 rounded border border-neutral-700">
                  <span className="text-neutral-400">Ticket Code:</span>
                  <span className="text-xs font-bold text-amber-400 select-all">
                    {confirmedBooking.ticket_code}
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-neutral-400">Total Paid:</span>
                <span className="font-bold text-green-400">₹{confirmedBooking.total_paid}</span>
              </div>
              {confirmedBooking.discount && confirmedBooking.discount !== "0.00" && (
                <div className="flex justify-between text-xs text-neutral-400">
                  <span>Discount:</span>
                  <span>- ₹{confirmedBooking.discount}</span>
                </div>
              )}
            </div>

            <button
              onClick={onClose}
              className="w-full py-3 bg-red-600 hover:bg-red-700 text-white font-semibold rounded-lg transition"
            >
              Done
            </button>
          </div>
        ) : (
          <>
            {/* Header */}
            <div className="flex items-start justify-between pb-4 border-b border-neutral-800">
              <div>
                <h2 className="text-xl font-bold text-white">Complete Booking</h2>
                <p className="text-sm text-neutral-400">
                  {holdData?.movieName || "Movie"} • {holdData?.theatreName || "Cinema"}
                </p>
              </div>

              {/* Countdown badge */}
              <div
                className={`px-3 py-1 rounded-full text-xs font-mono font-bold flex items-center gap-1.5 ${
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
            <div className="flex-1 overflow-y-auto py-4 space-y-5">
              {/* Hold summary */}
              <div className="bg-neutral-800/60 border border-neutral-800 p-4 rounded-lg space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-neutral-400">Selected Seats:</span>
                  <span className="font-semibold text-white">
                    {holdData?.seatCount || 0} seat(s)
                  </span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-neutral-400">Amount:</span>
                  <span className="text-lg font-bold text-white">₹{currentTotal}</span>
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
                        className="bg-neutral-800/40 border border-neutral-800 p-2.5 rounded-lg flex items-center justify-between text-xs"
                      >
                        <div>
                          <div className="font-medium text-white">{food.name}</div>
                          <div className="text-neutral-400">₹{food.price}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleAddFood(food.item_id)}
                          className="px-2 py-1 bg-neutral-700 hover:bg-neutral-600 text-white rounded text-xs transition"
                        >
                          + Add
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Form */}
              <form onSubmit={handleConfirm} className="space-y-4">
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
                            ? "bg-red-600/20 border-red-500 text-white"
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
                    className="px-4 py-2.5 text-sm text-neutral-400 hover:text-white transition"
                  >
                    Abandon Hold
                  </button>
                  <button
                    type="submit"
                    disabled={isExpired || isSubmitting}
                    className="flex-1 py-2.5 px-4 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold text-sm disabled:opacity-50 disabled:cursor-not-allowed transition shadow-lg shadow-red-900/40"
                  >
                    {isSubmitting ? "Processing…" : `Pay ₹${currentTotal}`}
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
