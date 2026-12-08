import { Price } from "@repo/components/price";
import Link from "next/link";
import type { CartQuote } from "./cart-types";
import { formatCartPrice } from "./format";

export function OrderSummary({
  quote,
  pending,
}: {
  quote: CartQuote | null;
  pending: boolean;
}) {
  return (
    <section
      aria-labelledby="order-summary-title"
      className="grid gap-4 rounded-card border border-border bg-surface-raised p-5"
    >
      <h2 id="order-summary-title" className="text-title font-bold">
        Order summary
      </h2>
      {quote ? (
        <>
          <div
            aria-live="polite"
            aria-atomic="true"
            className="flex flex-wrap items-baseline justify-between gap-2 border-t border-border pt-4"
          >
            <span className="text-label font-semibold">
              {quote.hasUnavailableLines
                ? "Available items subtotal"
                : "Subtotal"}
            </span>
            <Price amount={formatCartPrice(quote.subtotalCents)} />
          </div>
          {quote.lines.length > 0 && !pending && (
            <Link
              href="/checkout"
              className="inline-flex min-h-10 items-center justify-center rounded-control bg-primary px-4 text-label font-semibold text-primary-foreground hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
            >
              Checkout
            </Link>
          )}
          {quote.hasUnavailableLines && (
            <p className="text-caption text-muted">
              Offers that cannot fill the requested quantity are excluded from
              this subtotal.
            </p>
          )}
        </>
      ) : (
        <p className="text-body text-muted">
          {pending
            ? "Checking prices and stock…"
            : "Subtotal is unavailable until prices are checked."}
        </p>
      )}
    </section>
  );
}
