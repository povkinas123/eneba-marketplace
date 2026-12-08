import type { components } from "@eneba/api-client";
import Image from "next/image";
import { BlockContent } from "../block-content";
import { BlockEmpty, type HomeBlock } from "../block-state";
import { getHeroBanner } from "../queries";

const bannerLayout = "grid gap-4 md:grid-cols-2";

export async function HeroBannerBlock({ block }: { block: HomeBlock }) {
  return (
    <BlockContent block={block} result={await getHeroBanner(block.id)}>
      {({ banners }) =>
        banners.length ? (
          <HeroBanners banners={banners} />
        ) : (
          <BlockEmpty>No featured promotions.</BlockEmpty>
        )
      }
    </BlockContent>
  );
}

function HeroBanners({
  banners,
}: {
  banners: components["schemas"]["HomeBanner"][];
}) {
  return (
    <ul className={bannerLayout} data-home-block-state="ready">
      {banners.map((banner) => (
        <li
          key={banner.id}
          className="overflow-hidden rounded-card border border-border bg-surface shadow-card"
        >
          <div className="relative aspect-10/3 bg-surface-raised">
            <Image
              src={banner.image_url}
              alt=""
              fill
              unoptimized
              sizes="(min-width: 1280px) 610px, (min-width: 768px) 50vw, 100vw"
              className="object-cover"
            />
          </div>
          <div className="px-4 py-3 font-semibold sm:px-5 sm:py-4">
            {banner.href === "/" ? (
              banner.title
            ) : (
              <a
                href={banner.href}
                className="rounded-control text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                {banner.title}
              </a>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function HeroBannerSkeleton() {
  return (
    <div
      aria-hidden="true"
      data-home-block-state="loading"
      className={bannerLayout}
    >
      {[0, 1].map((item) => (
        <div
          key={item}
          className="overflow-hidden rounded-card border border-border bg-surface motion-safe:animate-pulse"
        >
          <div className="aspect-10/3 bg-surface-raised" />
          <div className="m-4 h-6 w-40 rounded-control bg-surface-raised" />
        </div>
      ))}
    </div>
  );
}
