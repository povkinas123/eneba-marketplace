import { BlockContent } from "../block-content";
import { BlockEmpty, type HomeBlock } from "../block-state";
import { getNewReleases } from "../queries";
import { ProductShelf, ProductShelfSkeleton } from "./product-shelf";

export async function NewReleasesBlock({ block }: { block: HomeBlock }) {
  return (
    <BlockContent block={block} result={await getNewReleases(block.id)}>
      {({ products }) =>
        products.length ? (
          <ProductShelf products={products} />
        ) : (
          <BlockEmpty>No new releases are available.</BlockEmpty>
        )
      }
    </BlockContent>
  );
}

export function NewReleasesSkeleton() {
  return <ProductShelfSkeleton detail />;
}
