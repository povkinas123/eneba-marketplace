const euro = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "EUR",
});

export function formatCheckoutPrice(cents: number) {
  return euro.format(cents / 100);
}
