"use client";

import { Button } from "@repo/components/button";
import { Drawer } from "@repo/components/drawer";
import { FilterChip } from "@repo/components/filter-chip";
import { Select } from "@repo/components/select";
import { useQueryStates } from "nuqs";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import {
  catalogFacets,
  catalogParsers,
  clearCatalogFilters,
  normalizeCatalogState,
  priceBounds,
  priceDomain,
  priceThumbs,
  searchCatalogParsers,
  searchSortOptions,
  serializeCatalogFilters,
  sortOptions,
  type CatalogFacet,
  type CatalogState,
  type PriceRange,
} from "./catalog-state";
import type { CatalogFacets } from "./catalog-types";
import { FilterPanel } from "./filter-panel";
import { formatPrice, formatProductCount } from "./format";
import { StoreResultsSkeleton } from "./store-skeleton";
import { useFacetCounts } from "./use-facet-counts";

export function StoreControls({
  facets,
  children,
  searchQuery,
}: {
  facets: CatalogFacets;
  children: ReactNode;
  searchQuery?: string;
}) {
  const searching = searchQuery !== undefined;
  const sortingOptions = searching ? searchSortOptions : sortOptions;
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useQueryStates(
    searching ? searchCatalogParsers : catalogParsers,
    {
      shallow: false,
      history: "push",
      startTransition,
    },
  );
  const state = normalizeCatalogState(query, searching);

  const [mobileOpen, setMobileOpen] = useState(false);
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 64rem)");
    function closeOnDesktop(event: MediaQueryListEvent) {
      if (event.matches) setMobileOpen(false);
    }
    desktop.addEventListener("change", closeOnDesktop);
    return () => {
      desktop.removeEventListener("change", closeOnDesktop);
    };
  }, []);

  const scope = serializeCatalogFilters({ ...state, q: searchQuery ?? null });
  const [draft, setDraft] = useState<{
    scope: string;
    range: PriceRange;
  } | null>(null);
  const [gesture, setGesture] = useState(0);
  const domain = priceDomain(state, facets.price);
  const activeRange = draft?.scope === scope ? draft.range : null;
  const draftBounds =
    activeRange && domain
      ? { ...priceBounds(state, domain, activeRange), gesture }
      : null;
  const counts = useFacetCounts(scope, draftBounds);

  function commit(changes: Partial<CatalogState>) {
    setGesture((current) => current + 1);
    setDraft(null);
    void setQuery({ ...changes, page: 1 });
  }

  function changeFacet(group: CatalogFacet, value: string, checked: boolean) {
    const current = state[group];
    const next = checked
      ? [...new Set([...current, value])].sort()
      : current.filter((entry) => entry !== value);
    commit({ [group]: next });
  }

  const labels = catalogFacets.flatMap((group) =>
    state[group].map((value) => ({
      key: `${group}:${value}`,
      label:
        facets[group].find((option) => option.value === value)?.label ?? value,
      onRemove: () => {
        changeFacet(group, value, false);
      },
    })),
  );
  if (state.min_price_cents !== null) {
    labels.push({
      key: "min_price_cents",
      label: `From ${formatPrice(state.min_price_cents)}`,
      onRemove: () => {
        commit({ min_price_cents: null });
      },
    });
  }
  if (state.max_price_cents !== null) {
    labels.push({
      key: "max_price_cents",
      label: `Up to ${formatPrice(state.max_price_cents)}`,
      onRemove: () => {
        commit({ max_price_cents: null });
      },
    });
  }
  const panel = {
    facets,
    selected: state,
    domain,
    range: domain ? (activeRange ?? priceThumbs(state, domain)) : null,
    onChoiceChange: changeFacet,
    onRangeChange: (range: PriceRange) => {
      setDraft({ scope, range });
    },
    onRangeCommit: (range: PriceRange) => {
      if (domain) commit(priceBounds(state, domain, range));
    },
    onClear: () => {
      commit(clearCatalogFilters);
    },
    hasFilters: labels.length > 0,
  };

  return (
    <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[14rem_minmax(0,1fr)] xl:grid-cols-[15rem_minmax(0,1fr)]">
      <div className="hidden lg:block">
        <FilterPanel
          {...panel}
          preview={draftBounds && !mobileOpen ? counts : null}
        />
      </div>
      <div className="grid min-w-0 gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="lg:hidden">
            <Drawer
              trigger={<Button variant="secondary">Open filters</Button>}
              title="Filters"
              open={mobileOpen}
              onOpenChange={setMobileOpen}
            >
              <FilterPanel {...panel} preview={draftBounds ? counts : null} />
              <Button
                onClick={() => {
                  setMobileOpen(false);
                }}
              >
                Show results
              </Button>
            </Drawer>
          </div>
          <p
            data-store-total
            className="order-last basis-full text-label text-muted lg:order-0 lg:basis-auto lg:pb-2"
            role="status"
          >
            {formatProductCount(facets.total)}
          </p>
          <div className="ml-auto w-45 max-w-full">
            <Select
              label="Sort by"
              options={sortingOptions}
              value={state.sort}
              onValueChange={(value) => {
                const sort = sortingOptions.find(
                  (option) => option.value === value,
                );
                if (sort) commit({ sort: sort.value });
              }}
            />
          </div>
        </div>
        {labels.length > 0 && (
          <ul aria-label="Active filters" className="flex flex-wrap gap-2">
            {labels.map(({ key, label, onRemove }) => (
              <li key={key} className="min-w-0">
                <FilterChip label={label} onRemove={onRemove} />
              </li>
            ))}
          </ul>
        )}
        <div aria-busy={pending}>
          {pending ? <StoreResultsSkeleton /> : children}
        </div>
      </div>
    </div>
  );
}
