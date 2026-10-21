import React, { useEffect, useState, useRef, useCallback } from "react";
import { useParams, Link } from "react-router-dom";
import Navbar from "../components/Navbar/Navbar.Component";
import MovieHero from "../components/MovieHero/MovieHero.Component";
import Cast from "../components/Cast/Cast.Component";
import SeatMatrix from "../components/Seats/SeatMatrix.Component";
import PaymentModel from "../components/PaymentModel/Payment.Component";
import Footer from "../components/Footer/Footer.Component";
import { PageSkeleton } from "../components/Loader/Skeleton";
import RelatedMovies from "../components/RelatedMovies/RelatedMovies.Component";
import * as catalogService from "../services/catalogService";
import { useSeats } from "../hooks/useSeats";
import { useHold } from "../context/Hold.context";
import { useAuth } from "../context/Auth.context";
import { formatTime, formatDay } from "../lib/time";
import { describeApiError } from "../lib/http/errors";
import { joinWaitlist } from "../services/waitlistService";
import CustomModal from "../components/Modal/Modal.Component";
import { getRelatedMovies } from "../lib/recommendations";

export function seatLockErrorMessage(error) {
  const description = describeApiError(error);
  return description.action === "refresh-seats"
    ? "Those seats were just taken by another customer. The seat map has been refreshed; please choose again."
    : description.message;
}

const MoviePage = () => {
  const { id } = useParams();
  const movieId = Number(id);

  const [movie, setMovie] = useState(null);
  const [shows, setShows] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [allMovies, setAllMovies] = useState([]);
  const [degraded, setDegraded] = useState({ shows: false, reviews: false });
  const [selectedCity, setSelectedCity] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Review submission state
  const [reviewRating, setReviewRating] = useState(10);
  const [reviewComment, setReviewComment] = useState("");
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewError, setReviewError] = useState(null);
  const [reviewSuccess, setReviewSuccess] = useState(false);

  // Seat picking & hold modal state
  const [activeShow, setActiveShow] = useState(null);
  const [isSeatModalOpen, setIsSeatModalOpen] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [isLocking, setIsLocking] = useState(false);
  const [lockError, setLockError] = useState(null);
  const [authRequest, setAuthRequest] = useState(0);

  // Waitlist modal state
  const [waitlistShow, setWaitlistShow] = useState(null);
  const [waitlistSeats, setWaitlistSeats] = useState(2);
  const [waitlistTier, setWaitlistTier] = useState(1);
  const [waitlistSubmitting, setWaitlistSubmitting] = useState(false);
  const [waitlistMessage, setWaitlistMessage] = useState(null);
  const [waitlistError, setWaitlistError] = useState(null);

  const { isAuthenticated } = useAuth();
  const { activeHold, lockSeats } = useHold();

  const showtimesRef = useRef(null);

  // Load movie details, shows, and reviews
  useEffect(() => {
    let isCurrent = true;
    setLoading(true);
    setError(null);

    Promise.all([
      catalogService.moviePageData(movieId, selectedCity ? { city: selectedCity } : {}),
      catalogService.listMovies(),
    ])
      .then(([pageData, moviesData]) => {
        const { movie: movieData, shows: showsData, reviews: reviewsData, degraded: degradedData } = pageData;
        if (isCurrent) {
          setMovie(movieData);
          setShows(showsData);
          setReviews(reviewsData);
          setAllMovies(moviesData);
          setDegraded(degradedData);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (isCurrent) {
          const desc = describeApiError(err);
          setError(desc.message);
          setDegraded({ shows: false, reviews: false });
          setLoading(false);
        }
      });

    return () => {
      isCurrent = false;
    };
  }, [movieId, selectedCity]);

  const reloadShows = useCallback(async () => {
    try {
      const showsData = await catalogService.movieShows(
        movieId,
        selectedCity ? { city: selectedCity } : {}
      );
      if (Array.isArray(showsData)) {
        setShows(showsData);
      }
    } catch {}
  }, [movieId, selectedCity]);

  // Real-time seat decrement and shows update when any booking is confirmed
  useEffect(() => {
    const handleBookingConfirmed = (e) => {
      const detail = e?.detail;
      const targetShowId = detail?.showId || detail?.show_id;
      if (targetShowId) {
        const count = Number(detail.seatCount) || 1;
        setShows((prevShows) =>
          prevShows.map((s) =>
            Number(s.show_id) === Number(targetShowId)
              ? { ...s, available: Math.max(0, (s.available ?? 100) - count) }
              : s
          )
        );
      }
      reloadShows();
    };

    window.addEventListener("booking-confirmed", handleBookingConfirmed);
    return () => window.removeEventListener("booking-confirmed", handleBookingConfirmed);
  }, [reloadShows]);

  // Live polling for show availability so all users see real-time updates
  useEffect(() => {
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        reloadShows();
      }
    }, 4000);

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        reloadShows();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [reloadShows]);

  // Hook for seat management on active show
  const {
    seats,
    selectedIds,
    toggleSeat,
    clearSelection,
    conflictMessage,
    clearConflict,
    connectionStatus,
    showHeader,
    refreshSeats,
    counts,
  } = useSeats(activeShow?.show_id || null);

  // Sync live seat counts from seat map / SSE into the shows cards in real time
  useEffect(() => {
    if (activeShow?.show_id && counts?.available !== undefined && seats.length > 0) {
      setShows((prev) =>
        prev.map((s) =>
          Number(s.show_id) === Number(activeShow.show_id)
            ? { ...s, available: counts.available, locked: counts.locked, booked: counts.booked }
            : s
        )
      );
    }
  }, [activeShow?.show_id, counts, seats.length]);

  const handleBookTicketsClick = () => {
    if (showtimesRef.current) {
      showtimesRef.current.scrollIntoView({ behavior: "smooth" });
    }
  };

  const handleSelectShow = (show) => {
    setActiveShow(show);
    clearSelection();
    setIsSeatModalOpen(true);
  };

  const handleProceedToLock = async () => {
    if (!activeShow || selectedIds.length === 0 || isLocking) return;
    if (!isAuthenticated) {
      setAuthRequest((value) => value + 1);
      return;
    }
    setIsLocking(true);
    setLockError(null);

    try {
      const showTimeStr = activeShow?.starts_at
        ? `${formatDay(new Date(activeShow.starts_at))} at ${formatTime(new Date(activeShow.starts_at))}`
        : "";
      await lockSeats(activeShow.show_id, selectedIds, {}, {
        movieName: movie?.title || "Movie",
        theatreName: activeShow.theatre_name || "Cinema",
        showTime: showTimeStr,
      });
      // Immediately reflect held seats in show availability
      setShows((prev) =>
        prev.map((s) =>
          Number(s.show_id) === Number(activeShow.show_id)
            ? { ...s, available: Math.max(0, (s.available ?? 100) - selectedIds.length) }
            : s
        )
      );
      setIsSeatModalOpen(false);
      setIsCheckoutOpen(true);
    } catch (err) {
      setLockError(seatLockErrorMessage(err));
      clearSelection();
      await refreshSeats();
    } finally {
      setIsLocking(false);
    }
  };

  const handleReviewSubmit = async (e) => {
    e.preventDefault();
    if (!isAuthenticated || reviewSubmitting) return;

    setReviewSubmitting(true);
    setReviewError(null);
    setReviewSuccess(false);

    try {
      await catalogService.addReview(movieId, {
        rating: Number(reviewRating),
        comment: reviewComment.trim() || undefined,
      });
      setReviewSuccess(true);
      setReviewComment("");
      // Refresh reviews
      const updated = await catalogService.movieReviews(movieId);
      setReviews(updated);
    } catch (err) {
      const desc = describeApiError(err);
      if (err.code === "FORBIDDEN" || err.status === 403) {
        setReviewError(
          err.message && err.message !== "You don't have access to this." && err.message !== "You are not allowed to do that."
            ? err.message
            : "Review requires a confirmed booking for this movie. Only verified audience members can post reviews."
        );
      } else {
        setReviewError(desc.message);
      }
    } finally {
      setReviewSubmitting(false);
    }
  };

  const handleJoinWaitlistSubmit = async (e) => {
    e.preventDefault();
    if (!waitlistShow) return;
    if (!isAuthenticated) {
      setAuthRequest((value) => value + 1);
      return;
    }
    setWaitlistSubmitting(true);
    setWaitlistError(null);
    setWaitlistMessage(null);
    try {
      const res = await joinWaitlist(waitlistShow.show_id, {
        seatsWanted: Number(waitlistSeats),
        tierId: Number(waitlistTier),
      });
      setWaitlistMessage(
        `Successfully joined waitlist (Queue ID: #${res.waitlist_id || "confirmed"}). Track your position in My Bookings → My Waitlists!`
      );
    } catch (err) {
      const desc = describeApiError(err);
      setWaitlistError(desc.message);
    } finally {
      setWaitlistSubmitting(false);
    }
  };

  // Group shows by theatre (with city name when viewing all cities)
  const showsByTheatre = shows.reduce((acc, show) => {
    const theatre = show.theatre_name
      ? (!selectedCity && show.city_name ? `${show.theatre_name} — ${show.city_name}` : show.theatre_name)
      : "Cinema";
    if (!acc[theatre]) {
      acc[theatre] = [];
    }
    acc[theatre].push(show);
    return acc;
  }, {});

  return (
    <div className="min-h-screen bg-neutral-950 text-white flex flex-col">
      <Navbar selectedCity={selectedCity} onSelectCity={setSelectedCity} />
      <CustomModal trigger={false} openRequest={authRequest} />

      <main className="flex-1">
        {loading ? (
          <div className="container mx-auto px-4 md:px-8 py-10">
            <PageSkeleton />
          </div>
        ) : error ? (
          <div className="container mx-auto px-4 py-20 text-center space-y-4">
            <p className="text-red-400">{error}</p>
            <Link
              to="/"
              className="inline-block px-4 py-2 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-sm"
            >
              Back to Movies
            </Link>
          </div>
        ) : movie ? (
          <>
            {/* Movie Hero Section */}
            <MovieHero movie={movie} onBookTickets={handleBookTicketsClick} />

            <div className="container mx-auto px-4 md:px-8 py-10 space-y-12 max-w-6xl">
              {/* Synopsis */}
              {movie.overview && (
                <section className="space-y-2">
                  <h2 className="text-xl font-bold text-white">About the Movie</h2>
                  <p className="text-neutral-300 text-sm md:text-base leading-relaxed">
                    {movie.overview}
                  </p>
                </section>
              )}

              {/* Showtimes Picker */}
              <section ref={showtimesRef} className="space-y-6 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-800 pb-3">
                  <div>
                    <h2 className="text-2xl font-black text-white">Showtimes & Theatres</h2>
                    <p className="text-xs text-neutral-400">
                      {selectedCity ? `Showing screenings in ${selectedCity}` : "Showing all screenings across all cities"}
                    </p>
                  </div>
                </div>

                {Object.keys(showsByTheatre).length === 0 ? (
                  <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-8 text-center text-neutral-400">
                    {degraded.shows
                      ? "Showtimes are temporarily unavailable. Please try again shortly."
                      : `No upcoming shows scheduled for this movie in ${selectedCity ? selectedCity : "any city"}.`}
                  </div>
                ) : (
                  <div className="space-y-4">
                    {Object.entries(showsByTheatre).map(([theatreName, theatreShows]) => (
                      <div
                        key={theatreName}
                        className="bg-neutral-900/80 border border-neutral-800 rounded-xl p-5 space-y-3"
                      >
                        <div className="flex items-center justify-between">
                          <h3 className="font-bold text-base text-white">{theatreName}</h3>
                          <span className="text-xs text-neutral-400">
                            {theatreShows[0]?.city_name} • {theatreShows[0]?.screen_name}
                          </span>
                        </div>

                        <div className="flex flex-wrap gap-3 pt-2">
                          {theatreShows.map((show) => {
                            const startsDate = new Date(show.starts_at);
                            const isSoldOut = show.available === 0;
                            return (
                              <div key={show.show_id} className="flex flex-col gap-1">
                                <button
                                  onClick={() => handleSelectShow(show)}
                                  className={`group border rounded-lg px-4 py-2 text-left transition transform active:scale-95 ${
                                    isSoldOut
                                      ? "border-neutral-800 bg-neutral-900/60 opacity-60 hover:opacity-100"
                                      : "border-neutral-700 bg-neutral-800/80 hover:bg-red-600 hover:border-red-500"
                                  }`}
                                >
                                  <div className="text-sm font-bold text-white">
                                    {formatTime(startsDate)}
                                  </div>
                                  <div className={`text-[10px] ${isSoldOut ? "text-red-400 font-semibold" : "text-neutral-400 group-hover:text-red-100"}`}>
                                    {isSoldOut ? "SOLD OUT" : `${formatDay(startsDate)} • ${show.available} seats left`}
                                  </div>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setWaitlistShow(show);
                                    setWaitlistError(null);
                                    setWaitlistMessage(null);
                                  }}
                                  className="text-[10px] text-neutral-400 hover:text-amber-400 transition text-center py-0.5"
                                >
                                  🎟️ Waitlist
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Cast & Crew */}
              {movie.cast && movie.cast.length > 0 && (
                <section className="space-y-4">
                  <h2 className="text-xl font-bold text-white">Top Cast</h2>
                  <div className="flex flex-wrap gap-4 overflow-x-auto pb-2">
                    {movie.cast.map((member, idx) => (
                      <Cast
                        key={idx}
                        name={member.name}
                        role={member.role}
                        image={member.image}
                        imdbId={member.imdb_id}
                      />
                    ))}
                  </div>
                </section>
              )}

              <RelatedMovies movies={getRelatedMovies(allMovies, movie)} />

              {/* Audience Reviews & Add Review */}
              <section className="space-y-6 pt-4 border-t border-neutral-800">
                <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-xl font-bold text-white">User Reviews</h2>
                    <p className="text-xs text-neutral-400">
                      Ratings from verified audience members
                    </p>
                  </div>
                </div>

                {/* Add Review Form */}
                {isAuthenticated ? (
                  <form
                    onSubmit={handleReviewSubmit}
                    className="bg-neutral-900 border border-neutral-800 rounded-xl p-5 space-y-4"
                  >
                    <div className="flex flex-col gap-1">
                      <h3 className="text-sm font-semibold text-white">Post a Review</h3>
                      <p className="text-xs text-neutral-400">
                        Only viewers with a confirmed booking for this movie can submit a review.
                      </p>
                    </div>
                    {reviewError && (
                      <div className="bg-red-950/80 border border-red-800 text-red-200 text-xs p-2 rounded">
                        {reviewError}
                      </div>
                    )}
                    {reviewSuccess && (
                      <div className="bg-green-950/80 border border-green-800 text-green-200 text-xs p-2 rounded">
                        Review submitted successfully!
                      </div>
                    )}
                    <div className="flex items-center gap-4">
                      <label className="text-xs text-neutral-400">Rating (1-10):</label>
                      <select
                        value={reviewRating}
                        onChange={(e) => setReviewRating(Number(e.target.value))}
                        className="bg-neutral-800 border border-neutral-700 text-white rounded px-2.5 py-1 text-sm"
                      >
                        {[10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((n) => (
                          <option key={n} value={n}>
                            {n} ★
                          </option>
                        ))}
                      </select>
                    </div>
                    <textarea
                      rows={3}
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value.slice(0, 1000))}
                      placeholder="Share your thoughts about this movie (optional)..."
                      className="w-full bg-neutral-800 border border-neutral-700 rounded-lg p-3 text-sm text-white placeholder-neutral-500 focus:outline-none focus:border-red-500"
                    />
                    <button
                      type="submit"
                      disabled={reviewSubmitting}
                      className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-50 transition"
                    >
                      {reviewSubmitting ? "Submitting…" : "Submit Review"}
                    </button>
                  </form>
                ) : (
                  <div className="bg-neutral-900/60 border border-neutral-800 rounded-lg p-4 text-xs text-neutral-400">
                    Sign in to post a review for this movie.
                  </div>
                )}

                {/* Reviews List */}
                <div className="space-y-3">
                  {reviews.length === 0 ? (
                    <p className="text-sm text-neutral-500">No reviews yet.</p>
                  ) : (
                    reviews.map((rev) => (
                      <div
                        key={rev.review_id}
                        className="bg-neutral-900 border border-neutral-800/80 rounded-lg p-4 space-y-1.5"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-white">{rev.reviewer}</span>
                          <span className="text-amber-400 font-bold">★ {rev.rating}/10</span>
                        </div>
                        {rev.comment && (
                          <p className="text-xs text-neutral-300 leading-relaxed">
                            {rev.comment}
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </section>
            </div>

            {/* Seat Matrix Modal */}
            {isSeatModalOpen && activeShow && (
              <SeatMatrix
                seats={seats}
                selectedIds={selectedIds}
                onToggleSeat={toggleSeat}
                conflictMessage={conflictMessage}
                onClearConflict={() => {
                  clearConflict();
                  setLockError(null);
                }}
                lockError={lockError}
                connectionStatus={connectionStatus}
                showHeader={showHeader}
                onProceed={handleProceedToLock}
                isLocking={isLocking}
                onClose={() => setIsSeatModalOpen(false)}
                counts={counts}
              />
            )}

            {/* Checkout / Payment Modal */}
            {isCheckoutOpen && activeHold && (
              <PaymentModel
                isOpen={isCheckoutOpen}
                holdData={{
                  ...activeHold,
                  showId: activeShow?.show_id || activeHold.showId,
                  movieName: movie?.title || activeHold.movieName,
                  theatreName: activeShow?.theatre_name || activeHold.theatreName,
                  showTime: activeShow?.starts_at
                    ? `${formatDay(new Date(activeShow.starts_at))} at ${formatTime(new Date(activeShow.starts_at))}`
                    : activeHold.showTime,
                  venue: activeShow?.theatre_name || activeHold.theatreName,
                  seatCount: activeHold.seatCount || selectedIds.length || 1,
                }}
                onClose={() => {
                  setIsCheckoutOpen(false);
                  refreshSeats();
                  reloadShows();
                }}
                onAbandon={() => {
                  setIsCheckoutOpen(false);
                  refreshSeats();
                  reloadShows();
                }}
                onSuccess={() => {
                  const bookedCount = selectedIds.length || activeHold.seatCount || 1;
                  const targetId = activeShow?.show_id || activeHold.showId;
                  if (targetId) {
                    setShows((prev) =>
                      prev.map((s) =>
                        Number(s.show_id) === Number(targetId)
                          ? { ...s, available: Math.max(0, (s.available ?? 100) - bookedCount) }
                          : s
                      )
                    );
                  }
                  refreshSeats();
                  reloadShows();
                }}
              />
            )}

            {/* Waitlist Modal */}
            {waitlistShow && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto">
                <div className="relative w-full max-w-md bg-neutral-900 border border-neutral-800 rounded-xl shadow-2xl p-6 text-white space-y-4">
                  <div className="flex items-start justify-between pb-3 border-b border-neutral-800">
                    <div>
                      <h3 className="text-lg font-bold text-white">Join Show Waitlist</h3>
                      <p className="text-xs text-neutral-400">
                        {waitlistShow.theatre_name || "Theatre"} • {formatTime(new Date(waitlistShow.starts_at))}
                      </p>
                    </div>
                    <button
                      onClick={() => setWaitlistShow(null)}
                      className="text-neutral-400 hover:text-white p-1 rounded"
                    >
                      ✕
                    </button>
                  </div>

                  {waitlistError && (
                    <div className="bg-red-950/80 border border-red-800 text-red-200 text-xs p-3 rounded-lg">
                      {waitlistError}
                    </div>
                  )}

                  {waitlistMessage ? (
                    <div className="space-y-4 py-2">
                      <div className="bg-green-950/80 border border-green-800 text-green-300 text-xs p-3 rounded-lg">
                        {waitlistMessage}
                      </div>
                      <div className="flex justify-between items-center pt-2">
                        <Link
                          to="/bookings?tab=waitlist"
                          className="text-xs font-semibold text-red-400 hover:text-red-300"
                        >
                          Go to My Waitlists →
                        </Link>
                        <button
                          onClick={() => setWaitlistShow(null)}
                          className="px-4 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-xs font-semibold rounded-lg"
                        >
                          Done
                        </button>
                      </div>
                    </div>
                  ) : (
                    <form onSubmit={handleJoinWaitlistSubmit} className="space-y-4">
                      <p className="text-xs text-neutral-300 leading-relaxed">
                        If seats become available from order cancellations or expired locks, attendees in the waitlist queue are automatically promoted and notified.
                      </p>

                      <div className="space-y-3 bg-neutral-950/60 p-4 rounded-xl border border-neutral-800">
                        <div>
                          <label className="block text-xs font-semibold text-neutral-400 mb-1">
                            Seats Wanted (1 - 10):
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={10}
                            required
                            value={waitlistSeats}
                            onChange={(e) => setWaitlistSeats(Math.max(1, Math.min(10, Number(e.target.value))))}
                            className="w-full bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-neutral-400 mb-1">
                            Preferred Tier:
                          </label>
                          <select
                            value={waitlistTier}
                            onChange={(e) => setWaitlistTier(Number(e.target.value))}
                            className="w-full bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white"
                          >
                            <option value={1}>Standard Tier</option>
                            <option value={2}>Premium Tier</option>
                          </select>
                        </div>
                      </div>

                      <div className="flex gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => setWaitlistShow(null)}
                          className="flex-1 py-2 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-xs font-semibold rounded-lg transition"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={waitlistSubmitting}
                          className="flex-1 py-2 bg-red-600 hover:bg-red-500 text-white text-xs font-semibold rounded-lg transition disabled:opacity-50"
                        >
                          {waitlistSubmitting ? "Joining…" : "Confirm Waitlist"}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              </div>
            )}
          </>
        ) : null}
      </main>

      <Footer />
    </div>
  );
};

export default MoviePage;
