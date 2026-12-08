export type AddOfferToCartInput = {
  offerId: string;
  quantity: 1;
};

export type AddOfferToCartResult = {
  status: "added" | "unavailable";
  offerId: string;
};

export function addOfferToCart({
  offerId,
}: AddOfferToCartInput): Promise<AddOfferToCartResult> {
  // Keep the offer-ID seam ready for the cart feature.
  return Promise.resolve({ status: "unavailable", offerId });
}
