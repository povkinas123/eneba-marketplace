"use client";

import { useState } from "react";
import { useCart, type PricedCartLine } from "@/features/cart";
import { formatCartPrice } from "@/features/cart/format";
import type { ProductOffer } from "@/features/catalog/catalog-types";
import { OfferList } from "@/features/catalog/offer-list";
import { useHydrated } from "@/lib/use-hydrated";

type Selection = {
  offerId?: string;
  message: string;
};

function offerFeedback(offer: ProductOffer, current: PricedCartLine) {
  const seller = current.sellerName ?? offer.seller.name;
  let message =
    current.unitPriceCents == null
      ? `Added the offer from ${seller} to your cart.`
      : `Added the offer from ${seller} at ${formatCartPrice(current.unitPriceCents)} to your cart.`;
  if (current.priceChanged && current.previousUnitPriceCents != null) {
    message += ` The previous price was ${formatCartPrice(current.previousUnitPriceCents)}.`;
  }
  switch (current.status) {
    case "insufficient_stock":
      return message + ` Only ${String(current.availableQuantity)} in stock.`;
    case "out_of_stock":
      return message + " The offer is now out of stock.";
    case "unavailable":
      return message + " The offer is no longer available.";
    case "available":
      return message;
  }
}

export function ProductOfferActions({ offers }: { offers: ProductOffer[] }) {
  const [selection, setSelection] = useState<Selection | null>(null);
  const { addToCart, pending } = useCart();
  const hydrated = useHydrated();

  async function chooseOffer(offer: ProductOffer) {
    const result = await addToCart({
      offerId: offer.id,
      quantity: 1,
      lastQuotedUnitPriceCents: offer.price_cents,
    });
    if (result.status === "error") {
      setSelection({ message: result.message });
      return;
    }
    const current = result.quote.lines.find(
      (line) => line.offerId === offer.id,
    );
    if (current) {
      setSelection({
        offerId: offer.id,
        message: offerFeedback(offer, current),
      });
    }
  }

  return (
    <OfferList
      offers={offers}
      selectedOfferId={selection?.offerId}
      pending={!hydrated || pending}
      status={selection?.message}
      onChooseOffer={(offer) => {
        void chooseOffer(offer);
      }}
    />
  );
}
