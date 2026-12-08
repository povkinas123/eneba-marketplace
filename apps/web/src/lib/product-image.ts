// Match the title order in the synthetic snapshot generator. Editions repeat
// this sequence, and gift cards use the first eight titles in groups of ten.
const demoTitles = [
  "orbit-workshop",
  "mosslight-harbor",
  "anvil-moon",
  "paper-caravan",
  "quiet-current",
  "cinder-observatory",
  "cloud-orchard",
  "amber-circuit",
  "tin-comet",
  "tidal-library",
  "lantern-foundry",
  "bramble-signal",
  "saltglass-station",
  "last-kite",
  "fern-assembly",
  "indigo-switchyard",
  "sundial-county",
  "pebble-relay",
  "copper-meadow",
  "stillwater-atlas",
];

const demoProductSlug =
  /^demo-(gift-cards|nintendo|playstation|steam|xbox)-(\d{2})$/;

export function productImageUrl(
  product?: { slug: string; image_url?: string | null } | null,
): string | null {
  if (!product) return null;
  if (product.image_url) return product.image_url;

  const match = demoProductSlug.exec(product.slug);
  if (!match) return null;

  const index = Number(match[2]) - 1;
  if (index < 0 || index >= 80) return null;

  const giftCard = match[1] === "gift-cards";
  const title =
    demoTitles[giftCard ? Math.floor(index / 10) : index % demoTitles.length];
  if (!title) return null;

  return giftCard
    ? `/seed/gift-cards/${title}.webp`
    : `/seed/products/${title}/cover.webp`;
}
