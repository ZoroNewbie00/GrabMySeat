import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Navbar from "../components/Navbar/Navbar.Component";
import Footer from "../components/Footer/Footer.Component";
import Loader from "../components/Loader/Loader";
import * as bookingService from "../services/bookingService";
import { useAuth } from "../context/Auth.context";
import { formatDay, formatTime } from "../lib/time";
import { describeApiError } from "../lib/http/errors";

const BookingsPage = () => {
  const { isAuthenticated, loading: authLoading } = useAuth();
  const navigate = useNavigate();

  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Modal / Detail state
  const [selectedBooking, setSelectedBooking] = useState(null);
  const [refundInfo, setRefundInfo] = useState(null);
  const [cancelReason, setCancelReason] = useState("");
  const [isCancelling, setIsCancelling] = useState(false);
  const [actionMessage, setActionMessage] = useState(null);

  const loadBookings = () => {
    setLoading(true);
    setError(null);
    bookingService
      .listBookings()
      .then((data) => {
        setBookings(data);
        setLoading(false);
      })
      .catch((err) => {
        const desc = describeApiError(err);
        setError(desc.message);
        setLoading(false);
      });
  };

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      navigate("/");
      return;
    }
    if (isAuthenticated) {
      loadBookings();
    }
  }, [isAuthenticated, authLoading, navigate]);

  const handleViewDetail = async (bookingId) => {
    setRefundInfo(null);
    setActionMessage(null);
    try {
      const detail = await bookingService.getBooking(bookingId);
      setSelectedBooking(detail);
      // If confirmed, get refund preview
      if (detail.status === "CONFIRMED") {
        try {
          const refund = await bookingService.refundPreview(bookingId);
          setRefundInfo(refund);
        } catch {}
      }
    } catch (err) {
      const desc = describeApiError(err);
      alert(desc.message);
    }
  };

  const handleCancelBooking = async () => {
    if (!selectedBooking || isCancelling) return;
    setIsCancelling(true);
    setActionMessage(null);

    try {
      const res = await bookingService.cancelBooking(
        selectedBooking.booking_id,
        cancelReason
      );
      setActionMessage(`Booking cancelled successfully. Refund: ₹${res.refund_amount} (${res.refund_percent}%).`);
      loadBookings();
      // Update selected booking status
      setSelectedBooking((prev) => ({ ...prev, status: "CANCELLED" }));
    } catch (err) {
      const desc = describeApiError(err);
      alert(desc.message);
    } finally {
      setIsCancelling(false);
    }
  };

  return (
    <div className="min-h-screen bg-neutral-950 text-white flex flex-col">
      <Navbar />

      <main className="flex-1 container mx-auto px-4 md:px-8 py-10 max-w-4xl">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-3xl font-black tracking-tight text-white">My Bookings</h1>
            <p className="text-sm text-neutral-400">View ticket history and manage reservations</p>
          </div>
          <button
            onClick={loadBookings}
            className="text-xs bg-neutral-800 hover:bg-neutral-700 px-3 py-1.5 rounded-lg text-neutral-300 transition"
          >
            Refresh
          </button>
        </div>

        {loading ? (
          <div className="py-24 flex justify-center">
            <Loader />
          </div>
        ) : error ? (
          <div className="bg-red-950/60 border border-red-800 p-6 rounded-xl text-center space-y-3">
            <p className="text-red-300">{error}</p>
            <button
              onClick={loadBookings}
              className="px-4 py-2 bg-neutral-800 rounded-lg text-xs"
            >
              Try Again
            </button>
          </div>
        ) : bookings.length === 0 ? (
          <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-12 text-center space-y-4">
            <p className="text-neutral-400">You haven't made any bookings yet.</p>
            <Link
              to="/"
              className="inline-block px-6 py-2.5 bg-red-600 hover:bg-red-700 text-white font-semibold rounded-lg text-sm transition"
            >
              Browse Movies
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {bookings.map((booking) => {
              const startsDate = new Date(booking.starts_at);
              const statusColor =
                booking.status === "CONFIRMED"
                  ? "bg-green-950 border-green-800 text-green-400"
                  : booking.status === "PENDING"
                  ? "bg-amber-950 border-amber-800 text-amber-300"
                  : booking.status === "CANCELLED"
                  ? "bg-red-950 border-red-800 text-red-400"
                  : "bg-neutral-800 border-neutral-700 text-neutral-400";

              return (
                <div
                  key={booking.booking_id}
                  className="bg-neutral-900 border border-neutral-800 rounded-xl p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 transition hover:border-neutral-700"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-3">
                      <span className="font-bold text-lg text-white">
                        {booking.movie_name}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${statusColor}`}
                      >
                        {booking.status}
                      </span>
                    </div>

                    <p className="text-xs text-neutral-400">
                      {booking.theatre_name} • {formatDay(startsDate)} at {formatTime(startsDate)}
                    </p>

                    <p className="text-xs text-neutral-500 font-mono">
                      Booking #{booking.booking_id} • {booking.seat_count} Seat(s) • Total: ₹{booking.total_amount}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 w-full md:w-auto">
                    <button
                      onClick={() => handleViewDetail(booking.booking_id)}
                      className="px-4 py-2 bg-neutral-800 hover:bg-neutral-700 text-white text-xs font-semibold rounded-lg transition"
                    >
                      View Details
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Booking Detail Modal */}
        {selectedBooking && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto">
            <div className="relative w-full max-w-lg bg-neutral-900 border border-neutral-800 rounded-xl shadow-2xl p-6 text-white space-y-5">
              <div className="flex items-start justify-between pb-3 border-b border-neutral-800">
                <div>
                  <h2 className="text-xl font-bold">{selectedBooking.movie_name}</h2>
                  <p className="text-xs text-neutral-400">
                    {selectedBooking.theatre_name} • {selectedBooking.screen_name}
                  </p>
                </div>
                <button
                  onClick={() => setSelectedBooking(null)}
                  className="text-neutral-400 hover:text-white p-1"
                >
                  ✕
                </button>
              </div>

              {actionMessage && (
                <div className="bg-green-950/80 border border-green-800 text-green-200 text-xs p-3 rounded">
                  {actionMessage}
                </div>
              )}

              {/* Ticket Details */}
              <div className="bg-neutral-800/80 border border-neutral-700 p-4 rounded-lg space-y-3 font-mono text-xs">
                <div className="flex justify-between">
                  <span className="text-neutral-400">Status:</span>
                  <span className="font-bold text-white">{selectedBooking.status}</span>
                </div>
                {selectedBooking.ticket_code && (
                  <div className="flex justify-between items-center bg-neutral-900 p-2 rounded">
                    <span className="text-neutral-400">Ticket Code:</span>
                    <span className="font-bold text-amber-400 select-all">
                      {selectedBooking.ticket_code}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-neutral-400">Total Amount:</span>
                  <span className="font-bold text-green-400">₹{selectedBooking.total_amount}</span>
                </div>

                {/* Seat lines */}
                {selectedBooking.seats && selectedBooking.seats.length > 0 && (
                  <div className="pt-2 border-t border-neutral-700 space-y-1">
                    <span className="text-neutral-400 block font-sans font-semibold text-[11px]">
                      Booked Seats:
                    </span>
                    {selectedBooking.seats.map((st, i) => (
                      <div key={i} className="flex justify-between text-neutral-300">
                        <span>
                          Row {st.row_label}, Seat {st.seat_number} ({st.tier_name})
                        </span>
                        <span>₹{st.price_paid}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Cancellation & Refund Section */}
              {selectedBooking.status === "CONFIRMED" && (
                <div className="border-t border-neutral-800 pt-4 space-y-3">
                  <h3 className="text-sm font-bold text-neutral-300">Cancel & Refund</h3>
                  {refundInfo && (
                    <p className="text-xs text-neutral-400">
                      Estimated Refund: <strong className="text-green-400">₹{refundInfo.refund_amount}</strong>
                    </p>
                  )}
                  <input
                    type="text"
                    maxLength={200}
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    placeholder="Cancellation reason (optional)..."
                    className="w-full bg-neutral-800 border border-neutral-700 rounded-lg p-2 text-xs text-white placeholder-neutral-500 focus:outline-none"
                  />
                  <button
                    disabled={isCancelling}
                    onClick={handleCancelBooking}
                    className="w-full py-2 bg-red-600/30 hover:bg-red-600 border border-red-500 text-red-200 hover:text-white text-xs font-semibold rounded-lg transition"
                  >
                    {isCancelling ? "Cancelling…" : "Confirm Cancellation"}
                  </button>
                </div>
              )}

              <button
                onClick={() => setSelectedBooking(null)}
                className="w-full py-2 bg-neutral-800 hover:bg-neutral-700 text-white text-xs font-semibold rounded-lg transition"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
};

export default BookingsPage;
