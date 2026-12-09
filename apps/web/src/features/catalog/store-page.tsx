import { connection } from "next/server";
import { normalizeCatalogState, readCatalogState } from "./catalog-state";
import { listProducts } from "./queries";
import { StoreControls } from "./store-controls";
import { StoreResults } from "./store-results";

export async function StorePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const state = normalizeCatalogState(await readCatalogState(searchParams));
  const page = await listProducts(state);

  return (
    <main className="mx-auto grid w-full max-w-7xl flex-1 content-start gap-4 px-gutter pt-6 pb-10 sm:px-6 sm:pt-8 sm:pb-15">
      <h1 className="text-display font-bold tracking-tight">Store</h1>
      {page ? (
        <StoreControls facets={page.facets}>
          <StoreResults page={page} state={state} />
        </StoreControls>
      ) : (
        <p
          role="status"
          className="rounded-card border border-border bg-surface p-5 text-muted"
        >
          The store is temporarily unavailable.
        </p>
      )}
    </main>
  );
}
