import { Price } from "@repo/components/price";
import Link from "next/link";
import { useState } from "react";
import { checkoutCompletePath } from "@/lib/checkout-paths";
import { formatCheckoutPrice } from "./format-price";
import { FakePayment, StripePayment } from "./payment-form";
import type { CheckoutReview } from "./types";

const linkClass =
  "w-fit rounded-control font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-focus";

function CheckoutNotice({
  children,
  href,
  label,
}: {
  children: React.ReactNode;
  href: string;
  label: string;
}) {
  return (
    <div className="grid gap-3 rounded-card border border-border bg-surface p-5">
      <p>{children}</p>
      <Link href={href} className={linkClass}>
        {label}
      </Link>
    </div>
  );
}

export function CheckoutScreen({
  review,
  stripeKey,
  needsCartMerge,
}: {
  review: CheckoutReview | null;
  stripeKey: string | null;
  needsCartMerge: boolean;
}) {
  const [needsReview, onReviewChanged] = useState(false);
  if (!review) {
    return (
      <p className="rounded-card border border-border bg-surface p-5">
        Checkout is temporarily unavailable. Try again from your cart.
      </p>
    );
  }

  if (review.attempt?.cancellation_requested) {
    return (
      <CheckoutNotice
        href={checkoutCompletePath(review.attempt.attempt_id)}
        label="Check payment status"
      >
        Your checkout is ending. Check the payment status for an update.
      </CheckoutNotice>
    );
  }

  if (needsCartMerge) {
    return (
      <CheckoutNotice
        href="/auth/complete?returnTo=%2Fcheckout"
        label="Review guest cart"
      >
        Review your guest cart before checking out.
      </CheckoutNotice>
    );
  }

  if (review.lines.length === 0) {
    return (
      <CheckoutNotice href="/store" label="Continue shopping">
        Your cart is empty.
      </CheckoutNotice>
    );
  }

  if (review.unavailable) {
    return (
      <CheckoutNotice href="/cart" label="Review cart">
        Some items can’t be purchased. Review your cart before checking out.
      </CheckoutNotice>
    );
  }

  if (review.total_cents < 50 || review.total_cents > 99_999_999) {
    return (
      <CheckoutNotice href="/cart" label="Review cart">
        The order total is outside the supported payment range.
      </CheckoutNotice>
    );
  }

  const paymentKey = JSON.stringify(
    review.lines.map(({ offer_id, quantity, unit_price_cents }) => [
      offer_id,
      quantity,
      unit_price_cents,
    ]),
  );

  return (
    <div className="grid items-start gap-4 max-lg:has-[[data-checkout-pay-bar]]:pb-[calc(6rem+env(safe-area-inset-bottom))] lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-6">
      <section
        aria-labelledby="checkout-items-title"
        className="grid min-w-0 gap-3 rounded-card border border-border bg-surface p-4 sm:p-6 lg:sticky lg:top-6 lg:col-start-2 lg:row-start-1"
      >
        <h2 id="checkout-items-title" className="text-title font-bold">
          Order summary
        </h2>
        <ul
          className="grid divide-y divide-border"
          aria-label="Items in your order"
        >
          {review.lines.map((line) => (
            <li
              key={line.offer_id}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 py-3"
            >
              <div className="grid gap-1">
                <p className="wrap-anywhere font-semibold">
                  {line.product_name}
                </p>
                <p className="text-caption text-muted">
                  {line.seller_name} · Quantity {line.quantity}
                </p>
              </div>
              <Price
                amount={formatCheckoutPrice(
                  line.unit_price_cents * line.quantity,
                )}
                size="compact"
              />
            </li>
          ))}
        </ul>
        <div className="flex items-center justify-between gap-3 border-t border-border pt-4 font-semibold">
          <span>Total</span>
          <Price amount={formatCheckoutPrice(review.total_cents)} />
        </div>
        <p className="text-caption text-muted">
          Digital keys appear in your order after payment is confirmed.
        </p>
      </section>
      <section
        aria-labelledby="payment-title"
        className="grid min-w-0 gap-4 rounded-card border border-border bg-surface p-4 sm:p-6 lg:col-start-1 lg:row-start-1"
      >
        <h2 id="payment-title" className="text-title font-bold">
          Payment
        </h2>
        {needsReview && (
          <p role="alert" className="text-danger">
            Your checkout changed. Review the updated total before paying again.
          </p>
        )}
        {review.provider === "fake" ? (
          <FakePayment
            key={paymentKey}
            review={review}
            onReviewChanged={onReviewChanged}
          />
        ) : stripeKey ? (
          <StripePayment
            key={paymentKey}
            review={review}
            publishableKey={stripeKey}
            onReviewChanged={onReviewChanged}
          />
        ) : (
          <p role="alert">Stripe test payments are temporarily unavailable.</p>
        )}
      </section>
    </div>
  );
}
