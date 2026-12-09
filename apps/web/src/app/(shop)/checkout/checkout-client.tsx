"use client";

import { useCart } from "@/features/cart";
import { CheckoutScreen } from "@/features/checkout/checkout-screen";
import type { CheckoutReview } from "@/features/checkout/types";

export function CheckoutClient({
  review,
  stripeKey,
}: {
  review: CheckoutReview | null;
  stripeKey: string | null;
}) {
  const { pendingGuestLines } = useCart();
  return (
    <CheckoutScreen
      review={review}
      stripeKey={stripeKey}
      needsCartMerge={pendingGuestLines.length > 0}
    />
  );
}
