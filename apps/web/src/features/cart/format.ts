const euros = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "EUR",
});

export function formatCartPrice(cents: number) {
  const amount = BigInt(cents);
  const fraction = String(amount % 100n).padStart(2, "0");
  return euros
    .formatToParts(amount / 100n)
    .map((part) => (part.type === "fraction" ? fraction : part.value))
    .join("");
}
