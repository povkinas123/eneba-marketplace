import { Price } from "@repo/components/price";
import Link from "next/link";
import { formatDateTime } from "@/lib/format-date-time";
import type { OrdersPage } from "./purchases";
import {
  formatOrderPrice,
  OrderStatus,
  PurchasePagination,
  PurchaseState,
  purchaseLinkClass,
} from "./purchase-ui";

export function OrderList({ result }: { result: OrdersPage }) {
  if (!result.orders.length) {
    return result.total ? (
      <PurchaseState
        message="There are no orders on this page."
        href="/account/orders"
        linkLabel="Go to the first page"
      />
    ) : (
      <PurchaseState
        message="You haven’t placed any orders yet."
        href="/store"
        linkLabel="Browse the store"
      />
    );
  }

  return (
    <>
      <ul className="grid gap-3" aria-label="Orders">
        {result.orders.map((order) => (
          <li
            key={order.id}
            className="grid gap-3 rounded-card border border-border bg-surface p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start"
          >
            <div className="grid min-w-0 justify-items-start gap-2">
              <Link
                href={`/account/orders/${order.id}`}
                aria-label={`View order ${order.id}`}
                className={purchaseLinkClass}
              >
                <span className="wrap-anywhere">Order {order.id}</span>
              </Link>
              <time
                className="text-caption text-muted"
                dateTime={order.created_at}
              >
                {formatDateTime(order.created_at)}
              </time>
            </div>
            <div className="flex flex-wrap items-center gap-3 sm:justify-end">
              <OrderStatus status={order.status} />
              <Price
                amount={formatOrderPrice(order.total_cents)}
                size="compact"
              />
            </div>
          </li>
        ))}
      </ul>
      <PurchasePagination
        basePath="/account/orders"
        page={result.page}
        pageSize={result.page_size}
        total={result.total}
        label="Orders pagination"
      />
    </>
  );
}
