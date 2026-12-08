import type { ComponentType } from "react";
import type { HomeBlock } from "./block-state";
import { BestsellersBlock, BestsellersSkeleton } from "./blocks/bestsellers";
import {
  CategoryTilesBlock,
  CategoryTilesSkeleton,
} from "./blocks/category-tiles";
import { DealsBlock, DealsSkeleton } from "./blocks/deals";
import { HeroBannerBlock, HeroBannerSkeleton } from "./blocks/hero-banner";
import { NewReleasesBlock, NewReleasesSkeleton } from "./blocks/new-releases";

type BlockRenderer = {
  Content: ComponentType<{ block: HomeBlock }>;
  Skeleton: ComponentType;
};

export const homeBlockRegistry: ReadonlyMap<string, BlockRenderer> = new Map([
  ["hero_banner", { Content: HeroBannerBlock, Skeleton: HeroBannerSkeleton }],
  ["deals", { Content: DealsBlock, Skeleton: DealsSkeleton }],
  ["bestsellers", { Content: BestsellersBlock, Skeleton: BestsellersSkeleton }],
  [
    "new_releases",
    { Content: NewReleasesBlock, Skeleton: NewReleasesSkeleton },
  ],
  [
    "category_tiles",
    { Content: CategoryTilesBlock, Skeleton: CategoryTilesSkeleton },
  ],
]);
