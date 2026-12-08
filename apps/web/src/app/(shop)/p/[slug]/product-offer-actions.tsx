"use client";

import { useState } from "react";
import { addOfferToCart, type AddOfferToCartResult } from "@/features/cart";
import type { ProductOffer } from "@/features/catalog/catalog-types";
import { formatPrice } from "@/features/catalog/format";
import { OfferList } from "@/features/catalog/offer-list";

type Selection = {
  offer: ProductOffer;
  status: "pending" | AddOfferToCartResult["status"];
};

export function ProductOfferActions({ offers }: { offers: ProductOffer[] }) {
  const [selection, setSelection] = useState<Selection | null>(null);

  async function chooseOffer(offer: ProductOffer) {
    setSelection({ offer, status: "pending" });
    try {
      const { status } = await addOfferToCart({
        offerId: offer.id,
        quantity: 1,
      });
      setSelection({ offer, status });
    } catch {
      setSelection({ offer, status: "unavailable" });
    }
  }

  let status: string | null = null;
  if (selection) {
    const offerLabel = `${selection.offer.seller.name} at ${formatPrice(selection.offer.price_cents)}`;
    if (selection.status === "added") {
      status = `Added the offer from ${offerLabel} to your cart.`;
    } else {
      status = `Selected ${offerLabel}.`;
      if (selection.status === "unavailable") {
        status += " Cart is not available yet.";
      }
    }
  }

  return (
    <OfferList
      offers={offers}
      selectedOfferId={selection?.offer.id}
      pending={selection?.status === "pending"}
      status={status}
      onChooseOffer={(offer) => {
        void chooseOffer(offer);
      }}
    />
  );
}
