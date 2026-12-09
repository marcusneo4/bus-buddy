export function SkeletonRows({ count = 5 }: { count?: number }) {
  return (
    <div aria-label="Loading bus times" role="status">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="grid grid-cols-[72px_1fr] items-center gap-3 border-b border-l-[6px] border-b-seam border-l-transparent py-3 pl-3 sm:grid-cols-[88px_1fr_auto] sm:gap-4"
          style={{ opacity: 1 - i * 0.14 }}
        >
          <div className="skeleton h-[42px] w-[70px] sm:w-[82px]" />
          <div className="space-y-2">
            <div className="skeleton h-5 w-40" />
            <div className="skeleton h-3.5 w-28" />
          </div>
          <div className="hidden gap-3 sm:flex">
            <div className="skeleton h-8 w-14" />
            <div className="skeleton h-8 w-14" />
            <div className="skeleton h-8 w-14" />
          </div>
        </div>
      ))}
    </div>
  );
}
