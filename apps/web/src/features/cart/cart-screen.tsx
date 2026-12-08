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
  const count = lines.reduce((total, line) => total + line.quantity, 0);
  const blockedOfferId = quote?.lines.find(
    (line) => line.status !== "available",
  )?.offerId;
  const hasItems = lines.length > 0;
  const showShoppingLink = hasItems || loading || Boolean(error);
  const pricedLines = new Map(quote?.lines.map((line) => [line.offerId, line]));

  return (
    <div className="grid gap-5">
      <div className="grid gap-2">
        {showShoppingLink && (
          <Link
            href="/store"
            className="inline-flex min-h-11 w-fit items-center gap-2 rounded-control text-label font-semibold text-muted underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <span aria-hidden="true">←</span> Continue shopping
          </Link>
        )}
        <h1 className="text-display font-bold tracking-tight">Your cart</h1>
        {hasItems && (
          <p className="text-label text-muted">
            {count} {count === 1 ? "item" : "items"}
          </p>
        )}
      </div>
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
      {hasItems ? (
        <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_minmax(16rem,30%)] md:gap-6">
          <ul
            aria-label="Cart items"
            className="grid min-w-0 gap-3 [&_:is(a,button,input)]:scroll-mb-28 md:[&_:is(a,button,input)]:scroll-mb-6"
          >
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
          <OrderSummary
            quote={quote}
            pending={pending || loading || (!quote && !error)}
            blockedOfferId={blockedOfferId}
          />
        </div>
      ) : loading ? (
        <p role="status" className="text-body text-muted">
          Loading your cart…
        </p>
      ) : (
        <section
          aria-labelledby="empty-cart-title"
          className="grid justify-items-center gap-3 rounded-card border border-border bg-surface px-5 py-12 text-center sm:py-16"
        >
          <h2 id="empty-cart-title" className="text-title font-bold">
            Your cart is empty
          </h2>
          <Link
            href="/store"
            className="inline-flex min-h-11 items-center rounded-control bg-primary px-4 text-label font-semibold text-primary-foreground hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            Continue shopping
          </Link>
        </section>
      )}
    </div>
  );
}
