import { Button } from "@repo/components/button";
import { Input } from "@repo/components/input";
import { Price } from "@repo/components/price";
import Image from "next/image";
import Link from "next/link";
import { useId, useState, type SubmitEvent } from "react";
import { productPath } from "@/lib/product-path";
import type { CartIntent, PricedCartLine } from "./cart-types";
import { formatCartPrice } from "./format";

function stockNotice(line: PricedCartLine) {
  switch (line.status) {
    case "insufficient_stock":
      return `Only ${String(line.availableQuantity)} in stock. Reduce the quantity or remove this offer.`;
    case "out_of_stock":
      return "Out of stock. Remove this offer or check again later.";
    case "unavailable":
      return "This offer is no longer available. Remove it from your cart.";
    case "available":
      return null;
  }
}

export function CartLine({
  intent,
  priced,
  pending,
  onUpdate,
  onRemove,
}: {
  intent: CartIntent;
  priced?: PricedCartLine;
  pending: boolean;
  onUpdate: (quantity: number) => void;
  onRemove: () => void;
}) {
  const [edit, setEdit] = useState<{ requested: number; value: string }>();
  const draft =
    edit?.requested === intent.quantity ? edit.value : String(intent.quantity);
  const stockMessage = priced ? stockNotice(priced) : null;
  const name = priced?.productName ?? "Saved offer";
  const nameId = useId();
  const sellerId = priced?.sellerName ? nameId + "-seller" : undefined;
  const description = sellerId ? `${nameId} ${sellerId}` : nameId;

  function submitQuantity(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const quantity = Number(draft);
    if (Number.isInteger(quantity) && quantity >= 1 && quantity <= 99) {
      onUpdate(quantity);
    }
  }

  return (
    <li
      data-offer-id={intent.offerId}
      className="grid gap-4 rounded-card border border-border bg-surface p-4 sm:p-5"
    >
      <div className="flex items-start gap-4">
        {priced?.productImageUrl && (
          <Image
            src={priced.productImageUrl}
            alt=""
            width={96}
            height={80}
            unoptimized
            className="h-16 w-20 shrink-0 rounded-control object-cover sm:h-20 sm:w-24"
          />
        )}
        <div className="grid min-w-0 flex-1 gap-1">
          <h2 id={nameId} className="wrap-break-word text-body font-bold">
            {priced?.productSlug ? (
              <Link
                href={productPath(priced.productSlug)}
                className="rounded-control underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                {name}
              </Link>
            ) : (
              name
            )}
          </h2>
          {(priced?.productPlatform || priced?.productRegion) && (
            <p className="wrap-break-word text-caption text-muted">
              {[priced.productPlatform, priced.productRegion]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
          {priced?.sellerName && (
            <p
              id={sellerId}
              className="wrap-break-word text-caption text-muted"
            >
              Sold by {priced.sellerName}
            </p>
          )}
          {priced?.unitPriceCents != null && (
            <Price
              prefix="Unit price"
              size="compact"
              amount={formatCartPrice(priced.unitPriceCents)}
              previousAmount={
                priced.previousUnitPriceCents != null
                  ? formatCartPrice(priced.previousUnitPriceCents)
                  : undefined
              }
            />
          )}
          {priced?.priceChanged && (
            <p className="text-caption text-muted">
              The seller’s price changed. The cart uses the current price.
            </p>
          )}
        </div>
      </div>

      {stockMessage && (
        <p className="text-body text-foreground">{stockMessage}</p>
      )}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={submitQuantity}
        >
          <div className="w-24">
            <Input
              label="Quantity"
              name="quantity"
              type="number"
              min={1}
              max={99}
              step={1}
              required
              value={draft}
              aria-describedby={description}
              onChange={(event) => {
                setEdit({
                  requested: intent.quantity,
                  value: event.target.value,
                });
              }}
              disabled={pending || priced?.status === "unavailable"}
            />
          </div>
          <Button
            type="submit"
            variant="secondary"
            aria-describedby={description}
            disabled={
              pending ||
              Number(draft) === intent.quantity ||
              priced?.status === "unavailable"
            }
          >
            Update quantity
          </Button>
          <Button
            variant="ghost"
            aria-describedby={description}
            onClick={onRemove}
            disabled={pending}
          >
            Remove
          </Button>
        </form>

        {priced?.lineTotalCents != null && (
          <Price
            prefix="Line total"
            size="compact"
            amount={formatCartPrice(priced.lineTotalCents)}
          />
        )}
      </div>
    </li>
  );
}
