const euros = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "EUR",
});

export function formatPrice(cents: number) {
  return euros.format(cents / 100);
}

export const formatProductCount = (total: number) =>
  `${total.toLocaleString("en-US")} ${total === 1 ? "product" : "products"}`;
