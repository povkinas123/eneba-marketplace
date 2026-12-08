"use client";

import { Button } from "@repo/components/button";
import Link from "next/link";
import { useEffect } from "react";
import { CartLine } from "./cart-line";
import { useCart } from "./index";
import { OrderSummary } from "./order-summary";

export function CartScreen() {
  const {
    lines,
    pendingGuestLines,
    quote,
    phase,
    pending,
    error,
    refreshQuote,
    updateLine,
    removeLine,
  } = useCart();

  useEffect(() => {
    void refreshQuote();
  }, [refreshQuote]);

  const loading = phase === "loading";
  const pricedLines = new Map(quote?.lines.map((line) => [line.offerId, line]));

  return (
    <>
      {pendingGuestLines.length > 0 && (
        <Link
          href="/auth/complete?returnTo=%2Fcart"
          className="justify-self-start rounded-control underline focus-visible:outline-2 focus-visible:outline-focus"
        >
          Review items from your guest cart
        </Link>
      )}
      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-surface p-4">
          <p role="alert" className="text-body">
            {error}
          </p>
          <Button
            variant="secondary"
            onClick={() => {
              void refreshQuote();
            }}
            disabled={pending}
          >
            Retry quote
          </Button>
        </div>
      )}
      {lines.length > 0 ? (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)]">
          <ul aria-label="Cart items" className="grid gap-4">
            {lines.map((intent) => (
              <CartLine
                key={intent.offerId}
                intent={intent}
                priced={pricedLines.get(intent.offerId)}
                pending={pending}
                onUpdate={(quantity) => {
                  void updateLine({ offerId: intent.offerId, quantity });
                }}
                onRemove={() => {
                  void removeLine(intent.offerId);
                }}
              />
            ))}
          </ul>
          <OrderSummary quote={quote} pending={pending || loading} />
        </div>
      ) : loading ? (
        <p role="status" className="text-body text-muted">
          Loading your cart…
        </p>
      ) : (
        <section
          aria-labelledby="empty-cart-title"
          className="grid justify-items-start gap-3 rounded-card border border-border bg-surface p-5 sm:p-6"
        >
          <h2 id="empty-cart-title" className="text-title font-bold">
            Your cart is empty
          </h2>
          <Link
            href="/store"
            className="inline-flex min-h-10 items-center rounded-control bg-primary px-4 text-label font-semibold text-primary-foreground hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            Continue shopping
          </Link>
        </section>
      )}
    </>
  );
}
