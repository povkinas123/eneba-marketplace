import { connection } from "next/server";
import { Suspense, type ReactNode } from "react";
import { BlockErrorBoundary } from "./block-error-boundary";
import { BlockSection } from "./block-state";
import { getHomeLayout } from "./queries";
import { homeBlockRegistry } from "./registry";

export async function HomePage({ children }: { children: ReactNode }) {
  await connection();
  const result = await getHomeLayout();
  const layout = result.status === "ready" ? result.data : null;
  const blocks = layout?.blocks
    .flatMap((block) => {
      const renderer = homeBlockRegistry.get(block.type);
      return renderer ? [{ block, ...renderer }] : [];
    })
    .sort(
      (a, b) =>
        Number(b.block.type === "bestsellers") -
        Number(a.block.type === "bestsellers"),
    );

  return (
    <main className="mx-auto grid w-full max-w-7xl flex-1 content-start gap-8 px-gutter py-6 sm:gap-12 sm:px-6 sm:py-10">
      {children}
      {blocks?.map(({ block, Content, Skeleton }) => (
        <BlockErrorBoundary key={block.id} block={block}>
          <Suspense
            fallback={
              <BlockSection block={block}>
                <Skeleton />
              </BlockSection>
            }
          >
            <Content block={block} />
          </Suspense>
        </BlockErrorBoundary>
      ))}
      {!layout && (
        <p className="rounded-card border border-border bg-surface p-5 text-muted">
          The homepage is temporarily unavailable.
        </p>
      )}
      {blocks?.length === 0 && (
        <p className="rounded-card border border-border bg-surface p-5 text-muted">
          No sections are available.
        </p>
      )}
    </main>
  );
}
