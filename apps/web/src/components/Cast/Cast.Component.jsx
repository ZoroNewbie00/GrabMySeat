import React, { useState } from "react";

const Cast = ({ name, role, castName, image, imdbId }) => {
  const actorName = name || castName || "Cast Member";
  const actorRole = role || "";
  const [imageError, setImageError] = useState(false);

  // Link to specific IMDb person ID or IMDb Name Search
  const imdbUrl = imdbId
    ? `https://www.imdb.com/name/${encodeURIComponent(imdbId)}/`
    : `https://www.imdb.com/find/?q=${encodeURIComponent(actorName)}&s=nm`;

  const initials = actorName
    .split(" ")
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase() || "C";

  return (
    <a
      href={imdbUrl}
      target="_blank"
      rel="noopener noreferrer"
      title={`View ${actorName} on IMDb`}
      className="group flex flex-col items-center text-center p-2 rounded-xl hover:bg-neutral-900/60 transition-all duration-200 cursor-pointer"
    >
      <div className="relative w-24 h-24 rounded-full bg-neutral-800 border-2 border-neutral-700/80 group-hover:border-amber-400 group-hover:ring-4 group-hover:ring-amber-400/20 overflow-hidden flex items-center justify-center text-neutral-400 font-bold text-xl mb-2 transition-all duration-300 shadow-md">
        {image && !imageError ? (
          <img
            src={`https://image.tmdb.org/t/p/w276_and_h350_face${image}`}
            alt={actorName}
            className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-300"
            loading="lazy"
            onError={() => setImageError(true)}
          />
        ) : (
          <span className="text-neutral-300 font-black tracking-wider text-lg select-none">
            {initials}
          </span>
        )}

        {/* Floating IMDb badge */}
        <span className="absolute bottom-0 right-0 bg-amber-400 text-black text-[9px] font-black px-1.5 py-0.5 rounded-tl-md shadow-md tracking-wider flex items-center gap-0.5 select-none border-t border-l border-amber-300/40">
          IMDb
        </span>
      </div>

      <h4 className="text-sm font-semibold text-white group-hover:text-amber-400 transition-colors duration-200 truncate max-w-[120px]">
        {actorName}
      </h4>
      {actorRole && (
        <p className="text-xs text-neutral-400 truncate max-w-[120px]">
          {actorRole}
        </p>
      )}
      <span className="text-[10px] text-amber-500/0 group-hover:text-amber-400/90 transition-all duration-200 font-medium">
        View on IMDb ↗
      </span>
    </a>
  );
};

export default Cast;