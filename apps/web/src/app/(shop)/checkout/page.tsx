import type { Metadata } from "next";
import Link from "next/link";
import { readCheckoutReview } from "@/features/checkout/read-checkout";
import { CheckoutClient } from "./checkout-client";

export const metadata: Metadata = { title: "Checkout" };

export default async function CheckoutPage() {
  const review = await readCheckoutReview();
  const key = process.env.STRIPE_PUBLISHABLE_KEY;
  const stripeKey = key?.startsWith("pk_test_") ? key : null;

  return (
    <main className="mx-auto grid w-full max-w-6xl flex-1 content-start gap-4 px-gutter py-6 lg:gap-6 lg:py-10">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <h1 className="text-display font-bold">Checkout</h1>
        <Link
          href="/cart"
          className="inline-flex min-h-11 items-center gap-2 rounded-control text-label font-semibold text-muted hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <span aria-hidden="true">←</span> Back to cart
        </Link>
      </div>
      <CheckoutClient review={review} stripeKey={stripeKey} />
    </main>
  );
}
