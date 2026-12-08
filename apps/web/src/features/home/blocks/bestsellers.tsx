import { BlockContent } from "../block-content";
import { BlockEmpty, type HomeBlock } from "../block-state";
import { getBestsellers } from "../queries";
import { ProductShelf, ProductShelfSkeleton } from "./product-shelf";

export async function BestsellersBlock({ block }: { block: HomeBlock }) {
  return (
    <BlockContent block={block} result={await getBestsellers(block.id)}>
      {({ products }) =>
        products.length ? (
          <ProductShelf products={products} />
        ) : (
          <BlockEmpty>No bestsellers yet.</BlockEmpty>
        )
      }
    </BlockContent>
  );
}

export function BestsellersSkeleton() {
  return <ProductShelfSkeleton />;
}
