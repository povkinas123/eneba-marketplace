"use client";

import { useCallback } from "react";
import { useCart } from "@/features/cart";
import { CheckoutStatus } from "@/features/checkout/checkout-status";
import type { CheckoutAttempt } from "@/features/checkout/types";

export function CompleteClient({ initial }: { initial: CheckoutAttempt }) {
  const { refreshQuote } = useCart();
  const refreshCart = useCallback(() => {
    void refreshQuote();
  }, [refreshQuote]);
  return <CheckoutStatus initial={initial} onFulfilled={refreshCart} />;
}
