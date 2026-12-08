import { BlockContent } from "../block-content";
import { BlockEmpty, type HomeBlock } from "../block-state";
import { getBestsellers, getHomepageGames } from "../queries";
import { ProductShelf, ProductShelfSkeleton } from "./product-shelf";

export async function BestsellersBlock({ block }: { block: HomeBlock }) {
  const bestsellers = await getBestsellers(block.id);

  if (bestsellers.status === "ready" && !bestsellers.data.products.length) {
    return (
      <BlockContent
        block={{ ...block, title: "Explore games" }}
        result={await getHomepageGames(block.id)}
      >
        {({ products }) => {
          const available = products.flatMap((product) =>
            product.price_cents === null
              ? []
              : [{ ...product, price_cents: product.price_cents }],
          );
          return available.length ? (
            <ProductShelf products={available} />
          ) : (
            <BlockEmpty>No games are available.</BlockEmpty>
          );
        }}
      </BlockContent>
    );
  }

  return (
    <BlockContent block={block} result={bestsellers}>
      {({ products }) => <ProductShelf products={products} />}
    </BlockContent>
  );
}

export function BestsellersSkeleton() {
  return <ProductShelfSkeleton />;
}
