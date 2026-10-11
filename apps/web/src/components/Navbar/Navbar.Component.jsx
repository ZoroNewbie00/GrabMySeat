import { BiSearch } from "react-icons/bi";
import CustomModal from "../Modal/Modal.Component";
import { useEffect, useState, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/Auth.context";
import { listCities, listMovies } from "../../services/catalogService";
import { loyaltyService } from "../../services/loyaltyService";
import { fuzzySearchMovies } from "../../lib/fuzzySearch";
import { getPosterUrl } from "../../lib/movieImages";

function Navbar({ selectedCity, onSelectCity, onSearch }) {
  const [cities, setCities] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [allMovies, setAllMovies] = useState([]);
  const [searchResults, setSearchResults] = useState([]);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [loyaltyPoints, setLoyaltyPoints] = useState(null);

  const searchContainerRef = useRef(null);
  const navigate = useNavigate();
  const { isAuthenticated, isAdmin } = useAuth();

  useEffect(() => {
    if (isAuthenticated) {
      loyaltyService.getLoyalty()
        .then((data) => {
          if (data && typeof data.balance === 'number') {
            setLoyaltyPoints(data.balance);
          }
        })
        .catch(() => {});
    } else {
      setLoyaltyPoints(null);
    }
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

  // Handle outside clicks to close search suggestions dropdown
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target)) {
        setIsSearchOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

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

  const handleDetectLocation = () => {
    if (typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          try {
            const res = await fetch(`/api/location/geocode?lat=${pos.coords.latitude}&lng=${pos.coords.longitude}`);
            if (res.ok) {
              const data = await res.json();
              if (data.city && onSelectCity) {
                onSelectCity(data.city);
              }
            }
          } catch {
            if (cities.length > 0 && onSelectCity) onSelectCity(cities[0]);
          }
        },
        () => {
          if (cities.length > 0 && onSelectCity) onSelectCity(cities[0]);
        }
      );
    }
  };

  return (
    <nav className="bg-neutral-900 border-b border-neutral-800 px-4 py-3 sticky top-0 z-40">
      <div className="container mx-auto flex items-center justify-between gap-4">
        {/* Left: Brand + Fuzzy Search */}
        <div className="flex items-center gap-6 flex-1 max-w-2xl">
          <Link to="/" className="flex items-center gap-2">
            <span className="text-xl font-black tracking-tight text-white">
              Grab<span className="text-red-500">My</span>Seat
            </span>
          </Link>

          {/* Fuzzy Search Box with Autocomplete Dropdown */}
          <div ref={searchContainerRef} className="relative flex-1">
            <div className="flex items-center gap-2 bg-neutral-800 border border-neutral-700 px-3 py-1.5 rounded-lg text-neutral-300 focus-within:border-red-500 focus-within:ring-1 focus-within:ring-red-500/50 transition">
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

        {/* Right: Navigation + City + Auth */}
        <div className="flex items-center gap-5">
          <div className="hidden md:flex items-center gap-4 text-sm font-medium text-neutral-300">
            <Link to="/" className="hover:text-white transition">
              Movies
            </Link>
            {isAuthenticated && (
              <>
                <Link to="/bookings" className="hover:text-white transition">
                  My Bookings
                </Link>
                {loyaltyPoints !== null && (
                  <span className="bg-amber-500/10 border border-amber-500/30 text-amber-300 px-2 py-0.5 rounded-full text-xs font-semibold" title="GrabMySeat Rewards Points">
                    ⭐ {loyaltyPoints} pts
                  </span>
                )}
              </>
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

          {/* City Selector + Auto Geocode */}
          <div className="relative flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleDetectLocation}
              title="Auto-detect location"
              className="p-1.5 bg-neutral-800 hover:bg-neutral-700 border border-neutral-700 rounded-lg text-xs text-neutral-300 hover:text-white transition"
            >
              📍
            </button>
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

          {/* Auth Modal Trigger */}
          <CustomModal />
        </div>
      </div>
    </nav>
  );
}

export default Navbar;
