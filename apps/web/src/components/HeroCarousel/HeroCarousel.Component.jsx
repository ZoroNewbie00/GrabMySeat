import React from "react";
import HeroSlider from "react-slick";
import { Link } from "react-router-dom";
import { NextArrow, PrevArrow } from "./Arrows.Component";
import { getBackdropUrl } from "../../lib/movieImages";

const HeroCarousel = ({ movies = [] }) => {
  const displayMovies = movies.slice(0, 6);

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
              className="w-full h-56 md:h-80 py-3 block"
            >
              <img
                src={getBackdropUrl(movie.title, movie.backdrop_path, movie.poster_path)}
                alt={movie.title}
                className="w-full h-full rounded-md object-cover"
              />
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
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent flex flex-col justify-end p-8">
                  <h2 className="text-3xl font-black text-white">{movie.title}</h2>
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
