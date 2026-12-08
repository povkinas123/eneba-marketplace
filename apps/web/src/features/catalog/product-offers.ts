import type { ProductOffer } from "./catalog-types";

export function bestProductOffer(offers: readonly ProductOffer[]) {
  // The catalog orders offers by price, seller slug and offer ID.
  return offers.find((offer) => offer.stock > 0);
}
