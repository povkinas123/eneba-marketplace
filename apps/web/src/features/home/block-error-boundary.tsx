"use client";

import { Button } from "@repo/components/button";
import { catchError, type ErrorInfo } from "next/error";
import { BlockSection, BlockUnavailable, type HomeBlock } from "./block-state";

export const BlockErrorBoundary = catchError(
  ({ block }: { block: HomeBlock }, { retry }: ErrorInfo) => (
    <BlockSection block={block}>
      <BlockUnavailable>
        <Button
          variant="secondary"
          size="sm"
          onClick={retry}
          aria-label={`Try again for ${block.title}`}
        >
          Try again
        </Button>
      </BlockUnavailable>
    </BlockSection>
  ),
);
