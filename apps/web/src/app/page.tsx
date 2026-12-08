import { Badge } from "@repo/components/badge";
import { ProductCard } from "@repo/components/product-card";
import { HealthPanel } from "@/features/home/health-panel";

export default function HomePage() {
  return (
    <main className="mx-auto grid w-full max-w-6xl flex-1 items-start gap-8 px-gutter py-8 sm:py-12 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <section id="featured" aria-labelledby="featured-title">
        <h1 id="featured-title" className="mb-5 text-display font-bold">
          Featured game
        </h1>
        <div className="max-w-72">
          <ProductCard
            title="Orbit Runner"
            headingLevel={2}
            platform="PC"
            region="Global"
            badge={<Badge tone="accent">Digital key</Badge>}
            price={{ amount: "$12.00", previousAmount: "$18.00" }}
          />
        </div>
      </section>
      <section
        id="api-health"
        aria-labelledby="api-health-title"
        className="grid gap-3 rounded-card border border-border bg-surface p-5"
      >
        <h2 id="api-health-title" className="text-title font-bold">
          API health
        </h2>
        <HealthPanel />
      </section>
    </main>
  );
}
