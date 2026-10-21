import React from "react";
import HeroSlider from "react-slick";
import { Link } from "react-router-dom";
import { NextArrow, PrevArrow } from "./Arrows.Component";
import { getBackdropUrl, getPosterUrl } from "../../lib/movieImages";

const HeroCarousel = ({ movies = [] }) => {
  const displayMovies = movies.slice(0, 8);

  const settingsLG = {
    arrows: true,
    slidesToShow: 1,
    infinite: displayMovies.length > 1,
    dots: true,
    slidesToScroll: 1,
    nextArrow: <NextArrow />,
    prevArrow: <PrevArrow />,
    autoplay: true,
    speed: 1000,
    autoplaySpeed: 4000,
    cssEase: "ease-in-out",
  };

  const settingsSM = {
    arrows: true,
    slidesToShow: 1,
    infinite: displayMovies.length > 1,
    dots: true,
    slidesToScroll: 1,
    nextArrow: <NextArrow />,
    prevArrow: <PrevArrow />,
    autoplay: true,
    speed: 1000,
    autoplaySpeed: 4000,
  };

  if (!displayMovies.length) return null;

  return (
    <div className="relative overflow-hidden">
      {/* Mobile Screen Slider */}
      <div className="lg:hidden">
        <HeroSlider {...settingsSM}>
          {displayMovies.map((movie) => (
            <Link
              to={`/movie/${movie.movie_id || movie.id}`}
              key={movie.movie_id || movie.id}
              className="relative w-full h-64 md:h-80 py-3 block"
            >
              <img
                src={getBackdropUrl(movie.title, movie.backdrop_path, movie.poster_path)}
                alt={movie.title}
                className="w-full h-full rounded-xl object-cover"
                onError={(e) => {
                  const fallback = getPosterUrl(movie.title, movie.poster_path);
                  if (e.target.src !== fallback) {
                    e.target.src = fallback;
                  } else if (movie.title && movie.title.toLowerCase().includes("dangal")) {
                    e.target.src = "https://upload.wikimedia.org/wikipedia/en/9/99/Dangal_Poster.jpg";
                  }
                }}
              />
              <div className="absolute inset-x-4 bottom-5 rounded-lg bg-neutral-950/90 px-4 py-3 text-white">
                <p className="text-base font-bold">{movie.title}</p>
                <p className="mt-1 text-xs text-neutral-300">View showtimes and choose your seats</p>
              </div>
            </Link>
          ))}
        </HeroSlider>
      </div>

      {/* Large Screen Slider */}
      <div className="hidden lg:block">
        <HeroSlider {...settingsLG}>
          {displayMovies.map((movie) => (
            <Link
              to={`/movie/${movie.movie_id || movie.id}`}
              key={movie.movie_id || movie.id}
              className="w-full h-96 px-2 py-3 block focus:outline-none"
            >
              <div className="relative w-full h-full rounded-xl overflow-hidden shadow-2xl">
                <img
                  src={getBackdropUrl(movie.title, movie.backdrop_path, movie.poster_path)}
                  alt={movie.title}
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    const fallback = getPosterUrl(movie.title, movie.poster_path);
                    if (e.target.src !== fallback) {
                      e.target.src = fallback;
                    } else if (movie.title && movie.title.toLowerCase().includes("dangal")) {
                      e.target.src = "https://upload.wikimedia.org/wikipedia/en/9/99/Dangal_Poster.jpg";
                    }
                  }}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-transparent flex flex-col justify-end p-8">
                  <span className="mb-3 w-fit rounded bg-red-500 px-2 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-white">
                    Now showing
                  </span>
                  <h2 className="text-3xl font-black text-white tracking-tight">{movie.title}</h2>
                  {movie.genres && (
                    <p className="text-sm text-neutral-300 mt-1">{movie.genres}</p>
                  )}
                  {movie.overview && (
                    <p className="text-xs text-neutral-400 mt-2 max-w-xl line-clamp-2">
                      {movie.overview}
                    </p>
                  )}
                </div>
              </div>
            </Link>
          ))}
        </HeroSlider>
      </div>
    </div>
  );
};

export default HeroCarousel;
