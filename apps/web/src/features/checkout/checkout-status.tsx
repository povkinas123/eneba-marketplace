"use client";

import { Button } from "@repo/components/button";
import Link from "next/link";
import { useEffect } from "react";
import { authPath } from "@/lib/auth/return-to";
import { checkoutCompletePath } from "@/lib/checkout-paths";
import type { CheckoutAttempt } from "./types";
import { useOrderStatus } from "./use-order-status";

const linkClass =
  "w-fit rounded-control font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-focus";

export function CheckoutStatus({
  initial,
  onFulfilled,
}: {
  initial: CheckoutAttempt;
  onFulfilled: () => void;
}) {
  const { attempt, pollState, checkAgain } = useOrderStatus(initial);
  const { status, attempt_id: attemptId } = attempt;

  useEffect(() => {
    if (status === "completed") onFulfilled();
  }, [onFulfilled, status]);

  const message = () => {
    switch (status) {
      case "completed":
        return (
          <>
            <h1 className="text-display font-bold">Payment complete</h1>
            <p>Your digital keys are ready in your order.</p>
            <Link
              href={`/account/orders/${encodeURIComponent(attempt.order_id)}`}
              className={linkClass}
            >
              View order and keys
            </Link>
          </>
        );
      case "cancelled":
        return (
          <>
            <h1 className="text-display font-bold">Checkout ended</h1>
            <p>Your reservation ended. Return to your cart to try again.</p>
            <Link href="/cart" className={linkClass}>
              Back to cart
            </Link>
          </>
        );
      case "failed":
        return (
          <>
            <h1 className="text-display font-bold">Payment unsuccessful</h1>
            <p>
              We couldn’t complete the payment. Return to your cart to try
              again.
            </p>
            <Link href="/cart" className={linkClass}>
              Back to cart
            </Link>
          </>
        );
      default:
        if (pollState === "signed-out") {
          return (
            <>
              <h1 className="text-display font-bold">
                Sign in to check payment
              </h1>
              <Link
                href={authPath("/sign-in", checkoutCompletePath(attemptId))}
                className={linkClass}
              >
                Sign in
              </Link>
            </>
          );
        }
        if (pollState === "not-found") {
          return (
            <>
              <h1 className="text-display font-bold">Checkout not found</h1>
              <Link href="/cart" className={linkClass}>
                Back to cart
              </Link>
            </>
          );
        }

        const canRetry = attempt.declined && !attempt.cancellation_requested;
        const heading = attempt.cancellation_requested
          ? "Ending checkout"
          : canRetry
            ? "Payment declined"
            : "Confirming your payment";
        return (
          <>
            <h1 className="text-display font-bold">{heading}</h1>
            {canRetry ? (
              <>
                <p>Try a different card before your reservation ends.</p>
                <Link href="/checkout" className={linkClass}>
                  Try payment again
                </Link>
              </>
            ) : (
              <p>
                We’re waiting for confirmation. You can check your account for
                updates.
              </p>
            )}
            {pollState === "paused" && (
              <Button
                variant="secondary"
                className="justify-self-start"
                onClick={checkAgain}
              >
                Check again
              </Button>
            )}
            <Link href="/account/orders" className={linkClass}>
              View orders
            </Link>
          </>
        );
    }
  };

  return (
    <section
      className="grid gap-4 rounded-card border border-border bg-surface p-5"
      aria-live="polite"
    >
      {message()}
    </section>
  );
}
