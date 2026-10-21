import React, { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import Navbar from "../components/Navbar/Navbar.Component";
import Footer from "../components/Footer/Footer.Component";
import { PageSkeleton, Skeleton } from "../components/Loader/Skeleton";
import * as bookingService from "../services/bookingService";
import { listMyWaitlist, leaveWaitlist, listNotifications, markNotificationRead } from "../services/waitlistService";
import { useAuth } from "../context/Auth.context";
import { formatDay, formatTime } from "../lib/time";
import { describeApiError } from "../lib/http/errors";
import { TicketQRCode } from "../components/Ticket/TicketQRCode";

const BookingsPage = () => {
  const { isAuthenticated, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [activeTab, setActiveTab] = useState(() => searchParams.get("tab") || "bookings");

  // Bookings state
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Waitlist state
  const [waitlists, setWaitlists] = useState([]);
  const [waitlistLoading, setWaitlistLoading] = useState(false);
  const [waitlistError, setWaitlistError] = useState(null);
  const [leavingId, setLeavingId] = useState(null);

  // Notifications state
  const [notifications, setNotifications] = useState([]);
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [notificationsError, setNotificationsError] = useState(null);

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
        setBookings(data || []);
        setLoading(false);
      })
      .catch((err) => {
        const desc = describeApiError(err);
        setError(desc.message);
        setLoading(false);
      });
  };

  const loadWaitlists = () => {
    setWaitlistLoading(true);
    setWaitlistError(null);
    listMyWaitlist()
      .then((data) => {
        setWaitlists(Array.isArray(data) ? data : []);
        setWaitlistLoading(false);
      })
      .catch((err) => {
        const desc = describeApiError(err);
        setWaitlistError(desc.message);
        setWaitlistLoading(false);
      });
  };

  const loadNotifications = () => {
    setNotificationsLoading(true);
    setNotificationsError(null);
    listNotifications()
      .then((data) => {
        setNotifications(Array.isArray(data) ? data : []);
        setNotificationsLoading(false);
      })
      .catch((err) => {
        const desc = describeApiError(err);
        setNotificationsError(desc.message);
        setNotificationsLoading(false);
      });
  };

  useEffect(() => {
    const tabParam = searchParams.get("tab");
    if (tabParam && ["bookings", "waitlist", "notifications"].includes(tabParam)) {
      setActiveTab(tabParam);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      navigate("/");
      return;
    }
    if (isAuthenticated) {
      if (activeTab === "bookings") loadBookings();
      if (activeTab === "waitlist") loadWaitlists();
      if (activeTab === "notifications") loadNotifications();
    }
  }, [isAuthenticated, authLoading, navigate, activeTab]);

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  const handleLeaveWaitlist = async (waitlistId) => {
    if (!window.confirm("Leave this waitlist?")) return;
    setLeavingId(waitlistId);
    try {
      await leaveWaitlist(waitlistId);
      setWaitlists((prev) => prev.filter((w) => w.waitlist_id !== waitlistId));
    } catch (err) {
      alert(describeApiError(err).message);
    } finally {
      setLeavingId(null);
    }
  };

  const handleMarkNotificationRead = async (notificationId) => {
    try {
      await markNotificationRead(notificationId);
      setNotifications((prev) =>
        prev.map((n) => (n.notification_id === notificationId ? { ...n, is_read: true } : n))
      );
    } catch (err) {
      alert(describeApiError(err).message);
    }
  };

  const handleViewDetail = async (bookingId) => {
    setRefundInfo(null);
    setActionMessage(null);
    try {
      const detail = await bookingService.getBooking(bookingId);
      setSelectedBooking(detail);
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
        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-3xl font-black tracking-tight text-white">Customer Portal</h1>
            <p className="text-sm text-neutral-400">View ticket history, waitlists, and show alerts</p>
          </div>
          <div className="flex items-center gap-2">
            {[
              { id: "bookings", label: "My Bookings" },
              { id: "waitlist", label: "My Waitlists" },
              { id: "notifications", label: "Notifications" },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => handleTabChange(tab.id)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
                  activeTab === tab.id
                    ? "bg-red-600 text-white shadow-md shadow-red-950/40"
                    : "bg-neutral-900 text-neutral-400 hover:text-white border border-neutral-800"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* TAB 1: BOOKINGS */}
        {activeTab === "bookings" && (
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm uppercase font-bold text-neutral-400 tracking-wider">
                Tickets & Reservations ({bookings.length})
              </h2>
              <button
                onClick={loadBookings}
                className="text-xs bg-neutral-800 hover:bg-neutral-700 px-3 py-1 rounded-lg text-neutral-300 transition"
              >
                Refresh
              </button>
            </div>

            {loading ? (
              <div className="py-24 flex justify-center">
                <PageSkeleton />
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
                          {booking.status === "CONFIRMED" ? "View Details & QR" : "View Details"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: WAITLISTS */}
        {activeTab === "waitlist" && (
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm uppercase font-bold text-neutral-400 tracking-wider">
                Active Waitlist Positions ({waitlists.length})
              </h2>
              <button
                onClick={loadWaitlists}
                className="text-xs bg-neutral-800 hover:bg-neutral-700 px-3 py-1 rounded-lg text-neutral-300 transition"
              >
                Refresh
              </button>
            </div>

            {waitlistLoading ? (
              <div className="py-24 flex justify-center">
                <Skeleton className="h-24 w-full" label="Loading booking data" />
              </div>
            ) : waitlistError ? (
              <div className="bg-red-950/60 border border-red-800 p-6 rounded-xl text-center space-y-3">
                <p className="text-red-300">{waitlistError}</p>
                <button onClick={loadWaitlists} className="px-4 py-2 bg-neutral-800 rounded-lg text-xs">
                  Try Again
                </button>
              </div>
            ) : waitlists.length === 0 ? (
              <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-12 text-center space-y-4">
                <div className="text-4xl">🎟️</div>
                <h3 className="text-base font-bold text-white">No active waitlist positions</h3>
                <p className="text-xs text-neutral-400 max-w-md mx-auto">
                  When popular shows sell out, join the waitlist from the movie page. If seats become available due to cancellations or expired locks, you'll be automatically notified.
                </p>
                <Link
                  to="/"
                  className="inline-block px-5 py-2 bg-red-600 hover:bg-red-700 text-white font-semibold rounded-lg text-xs transition"
                >
                  Browse Shows
                </Link>
              </div>
            ) : (
              <div className="space-y-3">
                {waitlists.map((entry) => (
                  <div
                    key={entry.waitlist_id}
                    className="bg-neutral-900 border border-neutral-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-3">
                        <span className="font-bold text-base text-white">{entry.movie_title || `Show #${entry.show_id}`}</span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-950 border border-blue-800 text-blue-300">
                          {entry.status || "QUEUED"}
                        </span>
                      </div>
                      <p className="text-xs text-neutral-400">
                        Requested: <strong className="text-white">{entry.seats_wanted} seat(s)</strong> • Show ID #{entry.show_id}
                      </p>
                      <div className="flex items-center gap-2 text-xs font-semibold text-amber-400 pt-1">
                        <span>Queue Position:</span>
                        <span className="bg-amber-500/10 border border-amber-500/30 px-2 py-0.5 rounded text-amber-300 font-mono">
                          #{entry.position_in_queue || 1}
                        </span>
                      </div>
                    </div>

                    <button
                      disabled={leavingId === entry.waitlist_id}
                      onClick={() => handleLeaveWaitlist(entry.waitlist_id)}
                      className="px-3.5 py-1.5 bg-neutral-800 hover:bg-red-950 hover:text-red-300 hover:border-red-800 border border-neutral-700 text-xs font-semibold rounded-lg transition"
                    >
                      {leavingId === entry.waitlist_id ? "Leaving…" : "Leave Waitlist"}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: NOTIFICATIONS */}
        {activeTab === "notifications" && (
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm uppercase font-bold text-neutral-400 tracking-wider">
                Notifications & Show Reminders ({notifications.length})
              </h2>
              <button
                onClick={loadNotifications}
                className="text-xs bg-neutral-800 hover:bg-neutral-700 px-3 py-1 rounded-lg text-neutral-300 transition"
              >
                Refresh
              </button>
            </div>

            {notificationsLoading ? (
              <div className="py-24 flex justify-center">
                <Skeleton className="h-24 w-full" label="Loading booking data" />
              </div>
            ) : notificationsError ? (
              <div className="bg-red-950/60 border border-red-800 p-6 rounded-xl text-center space-y-3">
                <p className="text-red-300">{notificationsError}</p>
                <button onClick={loadNotifications} className="px-4 py-2 bg-neutral-800 rounded-lg text-xs">
                  Try Again
                </button>
              </div>
            ) : notifications.length === 0 ? (
              <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-12 text-center space-y-3">
                <div className="text-4xl">🔔</div>
                <h3 className="text-base font-bold text-white">No notifications</h3>
                <p className="text-xs text-neutral-400">
                  You're all caught up! Automatic show reminders and waitlist alerts will appear here.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {notifications.map((notif) => (
                  <div
                    key={notif.notification_id}
                    className={`border rounded-xl p-4 flex items-start justify-between gap-4 transition ${
                      !notif.is_read
                        ? "bg-red-950/20 border-red-800/80 shadow-sm"
                        : "bg-neutral-900 border-neutral-800"
                    }`}
                  >
                    <div className="space-y-1 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-neutral-800 border border-neutral-700 text-neutral-300 uppercase">
                          {notif.type || "REMINDER"}
                        </span>
                        {!notif.is_read && (
                          <span className="text-[9px] bg-red-600 text-white font-bold px-1.5 py-0.5 rounded">
                            NEW
                          </span>
                        )}
                        <span className="text-[11px] text-neutral-500 ml-auto">
                          {new Date(notif.created_at).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-xs text-neutral-200 leading-relaxed pt-1">{notif.message}</p>
                    </div>

                    {!notif.is_read && (
                      <button
                        onClick={() => handleMarkNotificationRead(notif.notification_id)}
                        className="text-[11px] text-red-400 hover:text-red-300 border border-red-900/60 hover:bg-red-950/40 px-2.5 py-1 rounded font-medium transition flex-shrink-0"
                      >
                        Mark Read
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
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
                  className="text-neutral-400 hover:text-white p-1 rounded"
                >
                  ✕
                </button>
              </div>

              {actionMessage && (
                <div className="bg-green-950/80 border border-green-800 text-green-300 p-3 rounded-lg text-xs">
                  {actionMessage}
                </div>
              )}

              {/* QR Code for Confirmed Booking */}
              {selectedBooking.ticket_code && selectedBooking.status === "CONFIRMED" && (
                <TicketQRCode
                  value={selectedBooking.ticket_code}
                  movieTitle={selectedBooking.movie_name}
                  theatreName={selectedBooking.theatre_name}
                  size={140}
                />
              )}

              {/* Status and details */}
              <div className="grid grid-cols-2 gap-3 text-xs bg-neutral-950/60 p-4 rounded-xl border border-neutral-800">
                <div>
                  <span className="text-neutral-500 block">Show Time:</span>
                  <span className="font-semibold text-white">
                    {formatDay(new Date(selectedBooking.starts_at))} at{" "}
                    {formatTime(new Date(selectedBooking.starts_at))}
                  </span>
                </div>
                <div>
                  <span className="text-neutral-500 block">Status:</span>
                  <span className="font-bold text-green-400">{selectedBooking.status}</span>
                </div>
                <div>
                  <span className="text-neutral-500 block">Total Paid:</span>
                  <span className="font-bold text-white">₹{selectedBooking.total_amount}</span>
                </div>
                <div>
                  <span className="text-neutral-500 block">Ticket Code:</span>
                  <span className="font-mono text-amber-400 font-semibold select-all">
                    {selectedBooking.ticket_code || "N/A"}
                  </span>
                </div>
              </div>

              {/* Seats Breakdown */}
              <div className="space-y-2">
                <h3 className="text-xs uppercase font-semibold text-neutral-400">Booked Seats</h3>
                <div className="divide-y divide-neutral-800 border border-neutral-800 rounded-lg overflow-hidden bg-neutral-950/40">
                  {selectedBooking.seats?.map((st, idx) => (
                    <div key={idx} className="flex justify-between p-2.5 text-xs">
                      <span className="font-bold text-white">
                        Row {st.row_label} • Seat {st.seat_number} ({st.tier_name})
                      </span>
                      <span className="font-mono text-neutral-300">₹{st.price_paid}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Cancellation & Refund Section */}
              {selectedBooking.status === "CONFIRMED" && (
                <div className="border-t border-neutral-800 pt-4 space-y-3">
                  <h3 className="text-sm font-bold text-neutral-300">Cancel & Refund</h3>
                  {refundInfo && (
                    <p className="text-xs text-neutral-400">
                      Estimated Refund: <strong className="text-green-400">₹{refundInfo.refund_amount}</strong> ({refundInfo.refund_percent}%)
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
