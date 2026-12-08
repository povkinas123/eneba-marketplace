import type { components } from "@eneba/api-client";
import type { ReactNode } from "react";

export type HomeBlock = components["schemas"]["HomeBlock"];

export function BlockSection({
  block,
  children,
}: {
  block: HomeBlock;
  children: ReactNode;
}) {
  const titleId = `home-block-${block.id}-title`;
  return (
    <section
      className="grid min-w-0 gap-4"
      data-home-block={block.type}
      data-home-block-id={block.id}
      aria-labelledby={titleId}
    >
      <h2 id={titleId} className="text-title font-bold md:text-display">
        {block.title}
      </h2>
      {children}
    </section>
  );
}

export function BlockUnavailable({ children }: { children?: ReactNode }) {
  return (
    <div
      data-home-block-state="error"
      className="grid justify-items-start gap-3 rounded-card border border-border bg-surface p-4 text-muted sm:p-5"
    >
      <p>This section is temporarily unavailable.</p>
      {children}
    </div>
  );
}

export function BlockEmpty({ children }: { children: ReactNode }) {
  return (
    <p
      data-home-block-state="ready"
      className="rounded-card border border-border bg-surface p-4 text-muted sm:p-5"
    >
      {children}
    </p>
  );
}
