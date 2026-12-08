import { Price } from "@repo/components/price";
import Link from "next/link";
import { formatDateTime } from "@/lib/format-date-time";
import { KeyReveal } from "./key-reveal";
import type { Order } from "./purchases";
import {
  formatOrderPrice,
  OrderStatus,
  purchaseLinkClass,
} from "./purchase-ui";

export function OrderDetail({ order }: { order: Order }) {
  return (
    <>
      <Link href="/account/orders" className={purchaseLinkClass}>
        Back to orders
      </Link>
      <div className="grid gap-3 rounded-card border border-border bg-surface p-4">
        <p className="wrap-anywhere font-semibold">Order {order.id}</p>
        <dl className="flex flex-wrap gap-x-8 gap-y-3">
          <div className="grid gap-1">
            <dt className="text-caption text-muted">Order status</dt>
            <dd>
              <OrderStatus status={order.status} />
            </dd>
          </div>
          <div className="grid gap-1">
            <dt className="text-caption text-muted">Placed on</dt>
            <dd>
              <time dateTime={order.created_at}>
                {formatDateTime(order.created_at)}
              </time>
            </dd>
          </div>
          <div className="grid gap-1">
            <dt className="text-caption text-muted">Order total</dt>
            <dd>
              <Price
                amount={formatOrderPrice(order.total_cents)}
                size="compact"
              />
            </dd>
          </div>
        </dl>
      </div>
      {order.status === "placed" && (
        <p>Your keys will be available when this order is fulfilled.</p>
      )}
      {order.status === "cancelled" && <p>This order was cancelled.</p>}
      <ul className="grid gap-4" aria-label="Order items">
        {order.items.map((item) => (
          <li
            key={item.id}
            className="grid gap-4 rounded-card border border-border bg-surface p-4"
          >
            <div className="grid gap-1">
              <h2 className="wrap-anywhere text-title font-bold">
                {item.product_name}
              </h2>
              <p className="wrap-anywhere text-caption text-muted">
                {item.seller_name}
              </p>
              <p className="text-caption text-muted">
                Quantity {item.quantity} ·{" "}
                {formatOrderPrice(item.unit_price_cents)} each
              </p>
            </div>
            {order.status === "fulfilled" && item.keys.length > 0 && (
              <div className="grid gap-2">
                {item.keys.map(({ id }, index) => (
                  <KeyReveal
                    key={id}
                    keyId={id}
                    label={`License key ${String(index + 1)}`}
                  />
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
