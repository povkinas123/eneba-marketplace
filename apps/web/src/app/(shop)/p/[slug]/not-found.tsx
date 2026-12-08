import Link from "next/link";

export default function ProductNotFound() {
  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-gutter py-6 sm:px-6 sm:py-10">
      <section className="grid justify-items-start gap-4 rounded-card border border-border bg-surface p-6 sm:p-8">
        <h1 className="text-display font-bold">Product not found</h1>
        <p className="text-body text-muted">
          Browse the store for games and gift cards.
        </p>
        <Link
          href="/store"
          className="rounded-control bg-primary px-4 py-2 text-label font-semibold text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          Browse the store
        </Link>
      </section>
    </main>
  );
}
