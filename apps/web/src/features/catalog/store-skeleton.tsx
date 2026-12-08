import { Skeleton } from "@repo/components/skeleton";

export const resultsGrid =
  "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:gap-4 xl:grid-cols-4";

export function StoreResultsSkeleton() {
  return (
    <div className="grid gap-4">
      <span className="sr-only" role="status">
        Loading products
      </span>
      <Skeleton className="h-7 w-32" />
      <div className={resultsGrid} aria-hidden="true">
        {Array.from({ length: 8 }, (_, index) => (
          <div
            key={index}
            className="grid gap-3 rounded-card border border-border bg-surface p-3"
          >
            <Skeleton className="aspect-[8/5] w-full" />
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-4 w-16 max-w-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function StoreLoading({ title = "Store" }: { title?: string } = {}) {
  const guided = title === "Store";
  return (
    <main
      className={`mx-auto grid w-full max-w-7xl flex-1 content-start px-gutter sm:px-6 ${guided ? "gap-4 pt-6 pb-10 sm:pt-8 sm:pb-15" : "gap-6 py-6 sm:py-10"}`}
    >
      <h1
        className={`text-display font-bold ${guided ? "tracking-tight" : ""}`}
      >
        {title}
      </h1>
      {guided && (
        <div className="mb-2 flex gap-2 sm:mb-3" aria-hidden="true">
          <Skeleton className="h-11 w-29 rounded-pill" />
          <Skeleton className="h-11 w-20 rounded-pill" />
          <Skeleton className="h-11 w-24 rounded-pill" />
        </div>
      )}
      <div
        className={`grid gap-6 lg:grid-cols-[14rem_minmax(0,1fr)] ${guided ? "" : "xl:grid-cols-[15rem_minmax(0,1fr)]"}`}
      >
        <Skeleton className="hidden h-96 lg:block" />
        <StoreResultsSkeleton />
      </div>
    </main>
  );
}
