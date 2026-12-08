import Link from "next/link";
import { formatDateTime } from "@/lib/format-date-time";
import type { KeysPage } from "./purchases";
import {
  PurchasePagination,
  PurchaseState,
  purchaseLinkClass,
} from "./purchase-ui";

export function KeyList({ result }: { result: KeysPage }) {
  if (!result.keys.length) {
    return result.total ? (
      <PurchaseState
        message="There are no keys on this page."
        href="/account/keys"
        linkLabel="Go to the first page"
      />
    ) : (
      <PurchaseState
        message="You don’t have any purchased keys yet."
        href="/account/orders"
        linkLabel="View orders"
      />
    );
  }

  return (
    <>
      <ul className="grid gap-3" aria-label="Purchased keys">
        {result.keys.map((key) => (
          <li
            key={key.id}
            className="flex flex-wrap items-start justify-between gap-3 rounded-card border border-border bg-surface p-4"
          >
            <div className="grid min-w-0 gap-1">
              <h2 className="wrap-anywhere text-label font-semibold">
                {key.product_name}
              </h2>
              <p className="wrap-anywhere text-caption text-muted">
                {key.seller_name}
              </p>
              <time
                className="text-caption text-muted"
                dateTime={key.purchased_at}
              >
                {formatDateTime(key.purchased_at)}
              </time>
            </div>
            <Link
              href={`/account/orders/${key.order_id}#key-${key.id}`}
              aria-label={`View key in order ${key.order_id}`}
              className={purchaseLinkClass}
            >
              View key in order
            </Link>
          </li>
        ))}
      </ul>
      <PurchasePagination
        basePath="/account/keys"
        page={result.page}
        pageSize={result.page_size}
        total={result.total}
        label="Keys pagination"
      />
    </>
  );
}
