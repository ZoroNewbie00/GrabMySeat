export function SkeletonCard() {
  return (
    <div className="w-[160px] shrink-0">
      <div className="gms-skeleton gms-skeleton-sweep aspect-poster w-full rounded-card" />
      <div className="flex flex-col gap-2 pt-3">
        <div className="gms-skeleton gms-skeleton-sweep h-[18px] w-4/5 rounded-chip" />
        <div className="gms-skeleton gms-skeleton-sweep h-[14px] w-3/5 rounded-chip" />
      </div>
    </div>
  )
}

export function SkeletonCardRow({ count = 6 }) {
  return (
    <div className="flex gap-4 overflow-hidden" role="status" aria-label="Loading movies">
      {Array.from({ length: count }, (_, index) => (
        <SkeletonCard key={index} />
      ))}
    </div>
  )
}

export default SkeletonCardRow