import { BlockContent } from "../block-content";
import { BlockEmpty, type HomeBlock } from "../block-state";
import { getDeals } from "../queries";
import { ProductShelf, ProductShelfSkeleton } from "./product-shelf";

export async function DealsBlock({ block }: { block: HomeBlock }) {
  return (
    <BlockContent block={block} result={await getDeals(block.id)}>
      {({ products }) =>
        products.length ? (
          <ProductShelf products={products} />
        ) : (
          <BlockEmpty>No deals are available.</BlockEmpty>
        )
      }
    </BlockContent>
  );
}

export function DealsSkeleton() {
  return <ProductShelfSkeleton />;
}
