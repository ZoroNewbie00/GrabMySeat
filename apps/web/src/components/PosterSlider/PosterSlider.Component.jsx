import React from "react";
import Slider from "react-slick";
import Poster from "../Poster/Poster.Component";

const PosterSlider = (props) => {
  const { title, subtitle, posters = [], isDark, config } = props;

  const defaultSettings = {
    infinite: false,
    autoplay: false,
    slidesToShow: Math.min(5, Math.max(1, posters.length)),
    slidesToScroll: 2,
    initialSlide: 0,
    responsive: [
      {
        breakpoint: 1024,
        settings: {
          slidesToShow: Math.min(3, Math.max(1, posters.length)),
          slidesToScroll: 2,
        },
      },
      {
        breakpoint: 600,
        settings: {
          slidesToShow: Math.min(2, Math.max(1, posters.length)),
          slidesToScroll: 1,
        },
      },
      {
        breakpoint: 480,
        settings: {
          slidesToShow: 1,
          slidesToScroll: 1,
        },
      },
    ],
    ...config,
  };

  if (!posters.length) return null;

  return (
    <div className="my-6">
      <div className="flex flex-col items-start sm:ml-3 mb-5">
        <div className="mb-2 h-1 w-10 rounded-full bg-red-500" aria-hidden="true" />
        <h3
          className={`text-2xl font-bold tracking-tight leading-tight ${
            isDark ? "text-white" : "text-neutral-900"
          }`}
        >
          {title}
        </h3>
        {subtitle && (
          <p className={`text-sm ${isDark ? "text-neutral-400" : "text-neutral-500"}`}>
            {subtitle}
          </p>
        )}
      </div>

      <Slider {...defaultSettings}>
        {posters.map((each, index) => (
          <Poster
            {...each}
            isDark={isDark}
            key={each.movie_id || each.id || index}
          />
        ))}
      </Slider>
    </div>
  );
};

export default PosterSlider;
