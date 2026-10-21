import React from "react";
import "./Skeleton.css";

export function Skeleton({ className = "", rounded = "rounded-xl", label = "Loading content" }) {
  return (
    <div
      className={`skeleton-shimmer ${rounded} ${className}`.trim()}
      role="status"
      aria-label={label}
      aria-busy="true"
    />
  );
}

export function MovieCardSkeleton() {
  return (
    <div className="space-y-3" aria-label="Loading movie">
      <Skeleton className="aspect-[2/3] w-full" rounded="rounded-2xl" label="Loading movie" />
      <Skeleton className="h-4 w-4/5" rounded="rounded-md" label="Loading movie title" />
      <Skeleton className="h-3 w-2/5" rounded="rounded-md" label="Loading movie metadata" />
    </div>
  );
}

export function MovieGridSkeleton({ count = 6 }) {
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6" aria-label="Loading movies">
      {Array.from({ length: count }, (_, index) => (
        <MovieCardSkeleton key={index} />
      ))}
    </div>
  );
}

export function PageSkeleton({ variant = "cards" }) {
  if (variant === "admin") {
    return (
      <div className="space-y-6" aria-label="Loading admin dashboard">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-24 w-full" label="Loading admin metric" />
          ))}
        </div>
        <Skeleton className="h-72 w-full" label="Loading admin table" />
      </div>
    );
  }

  return (
    <div className="space-y-6" aria-label="Loading page">
      <Skeleton className="h-48 w-full" rounded="rounded-2xl" />
      <MovieGridSkeleton />
    </div>
  );
}
