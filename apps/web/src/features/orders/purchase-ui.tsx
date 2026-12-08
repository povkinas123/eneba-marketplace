import { Badge } from "@repo/components/badge";
import { Pagination } from "@repo/components/pagination";
import Link from "next/link";
import { maxPurchasePage, purchasePageHref, type Order } from "./purchases";

const statuses = {
  placed: "Placed",
  fulfilled: "Fulfilled",
  cancelled: "Cancelled",
} as const;

const euro = new Intl.NumberFormat("en", {
  style: "currency",
  currency: "EUR",
});

export const purchaseLinkClass =
  "w-fit max-w-full rounded-control font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

export function formatOrderPrice(cents: number) {
  const value = BigInt(cents);
  const fraction = String(value % 100n).padStart(2, "0");
  return euro
    .formatToParts(value / 100n)
    .map((part) => (part.type === "fraction" ? fraction : part.value))
    .join("");
}

export function OrderStatus({ status }: { status: Order["status"] }) {
  return (
    <Badge tone={status === "fulfilled" ? "success" : "neutral"}>
      {statuses[status]}
    </Badge>
  );
}

export function PurchasePagination({
  basePath,
  page,
  pageSize,
  total,
  label,
}: {
  basePath: string;
  page: number;
  pageSize: number;
  total: number;
  label: string;
}) {
  const last = Math.min(maxPurchasePage, Math.ceil(total / pageSize));
  if (last < 2 || page > last) return null;

  const links = [...new Set([1, page - 1, page, page + 1, last])]
    .filter((index) => index >= 1 && index <= last)
    .sort((left, right) => left - right)
    .map((index) => ({
      label: String(index),
      ariaLabel: `Page ${String(index)}`,
      href: purchasePageHref(basePath, index),
      current: index === page,
    }));
  return <Pagination links={links} label={label} />;
}

export function PurchaseState({
  message,
  href,
  linkLabel,
}: {
  message: string;
  href?: string;
  linkLabel?: string;
}) {
  return (
    <div className="grid gap-3 rounded-card border border-border bg-surface p-5">
      <p>{message}</p>
      {href && linkLabel && (
        <Link href={href} className={purchaseLinkClass}>
          {linkLabel}
        </Link>
      )}
    </div>
  );
}
