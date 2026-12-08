"use client";

import { Button } from "@repo/components/button";
import { Price } from "@repo/components/price";
import Image from "next/image";
import Link from "next/link";
import { useId, useRef, useState, type SubmitEvent } from "react";
import { productPath } from "@/lib/product-path";
import type { CartIntent, PricedCartLine } from "./cart-types";
import { formatCartPrice } from "./format";
import { maxCartQuantity } from "./guest-cart";

function stockNotice(line: PricedCartLine) {
  switch (line.status) {
    case "insufficient_stock":
      return `Only ${String(line.availableQuantity)} available.`;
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
  const inputRef = useRef<HTMLInputElement>(null);
  const draft =
    edit?.requested === intent.quantity ? edit.value : String(intent.quantity);
  const quantity = Number(draft);
  const stockMessage = priced ? stockNotice(priced) : null;
  const cannotEdit =
    priced?.status === "out_of_stock" || priced?.status === "unavailable";
  const maximum = priced
    ? Math.min(priced.availableQuantity, maxCartQuantity)
    : maxCartQuantity;
  const edited = draft !== String(intent.quantity);
  const name = priced?.productName ?? "Saved offer";
  const nameId = useId();
  const sellerId = priced?.sellerName ? nameId + "-seller" : undefined;
  const description = sellerId ? `${nameId} ${sellerId}` : nameId;

  function submitQuantity(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      edited &&
      !pending &&
      !cannotEdit &&
      Number.isInteger(quantity) &&
      quantity >= 1 &&
      quantity <= maximum &&
      quantity !== intent.quantity
    ) {
      inputRef.current?.focus();
      onUpdate(quantity);
    }
  }

  return (
    <li
      id={`cart-offer-${intent.offerId}`}
      data-offer-id={intent.offerId}
      tabIndex={stockMessage ? -1 : undefined}
      aria-describedby={stockMessage ? `${nameId}-stock` : undefined}
      className="grid min-w-0 scroll-m-4 gap-3 rounded-card border border-border bg-surface p-3.5 focus-visible:outline-2 focus-visible:outline-focus sm:p-5"
    >
      <div className="flex items-center justify-between gap-2 sm:gap-4">
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-4">
          {priced?.productImageUrl && (
            <Image
              src={priced.productImageUrl}
              alt=""
              width={74}
              height={92}
              unoptimized
              className="h-16 w-11 shrink-0 rounded-control object-cover min-[360px]:w-13 sm:h-23 sm:w-18.5"
            />
          )}
          <div className="grid min-w-0 gap-0.5">
            <h2
              id={nameId}
              className="wrap-anywhere text-label font-bold sm:text-body"
            >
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
              <p className="wrap-anywhere text-caption text-muted">
                {[priced.productPlatform, priced.productRegion]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            )}
            {priced?.sellerName && (
              <p
                id={sellerId}
                className="wrap-anywhere text-caption text-muted"
              >
                Sold by {priced.sellerName}
              </p>
            )}
          </div>
        </div>

        {priced && (
          <div className="grid shrink-0 justify-items-end text-right">
            <span className="text-body font-bold tabular-nums sm:text-title">
              {priced.lineTotalCents == null
                ? "—"
                : formatCartPrice(priced.lineTotalCents)}
            </span>
            <span className="text-caption text-muted">
              {priced.lineTotalCents == null ? "Excluded" : "Line total"}
            </span>
          </div>
        )}
      </div>

      <form
        className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-border pt-3"
        onSubmit={submitQuantity}
      >
        <div className="inline-flex items-center rounded-control border border-control">
          <Button
            variant="ghost"
            className="size-11 min-h-11 px-0 text-body"
            aria-label="Decrease quantity"
            aria-describedby={description}
            disabled={pending || cannotEdit || intent.quantity === 1}
            onClick={() => {
              inputRef.current?.focus();
              setEdit(undefined);
              onUpdate(intent.quantity - 1);
            }}
          >
            −
          </Button>
          <input
            ref={inputRef}
            aria-label="Quantity"
            aria-describedby={description}
            type="number"
            name="quantity"
            min={1}
            max={maximum}
            step={1}
            required
            value={draft}
            disabled={cannotEdit}
            readOnly={pending}
            className="w-8 rounded-control text-center text-label font-semibold tabular-nums [appearance:textfield] focus-visible:outline-2 focus-visible:outline-focus [&::-webkit-inner-spin-button]:appearance-none"
            onChange={(event) => {
              setEdit({
                requested: intent.quantity,
                value: event.target.value,
              });
            }}
          />
          <Button
            variant="ghost"
            className="size-11 min-h-11 px-0 text-body"
            aria-label="Increase quantity"
            aria-describedby={description}
            disabled={pending || cannotEdit || intent.quantity >= maximum}
            onClick={() => {
              inputRef.current?.focus();
              setEdit(undefined);
              onUpdate(intent.quantity + 1);
            }}
          >
            +
          </Button>
        </div>
        {edited && !cannotEdit && (
          <Button
            type="submit"
            variant="secondary"
            className="min-h-11"
            aria-describedby={description}
            disabled={pending || quantity === intent.quantity}
          >
            Update quantity
          </Button>
        )}
        {priced?.unitPriceCents != null && (
          <span className="inline-flex flex-wrap items-baseline gap-x-1 text-caption text-muted">
            <Price
              size="compact"
              amount={formatCartPrice(priced.unitPriceCents)}
              previousAmount={
                priced.previousUnitPriceCents != null
                  ? formatCartPrice(priced.previousUnitPriceCents)
                  : undefined
              }
              className="gap-x-1 [&>span]:text-caption"
            />
            each
          </span>
        )}
        <Button
          variant="ghost"
          className="min-h-11 px-2 text-caption text-muted"
          aria-describedby={description}
          onClick={onRemove}
          disabled={pending}
        >
          Remove
        </Button>
      </form>

      {stockMessage && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-danger/45 bg-danger/5 px-3 py-2">
          <p
            id={`${nameId}-stock`}
            className="text-caption font-semibold text-danger"
          >
            {stockMessage}
          </p>
          {priced?.status === "insufficient_stock" && (
            <Button
              variant="secondary"
              className="min-h-11"
              aria-describedby={description}
              disabled={pending}
              onClick={() => {
                inputRef.current?.focus();
                onUpdate(priced.availableQuantity);
              }}
            >
              Reduce to {priced.availableQuantity}
            </Button>
          )}
        </div>
      )}
      {priced?.priceChanged && (
        <p className="rounded-control bg-accent px-3 py-2 text-caption font-medium text-accent-foreground">
          The seller’s price changed. The cart uses the current price.
        </p>
      )}
    </li>
  );
}
