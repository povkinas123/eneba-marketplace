import type { Metadata } from "next";
import { CartScreen } from "@/features/cart/cart-screen";

export const metadata: Metadata = {
  title: "Cart | Eneba Marketplace",
};

export default function CartPage() {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-gutter py-6 sm:py-10">
      <CartScreen />
    </main>
  );
}
