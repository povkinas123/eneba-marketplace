import type { Metadata } from "next";
import { OrderList } from "@/features/orders/order-list";
import {
  getOrders,
  purchasePageHref,
  readPurchasePage,
} from "@/features/orders/purchases";
import { PurchaseState } from "@/features/orders/purchase-ui";

export const metadata: Metadata = { title: "Orders | Eneba Marketplace" };

export default async function AccountOrdersPage({
  searchParams,
}: PageProps<"/account/orders">) {
  const page = readPurchasePage((await searchParams).page);
  const orders = await getOrders(page);
  return (
    <>
      <h1 className="text-display font-bold">Orders</h1>
      {orders ? (
        <OrderList result={orders} />
      ) : (
        <PurchaseState
          message="We couldn’t load your orders."
          href={purchasePageHref("/account/orders", page)}
          linkLabel="Try again"
        />
      )}
    </>
  );
}
