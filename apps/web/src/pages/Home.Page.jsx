import React, { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import Navbar from "../components/Navbar/Navbar.Component";
import HeroCarousel from "../components/HeroCarousel/HeroCarousel.Component";
import PosterSlider from "../components/PosterSlider/PosterSlider.Component";
import Footer from "../components/Footer/Footer.Component";
import { PageSkeleton } from "../components/Loader/Skeleton";
import * as catalogService from "../services/catalogService";
import { fuzzySearchMovies } from "../lib/fuzzySearch";

const HomePage = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlQuery = searchParams.get("q") || "";

  const [movies, setMovies] = useState([]);
  const [premierMovies, setPremierMovies] = useState([]);
  const [onlineStreamEvents, setOnlineStreamEvents] = useState([]);
  const [selectedCity, setSelectedCity] = useState("");
  const [searchQuery, setSearchQuery] = useState(urlQuery);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (urlQuery !== searchQuery) {
      setSearchQuery(urlQuery);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlQuery]);

  useEffect(() => {
    let isCurrent = true;
    setIsLoading(true);
    setError(null);

    const filters = {};
    if (selectedCity) filters.city = selectedCity;
    if (searchQuery.trim()) filters.q = searchQuery.trim();

    Promise.all([
      catalogService.listMovies(filters),
      catalogService.fetchTMDBPopular(),
      catalogService.fetchTMDBUpcoming(),
    ])
      .then(([moviesData, premiersData, upcomingData]) => {
        if (isCurrent) {
          setMovies(moviesData);
          setPremierMovies(premiersData);
          setOnlineStreamEvents(upcomingData);
          setIsLoading(false);
        }
      })
      .catch((err) => {
        if (isCurrent) {
          setError(err.message || "Failed to load movies");
          setIsLoading(false);
        }
      });

    return () => {
      isCurrent = false;
    };
  }, [selectedCity, searchQuery]);

  const handleClearSearch = () => {
    setSearchQuery("");
    setSearchParams({});
  };

  // High-precision fuzzy filtering
  const displayedMovies = searchQuery.trim()
    ? fuzzySearchMovies(searchQuery, movies)
    : movies;

  const displayedPremieres = searchQuery.trim()
    ? fuzzySearchMovies(searchQuery, premierMovies)
    : premierMovies;

  const displayedStreams = searchQuery.trim()
    ? fuzzySearchMovies(searchQuery, onlineStreamEvents)
    : onlineStreamEvents;

  return (
    <div className="min-h-screen bg-neutral-950 text-white flex flex-col">
      <Navbar
        selectedCity={selectedCity}
        onSelectCity={setSelectedCity}
        onSearch={(val) => {
          setSearchQuery(val);
          if (val.trim()) {
            setSearchParams({ q: val.trim() });
          } else {
            setSearchParams({});
          }
        }}
      />

      <main className="flex-1">
        {isLoading ? (
          <div className="container mx-auto px-4 md:px-8 py-10">
            <PageSkeleton />
          </div>
        ) : error ? (
          <div className="container mx-auto px-4 py-16 text-center">
            <p className="text-red-400 mb-4">{error}</p>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-sm"
            >
              Retry
            </button>
          </div>
        ) : (
          <>
            {/* Search active banner */}
            {searchQuery.trim() && (
              <div className="container mx-auto px-4 md:px-8 pt-8">
                <div className="flex items-center justify-between bg-neutral-900 border border-neutral-800 rounded-xl px-5 py-3.5">
                  <div className="flex items-center gap-3">
                    <span className="text-xl">🔍</span>
                    <div>
                      <h2 className="text-base font-bold text-white">
                        Search results for "<span className="text-red-400">{searchQuery}</span>"
                      </h2>
                      <p className="text-xs text-neutral-400">
                        Found {displayedMovies.length} matching movies
                        {selectedCity ? ` in ${selectedCity}` : " across all cities"}
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={handleClearSearch}
                    className="text-xs bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white px-3 py-1.5 rounded-lg border border-neutral-700 transition"
                  >
                    Clear Search ✕
                  </button>
                </div>
              </div>
            )}

            {/* If searching with 0 matches */}
            {searchQuery.trim() && displayedMovies.length === 0 ? (
              <div className="container mx-auto px-4 md:px-8 py-16 text-center">
                <div className="max-w-md mx-auto bg-neutral-900 border border-neutral-800 rounded-2xl p-8 space-y-4">
                  <div className="text-4xl">🎬</div>
                  <h3 className="text-lg font-bold text-white">No movies found</h3>
                  <p className="text-xs text-neutral-400">
                    We couldn't find any releases matching "{searchQuery}"
                    {selectedCity ? ` in ${selectedCity}` : ""}. Try searching by title, actor, or genre.
                  </p>
                  <button
                    onClick={handleClearSearch}
                    className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-semibold transition"
                  >
                    View All Movies
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Hero Carousel (shown when not actively searching) */}
                {!searchQuery.trim() && movies.length > 0 && (
                  <HeroCarousel movies={movies.slice(0, 8)} />
                )}

                <div className="container mx-auto px-4 md:px-8 my-10 space-y-12">
                  {/* Recommended Movies / Search Results */}
                  <PosterSlider
                    title={searchQuery.trim() ? "Matching Movies" : "Recommended Movies"}
                    subtitle={
                      searchQuery.trim()
                        ? `Showing results matching "${searchQuery}"`
                        : "Explore top rated releases currently in cinemas"
                    }
                    posters={displayedMovies}
                    isDark={true}
                  />

                  {/* Premieres Section */}
                  {displayedPremieres.length > 0 && (
                    <div className="bg-neutral-900/90 py-8 px-4 md:px-6 rounded-2xl border border-neutral-800">
                      <div className="hidden md:block mb-4 overflow-hidden rounded-xl">
                        <img
                          src="https://in.bmscdn.com/discovery-catalog/collections/tr:w-1440,h-120/premiere-rupay-banner-web-collection-202104230555.png"
                          alt="Premiere RuPay"
                          className="w-full h-auto object-cover"
                        />
                      </div>
                      <PosterSlider
                        title="Premiers"
                        subtitle="Brand new releases every Friday"
                        posters={displayedPremieres}
                        isDark={true}
                      />
                    </div>
                  )}

                  {/* Online Streaming Events */}
                  {displayedStreams.length > 0 && (
                    <PosterSlider
                      title="Online Streaming Events"
                      subtitle="Top upcoming streaming events and special screenings"
                      posters={displayedStreams}
                      isDark={true}
                    />
                  )}
                </div>
              </>
            )}
          </>
        )}
      </main>

      <Footer />
    </div>
  );
};

export default HomePage;
