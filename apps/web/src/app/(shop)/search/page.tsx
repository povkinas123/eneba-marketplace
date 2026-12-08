import type { Metadata } from "next";
import { connection } from "next/server";
import {
  catalogFilterQuery,
  normalizeCatalogState,
  readSearchCatalogState,
  searchCatalogHref,
} from "@/features/catalog/catalog-state";
import { StoreControls } from "@/features/catalog/store-controls";
import { StoreResults } from "@/features/catalog/store-results";
import { searchProducts } from "@/features/search/queries";
import {
  maxSearchQueryLength,
  normalizeSearchInput,
} from "@/features/search/search-input-query";

export const metadata: Metadata = {
  title: "Search | Eneba Marketplace",
};

export default async function SearchPage({
  searchParams,
}: PageProps<"/search">) {
  await connection();
  const URLState = await readSearchCatalogState(searchParams);
  const state = normalizeCatalogState(URLState, true);
  const q = URLState.q?.trim() ?? "";
  const length = Array.from(normalizeSearchInput(q)).length;
  const valid = length >= 2 && length <= maxSearchQueryLength;
  const page = valid
    ? await searchProducts({
        ...catalogFilterQuery(state),
        q,
        sort: state.sort,
        page: state.page,
        page_size: state.page_size,
      })
    : null;

  return (
    <main className="mx-auto grid w-full max-w-7xl flex-1 content-start gap-6 px-gutter py-6 sm:px-6 sm:py-10">
      <h1 className="text-display font-bold wrap-break-word">
        {valid ? `Search results for “${q}”` : "Search"}
      </h1>
      {page ? (
        <>
          {page.did_you_mean && (
            <p className="text-body text-foreground">
              Did you mean{" "}
              <a
                href={searchCatalogHref("/search", {
                  ...state,
                  q: page.did_you_mean,
                  page: 1,
                })}
                className="rounded-control font-semibold text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                {page.did_you_mean}
              </a>
              ?
            </p>
          )}
          <StoreControls facets={page.facets} searchQuery={q}>
            <StoreResults page={page} state={state} searchQuery={q} />
          </StoreControls>
        </>
      ) : (
        <p
          role="status"
          className="rounded-card border border-border bg-surface p-5 text-muted"
        >
          {valid
            ? "Search is temporarily unavailable."
            : q
              ? "Enter a search term of 2 to 100 characters."
              : "Search for a game or gift card using the search box above."}
        </p>
      )}
    </main>
  );
}
