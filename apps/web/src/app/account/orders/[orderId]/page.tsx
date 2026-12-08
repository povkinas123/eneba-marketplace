import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { OrderDetail } from "@/features/orders/order-detail";
import { getOrder } from "@/features/orders/purchases";
import { PurchaseState } from "@/features/orders/purchase-ui";
import { parseUuid } from "@/lib/uuid";

export const metadata: Metadata = {
  title: "Order details | Eneba Marketplace",
};

export default async function AccountOrderPage({
  params,
}: PageProps<"/account/orders/[orderId]">) {
  const id = parseUuid((await params).orderId);
  if (!id) notFound();

  const order = await getOrder(id);
  return (
    <>
      <h1 className="text-display font-bold">Order details</h1>
      {order ? (
        <OrderDetail order={order} />
      ) : (
        <PurchaseState
          message="We couldn’t load this order."
          href={`/account/orders/${id}`}
          linkLabel="Try again"
        />
      )}
    </>
  );
}
