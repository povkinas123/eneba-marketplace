import Link from "next/link";
import type { CartQuote } from "./cart-types";
import { formatCartPrice } from "./format";

export function OrderSummary({
  quote,
  pending,
  blockedOfferId,
}: {
  quote: CartQuote | null;
  pending: boolean;
  blockedOfferId?: string;
}) {
  const blocked = quote?.hasUnavailableLines;

  return (
    <section
      aria-labelledby="order-summary-title"
      className="sticky bottom-0 z-10 -mx-gutter grid max-h-[50dvh] grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 overflow-auto border-y border-border bg-surface px-gutter pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-card md:top-6 md:bottom-auto md:mx-0 md:max-h-[calc(100dvh-3rem)] md:grid-cols-1 md:items-start md:gap-4 md:rounded-card md:border md:bg-surface-raised md:p-5"
    >
      <h2
        id="order-summary-title"
        className="sr-only md:not-sr-only md:text-title md:font-bold"
      >
        Order summary
      </h2>
      <div
        role="status"
        aria-atomic="true"
        className="md:border-t md:border-border md:pt-4"
      >
        {quote ? (
          <dl className="grid gap-x-3 md:flex md:flex-wrap md:items-baseline md:justify-between">
            <dt className="text-caption font-semibold text-muted">
              {blocked ? "Available items subtotal" : "Subtotal"}
            </dt>
            <dd className="text-title font-bold tabular-nums">
              {formatCartPrice(quote.subtotalCents)}
            </dd>
          </dl>
        ) : (
          <p className="text-caption text-muted">
            {pending
              ? "Checking prices and stock…"
              : "Subtotal is unavailable until prices are checked."}
          </p>
        )}
      </div>
      {pending ? (
        <span className="text-caption text-muted">
          {quote && "Updating cart…"}
        </span>
      ) : blocked ? (
        blockedOfferId && (
          <a
            href={`#cart-offer-${blockedOfferId}`}
            className="inline-flex min-h-11 items-center justify-center rounded-control border border-control px-2.5 text-center text-caption font-semibold hover:bg-surface-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus md:bg-surface md:text-label"
          >
            Review availability
          </a>
        )
      ) : (
        Boolean(quote?.lines.length) && (
          <Link
            href="/checkout"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-control bg-primary px-4 text-label font-semibold text-primary-foreground hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            Checkout <span aria-hidden="true">→</span>
          </Link>
        )
      )}
    </section>
  );
}
