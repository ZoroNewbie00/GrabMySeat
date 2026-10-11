import React from "react";

const Cast = ({ name, role, castName, image }) => {
  const actorName = name || castName || "Cast Member";
  const actorRole = role || "";

  return (
    <div className="flex flex-col items-center text-center p-2">
      <div className="w-24 h-24 rounded-full bg-neutral-800 border border-neutral-700 overflow-hidden flex items-center justify-center text-neutral-400 font-bold text-xl mb-2">
        {image ? (
          <img
            src={`https://image.tmdb.org/t/p/w500${image}`}
            alt={actorName}
            className="w-full h-full object-cover"
          />
        ) : (
          <span>{actorName.charAt(0)}</span>
        )}
      </div>
      <h4 className="text-sm font-semibold text-white truncate max-w-[120px]">
        {actorName}
      </h4>
      {actorRole && (
        <p className="text-xs text-neutral-400 truncate max-w-[120px]">
          {actorRole}
        </p>
      )}
    </div>
  );
};

export default Cast;