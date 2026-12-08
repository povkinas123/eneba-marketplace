import { catalogHref } from "@/features/catalog/catalog-state";
import { HomeIntro } from "@/features/home/home-intro";
import { HomePage } from "@/features/home/home-page";
import { SearchInput } from "@/features/search/search-input";

const platforms = ["Steam", "Xbox", "PlayStation", "Nintendo"];

export default function ShopPage() {
  return (
    <HomePage>
      <HomeIntro
        search={<SearchInput prominent />}
        gamesHref={catalogHref("/store", { type: ["game"] })}
        platformLinks={platforms.map((platform) => ({
          label: platform,
          href: catalogHref("/store", { type: ["game"], platform: [platform] }),
        }))}
      />
    </HomePage>
  );
}
