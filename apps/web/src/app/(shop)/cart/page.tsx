import type { Metadata } from "next";
import { CartScreen } from "@/features/cart/cart-screen";

export const metadata: Metadata = {
  title: "Cart | Eneba Marketplace",
};

export default function CartPage() {
  return (
    <main className="mx-auto grid w-full max-w-7xl flex-1 content-start gap-5 px-gutter py-6 sm:px-6 sm:py-10">
      <h1 className="text-display font-bold">Your cart</h1>
      <CartScreen />
    </main>
  );
}
