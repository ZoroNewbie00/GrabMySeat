import React, { useEffect, useState, useRef } from "react";
import { useParams, Link } from "react-router-dom";
import Navbar from "../components/Navbar/Navbar.Component";
import MovieHero from "../components/MovieHero/MovieHero.Component";
import Cast from "../components/Cast/Cast.Component";
import SeatMatrix from "../components/Seats/SeatMatrix.Component";
import PaymentModel from "../components/PaymentModel/Payment.Component";
import Footer from "../components/Footer/Footer.Component";
import Loader from "../components/Loader/Loader";
import * as catalogService from "../services/catalogService";
import { useSeats } from "../hooks/useSeats";
import { useHold } from "../context/Hold.context";
import { useAuth } from "../context/Auth.context";
import { formatTime, formatDay } from "../lib/time";
import { describeApiError } from "../lib/http/errors";

const MoviePage = () => {
  const { id } = useParams();
  const movieId = Number(id);

  const [movie, setMovie] = useState(null);
  const [shows, setShows] = useState([]);
  const [reviews, setReviews] = useState([]);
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

  const { isAuthenticated } = useAuth();
  const { activeHold, lockSeats } = useHold();

  const showtimesRef = useRef(null);

  // Load movie details, shows, and reviews
  useEffect(() => {
    let isCurrent = true;
    setLoading(true);
    setError(null);

    Promise.all([
      catalogService.movieDetail(movieId),
      catalogService.movieShows(movieId, selectedCity ? { city: selectedCity } : {}),
      catalogService.movieReviews(movieId).catch(() => []),
    ])
      .then(([movieData, showsData, reviewsData]) => {
        if (isCurrent) {
          setMovie(movieData);
          setShows(showsData);
          setReviews(reviewsData);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (isCurrent) {
          const desc = describeApiError(err);
          setError(desc.message);
          setLoading(false);
        }
      });

    return () => {
      isCurrent = false;
    };
  }, [movieId, selectedCity]);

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
  } = useSeats(activeShow?.show_id || null);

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
    setIsLocking(true);

    try {
      await lockSeats(activeShow.show_id, selectedIds);
      setIsSeatModalOpen(false);
      setIsCheckoutOpen(true);
    } catch (err) {
      const desc = describeApiError(err);
      alert(desc.message);
      refreshSeats();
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
      setReviewError(desc.message);
    } finally {
      setReviewSubmitting(false);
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

      <main className="flex-1">
        {loading ? (
          <div className="py-32 flex justify-center">
            <Loader />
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
                    No upcoming shows scheduled for this movie in {selectedCity ? selectedCity : "any city"}.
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
                            return (
                              <button
                                key={show.show_id}
                                onClick={() => handleSelectShow(show)}
                                className="group border border-neutral-700 bg-neutral-800/80 hover:bg-red-600 hover:border-red-500 rounded-lg px-4 py-2 text-left transition transform active:scale-95"
                              >
                                <div className="text-sm font-bold text-white group-hover:text-white">
                                  {formatTime(startsDate)}
                                </div>
                                <div className="text-[10px] text-neutral-400 group-hover:text-red-100">
                                  {formatDay(startsDate)} • {show.available} seats left
                                </div>
                              </button>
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
                      <Cast key={idx} name={member.name} role={member.role} />
                    ))}
                  </div>
                </section>
              )}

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
                    <h3 className="text-sm font-semibold text-white">Post a Review</h3>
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
                onClearConflict={clearConflict}
                connectionStatus={connectionStatus}
                showHeader={showHeader}
                onProceed={handleProceedToLock}
                isLocking={isLocking}
                onClose={() => setIsSeatModalOpen(false)}
              />
            )}

            {/* Checkout / Payment Modal */}
            {isCheckoutOpen && activeHold && (
              <PaymentModel
                isOpen={isCheckoutOpen}
                holdData={activeHold}
                onClose={() => setIsCheckoutOpen(false)}
                onSuccess={() => {
                  refreshSeats();
                }}
              />
            )}
          </>
        ) : null}
      </main>

      <Footer />
    </div>
  );
};

export default MoviePage;
