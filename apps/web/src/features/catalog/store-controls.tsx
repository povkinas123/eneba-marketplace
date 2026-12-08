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

const productTypes = [
  { label: "All products", value: [] },
  { label: "Games", value: ["game"] },
  { label: "Gift cards", value: ["gift_card"] },
] satisfies { label: string; value: CatalogState["type"] }[];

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
    guided: !searching,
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
    <>
      {!searching && (
        <div
          role="group"
          aria-label="Product type"
          className="mb-2 flex flex-wrap gap-2 sm:mb-3"
        >
          {productTypes.map(({ label, value }) => {
            const active =
              state.type.length === value.length && state.type[0] === value[0];
            return (
              <Button
                key={label}
                variant="secondary"
                aria-pressed={active}
                className="min-h-11 rounded-pill bg-surface px-3 text-caption aria-pressed:border-focus aria-pressed:bg-accent aria-pressed:text-accent-foreground enabled:hover:bg-surface-raised sm:px-4 sm:text-label"
                onClick={() => {
                  if (!active) commit({ type: value });
                }}
              >
                {label}
              </Button>
            );
          })}
        </div>
      )}
      <div
        className={`grid min-w-0 items-start gap-6 lg:grid-cols-[14rem_minmax(0,1fr)] ${searching ? "xl:grid-cols-[15rem_minmax(0,1fr)]" : ""}`}
      >
        <div className="hidden lg:block">
          <FilterPanel
            {...panel}
            heading={searching ? undefined : "Filters"}
            preview={draftBounds && !mobileOpen ? counts : null}
          />
        </div>
        <div className="grid min-w-0 gap-4">
          <div
            className={`flex flex-wrap justify-between ${searching ? "items-end gap-3" : "items-center gap-2"}`}
          >
            <div className="lg:hidden">
              <Drawer
                trigger={
                  searching ? (
                    <Button variant="secondary">Open filters</Button>
                  ) : (
                    <Button
                      variant="secondary"
                      className="min-h-11 bg-surface"
                      aria-label={
                        labels.length
                          ? `Open filters (${String(labels.length)})`
                          : "Open filters"
                      }
                    >
                      {labels.length
                        ? `Filters (${String(labels.length)})`
                        : "Filters"}
                    </Button>
                  )
                }
                title="Filters"
                side={searching ? "right" : "bottom"}
                open={mobileOpen}
                onOpenChange={setMobileOpen}
              >
                <FilterPanel {...panel} preview={draftBounds ? counts : null} />
                <div
                  className={
                    searching
                      ? "grid"
                      : "sticky bottom-0 grid bg-background py-2"
                  }
                >
                  <Button
                    className={searching ? undefined : "min-h-11"}
                    onClick={() => {
                      setMobileOpen(false);
                    }}
                  >
                    {searching || pending
                      ? "Show results"
                      : `Show ${formatProductCount(facets.total)}`}
                  </Button>
                </div>
              </Drawer>
            </div>
            <p
              data-store-total
              className={`order-last basis-full text-muted lg:order-0 lg:basis-auto ${searching ? "text-label lg:pb-2" : "text-caption font-semibold"}`}
              role="status"
            >
              {formatProductCount(facets.total)}
            </p>
            <div
              className={`ml-auto max-w-full ${searching ? "w-45" : "w-50 max-[23rem]:w-43"}`}
            >
              <Select
                label="Sort by"
                className={
                  searching
                    ? undefined
                    : "grid-cols-[auto_minmax(0,1fr)] items-center gap-2 [&_[role=combobox]]:min-h-11"
                }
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
    </>
  );
}
