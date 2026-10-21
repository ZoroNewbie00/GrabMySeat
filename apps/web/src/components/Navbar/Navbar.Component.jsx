import { BiSearch, BiBell } from "react-icons/bi";
import CustomModal from "../Modal/Modal.Component";
import { useEffect, useState, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/Auth.context";
import { listCities, listMovies } from "../../services/catalogService";
import { loyaltyService } from "../../services/loyaltyService";
import { listNotifications, markNotificationRead } from "../../services/waitlistService";
import { fuzzySearchMovies } from "../../lib/fuzzySearch";
import { getPosterUrl } from "../../lib/movieImages";

function Navbar({ selectedCity, onSelectCity, onSearch }) {
  const [cities, setCities] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [allMovies, setAllMovies] = useState([]);
  const [searchResults, setSearchResults] = useState([]);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [loyaltyPoints, setLoyaltyPoints] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [isNotifOpen, setIsNotifOpen] = useState(false);

  const searchContainerRef = useRef(null);
  const notifContainerRef = useRef(null);
  const navigate = useNavigate();
  const { isAuthenticated, isAdmin } = useAuth();

  const loadNotifications = () => {
    if (!isAuthenticated) return;
    listNotifications()
      .then((data) => {
        if (Array.isArray(data)) {
          setNotifications(data);
        }
      })
      .catch(() => {});
  };

  const loadLoyalty = () => {
    if (!isAuthenticated) return;
    loyaltyService.getLoyalty()
      .then((data) => {
        if (data && typeof data.balance === 'number') {
          setLoyaltyPoints(data.balance);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    if (isAuthenticated) {
      loadLoyalty();
      loadNotifications();

      const handleLoyaltyUpdate = (e) => {
        if (e?.detail?.earned && typeof e.detail.earned === "number") {
          setLoyaltyPoints((prev) => (prev ?? 0) + e.detail.earned);
        }
        loadLoyalty();
      };
      window.addEventListener("loyalty-updated", handleLoyaltyUpdate);
      window.addEventListener("booking-confirmed", handleLoyaltyUpdate);
      return () => {
        window.removeEventListener("loyalty-updated", handleLoyaltyUpdate);
        window.removeEventListener("booking-confirmed", handleLoyaltyUpdate);
      };
    } else {
      setLoyaltyPoints(null);
      setNotifications([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated]);

  // Load cities once on mount — never override user's 'All Cities' choice
  useEffect(() => {
    listCities()
      .then((data) => {
        const list = Array.isArray(data)
          ? data.map((c) => (typeof c === "string" ? c : (c.name || c.Name || ""))).filter(Boolean)
          : [];
        setCities(list);
      })
      .catch(() => {});
  }, []);

  // Pre-load movies list for instant client-side fuzzy search
  useEffect(() => {
    listMovies()
      .then((data) => {
        if (Array.isArray(data)) {
          setAllMovies(data);
        }
      })
      .catch(() => {});
  }, []);

  // Handle outside clicks to close search suggestions dropdown and notifications dropdown
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target)) {
        setIsSearchOpen(false);
      }
      if (notifContainerRef.current && !notifContainerRef.current.contains(e.target)) {
        setIsNotifOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleMarkRead = async (notificationId) => {
    try {
      await markNotificationRead(notificationId);
      setNotifications((prev) =>
        prev.map((n) => (n.notification_id === notificationId ? { ...n, is_read: true } : n))
      );
    } catch {}
  };

  const handleSearchChange = (e) => {
    const val = e.target.value.slice(0, 50);
    setSearchTerm(val);
    onSearch?.(val);

    if (val.trim().length > 0) {
      const matches = fuzzySearchMovies(val, allMovies);
      setSearchResults(matches);
      setIsSearchOpen(true);
    } else {
      setSearchResults([]);
      setIsSearchOpen(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && searchTerm.trim()) {
      setIsSearchOpen(false);
      navigate(`/?q=${encodeURIComponent(searchTerm.trim())}`);
    } else if (e.key === "Escape") {
      setIsSearchOpen(false);
    }
  };

  const handleSelectMovie = (movie) => {
    setIsSearchOpen(false);
    setSearchTerm("");
    navigate(`/movie/${movie.movie_id || movie.id}`);
  };


  return (
    <nav className="bg-neutral-950/95 border-b border-neutral-800/80 px-4 py-3 sticky top-0 z-40 shadow-[0_1px_0_rgba(255,255,255,0.03)]">
      <div className="container mx-auto flex items-center justify-between gap-4">
        {/* Left: Brand + Fuzzy Search */}
        <div className="flex items-center gap-6 flex-1 max-w-2xl">
          <Link to="/" className="flex items-center gap-2.5 flex-shrink-0 group">
            <div className="w-8 h-8 rounded-lg bg-red-600 flex items-center justify-center flex-shrink-0 shadow-md group-hover:scale-105 transition-transform">
              <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" aria-hidden="true">
                <path
                  d="M3.5 7.5C3.5 6.67 4.17 6 5 6H19C19.83 6 20.5 6.67 20.5 7.5V9.6C19.4 9.6 18.5 10.5 18.5 12C18.5 13.5 19.4 14.4 20.5 14.4V16.5C20.5 17.33 19.83 18 19 18H5C4.17 18 3.5 17.33 3.5 16.5V14.4C4.6 14.4 5.5 13.5 5.5 12C5.5 10.5 4.6 9.6 3.5 9.6V7.5Z"
                  fill="white"
                />
                <circle cx="12" cy="10" r="0.9" fill="#dc2626" />
                <circle cx="12" cy="14" r="0.9" fill="#dc2626" />
              </svg>
            </div>
            <span className="text-xl font-black tracking-tight text-white">
              Grab<span className="text-red-500">My</span>Seat
            </span>
          </Link>

          {/* Fuzzy Search Box with Autocomplete Dropdown */}
          <div ref={searchContainerRef} className="relative flex-1">
            <div className="flex items-center gap-2 bg-neutral-900 border border-neutral-700/80 px-3 py-2 rounded-lg text-neutral-300 focus-within:border-red-500 focus-within:ring-1 focus-within:ring-red-500/50 transition">
              <BiSearch className="text-neutral-400 text-lg flex-shrink-0" />
              <input
                type="search"
                maxLength={50}
                value={searchTerm}
                onChange={handleSearchChange}
                onKeyDown={handleKeyDown}
                onFocus={() => {
                  if (searchTerm.trim() && searchResults.length > 0) {
                    setIsSearchOpen(true);
                  }
                }}
                placeholder="Search movies, languages, genres..."
                className="w-full bg-transparent border-none text-sm text-white placeholder-neutral-500 focus:outline-none"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm("");
                    setSearchResults([]);
                    setIsSearchOpen(false);
                    onSearch?.("");
                  }}
                  className="text-xs text-neutral-400 hover:text-white"
                >
                  ✕
                </button>
              )}
            </div>

            {/* Fuzzy Search Suggestions Dropdown */}
            {isSearchOpen && searchResults.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-2 bg-neutral-900 border border-neutral-800 rounded-xl shadow-2xl overflow-hidden z-50 max-h-96 overflow-y-auto">
                <div className="px-3 py-2 text-[11px] font-semibold text-neutral-400 uppercase tracking-wider bg-neutral-950/60 border-b border-neutral-800/80 flex justify-between items-center">
                  <span>Matches ({searchResults.length})</span>
                  <span className="text-neutral-500 text-[10px]">Press Enter to view all</span>
                </div>
                <div className="divide-y divide-neutral-800/50">
                  {searchResults.slice(0, 8).map((movie) => {
                    const poster = getPosterUrl(movie.title, movie.poster_path);
                    return (
                      <div
                        key={movie.movie_id || movie.id}
                        onClick={() => handleSelectMovie(movie)}
                        className="flex items-center gap-3 p-3 hover:bg-neutral-800/80 cursor-pointer transition group"
                      >
                        <img
                          src={poster}
                          alt={movie.title}
                          onError={(e) => {
                            e.currentTarget.onerror = null;
                            e.currentTarget.src = "https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=200&auto=format&fit=crop&q=80";
                          }}
                          className="w-10 h-14 object-cover rounded shadow flex-shrink-0 group-hover:scale-105 transition-transform bg-neutral-800"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <h4 className="text-sm font-bold text-white truncate group-hover:text-red-400 transition">
                              {movie.title}
                            </h4>
                            {movie.certificate && (
                              <span className="text-[10px] bg-neutral-800 text-neutral-300 border border-neutral-700 px-1 py-0.5 rounded">
                                {movie.certificate}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-neutral-400 truncate">
                            {movie.genres || "Cinema Release"}
                          </p>
                          {movie.matchedField && movie.matchedField !== "title" && (
                            <span className="text-[10px] text-amber-400 font-medium">
                              Matched by {movie.matchedField}
                            </span>
                          )}
                        </div>
                        {movie.rating && (
                          <div className="text-xs font-bold text-amber-400 flex items-center gap-1">
                            ★ {Number(movie.rating).toFixed(1)}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                <div
                  onClick={() => {
                    setIsSearchOpen(false);
                    navigate(`/?q=${encodeURIComponent(searchTerm.trim())}`);
                  }}
                  className="p-2.5 text-center text-xs font-semibold text-red-400 hover:text-red-300 hover:bg-neutral-800/50 cursor-pointer border-t border-neutral-800 transition"
                >
                  See all results for "{searchTerm}" →
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Navigation + City + Notifications + Auth */}
        <div className="flex items-center gap-4">
          <div className="hidden md:flex items-center gap-4 text-sm font-medium text-neutral-300">
            <Link to="/" className="hover:text-white transition">
              Movies
            </Link>
            {isAuthenticated && (
              <Link to="/bookings" className="hover:text-white transition">
                My Bookings
              </Link>
            )}
            {isAdmin && (
              <Link
                to="/admin"
                className="text-amber-400 hover:text-amber-300 font-semibold transition"
              >
                Admin
              </Link>
            )}
          </div>

          {/* City Selector */}
          <div className="relative flex items-center">
            <select
              value={selectedCity || ""}
              onChange={(e) => onSelectCity?.(e.target.value)}
              className="bg-neutral-800 text-neutral-200 border border-neutral-700 text-xs rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-red-500 cursor-pointer"
            >
              <option value="">All Cities</option>
              {cities.map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </select>
          </div>

          {/* Notification Bell (placed on the left of Hi, User) */}
          {isAuthenticated && (
            <div ref={notifContainerRef} className="relative flex items-center">
              <button
                type="button"
                onClick={() => {
                  setIsNotifOpen(!isNotifOpen);
                  if (!isNotifOpen) loadNotifications();
                }}
                title="Notifications"
                className="relative p-1.5 bg-neutral-800/80 hover:bg-neutral-700/80 border border-neutral-700/70 rounded-lg text-neutral-300 hover:text-white transition flex items-center justify-center cursor-pointer"
              >
                <BiBell className="text-base" />
                {notifications.filter((n) => !n.is_read).length > 0 && (
                  <span className="absolute -top-1 -right-1 bg-red-600 text-white text-[9px] font-bold w-4 h-4 rounded-full flex items-center justify-center animate-pulse">
                    {notifications.filter((n) => !n.is_read).length}
                  </span>
                )}
              </button>

              {isNotifOpen && (
                <div className="absolute right-0 top-full mt-2 w-80 bg-neutral-900 border border-neutral-800 rounded-xl shadow-2xl overflow-hidden z-50">
                  <div className="p-3 bg-neutral-950/80 border-b border-neutral-800 flex items-center justify-between">
                    <span className="text-xs font-bold text-white uppercase tracking-wider">
                      Notifications ({notifications.filter((n) => !n.is_read).length} unread)
                    </span>
                    <button
                      onClick={loadNotifications}
                      className="text-[10px] text-neutral-400 hover:text-white"
                    >
                      Refresh
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-neutral-800/60">
                    {notifications.length === 0 ? (
                      <div className="p-4 text-center text-xs text-neutral-500">
                        No notifications yet
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.notification_id}
                          className={`p-3 text-xs transition ${
                            !n.is_read ? "bg-red-950/20" : "bg-neutral-900/60"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="text-[10px] font-bold text-red-400 uppercase">
                              {n.type || "ALERT"}
                            </span>
                            <span className="text-[10px] text-neutral-500">
                              {new Date(n.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                            </span>
                          </div>
                          <p className="text-neutral-300 leading-snug">{n.message}</p>
                          {!n.is_read && (
                            <button
                              onClick={() => handleMarkRead(n.notification_id)}
                              className="mt-1.5 text-[10px] text-red-400 hover:text-red-300 font-semibold"
                            >
                              Mark as read
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                  <div className="p-2 text-center bg-neutral-950/60 border-t border-neutral-800">
                    <Link
                      to="/bookings?tab=notifications"
                      onClick={() => setIsNotifOpen(false)}
                      className="text-[11px] text-red-400 hover:text-red-300 font-medium"
                    >
                      View all in My Bookings →
                    </Link>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Auth Modal Trigger / User Profile */}
          <CustomModal loyaltyPoints={loyaltyPoints} />
        </div>
      </div>
    </nav>
  );
}

export default Navbar;
