import type { components } from "@eneba/api-client";
import { BlockContent } from "../block-content";
import { BlockEmpty, type HomeBlock } from "../block-state";
import { getCategoryTiles } from "../queries";

const tileLayout =
  "grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5";

export async function CategoryTilesBlock({ block }: { block: HomeBlock }) {
  return (
    <BlockContent block={block} result={await getCategoryTiles(block.id)}>
      {({ tiles }) =>
        tiles.length ? (
          <CategoryTiles tiles={tiles} />
        ) : (
          <BlockEmpty>No categories are available.</BlockEmpty>
        )
      }
    </BlockContent>
  );
}

function CategoryTiles({
  tiles,
}: {
  tiles: components["schemas"]["CategoryTile"][];
}) {
  return (
    <ul className={tileLayout} data-home-block-state="ready">
      {tiles.map((tile) => (
        <li
          key={tile.id}
          className="flex min-h-20 items-end rounded-card border border-border bg-linear-to-br from-surface-raised to-surface p-4 text-label font-bold wrap-break-word text-foreground sm:min-h-24"
        >
          {tile.title}
        </li>
      ))}
    </ul>
  );
}

export function CategoryTilesSkeleton() {
  return (
    <div
      aria-hidden="true"
      data-home-block-state="loading"
      className={tileLayout}
    >
      {[0, 1, 2, 3, 4].map((item) => (
        <div
          key={item}
          className="min-h-20 rounded-card border border-border bg-surface-raised motion-safe:animate-pulse sm:min-h-24"
        />
      ))}
    </div>
  );
}
