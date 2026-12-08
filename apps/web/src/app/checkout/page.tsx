import type { Metadata } from "next";
import { readCheckoutReview } from "@/features/checkout/read-checkout";
import { CheckoutClient } from "./checkout-client";

export const metadata: Metadata = { title: "Checkout" };

export default async function CheckoutPage() {
  const review = await readCheckoutReview();
  const key = process.env.STRIPE_PUBLISHABLE_KEY;
  const stripeKey = key?.startsWith("pk_test_") ? key : null;

  return (
    <main className="mx-auto grid w-full max-w-6xl flex-1 content-start gap-6 px-gutter py-8 lg:py-12">
      <h1 className="text-display font-bold">Checkout</h1>
      <CheckoutClient review={review} stripeKey={stripeKey} />
    </main>
  );
}
