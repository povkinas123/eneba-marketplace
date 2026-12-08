import type { ReactNode } from "react";
import { BlockSection, BlockUnavailable, type HomeBlock } from "./block-state";
import type { HomeResponse } from "./queries";

export function BlockContent<T>({
  block,
  result,
  children,
}: {
  block: HomeBlock;
  result: HomeResponse<T>;
  children: (data: T) => ReactNode;
}) {
  if (result.status === "missing") return null;

  return (
    <BlockSection block={block}>
      {result.status === "ready" ? children(result.data) : <BlockUnavailable />}
    </BlockSection>
  );
}
