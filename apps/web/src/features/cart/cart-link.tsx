"use client";

import { Badge } from "@repo/components/badge";
import Link from "next/link";
import { useCart } from "./index";

export function CartLink() {
  const { lines } = useCart();
  const count = lines.reduce((total, line) => total + line.quantity, 0);

  return (
    <Link
      href="/cart"
      className="inline-flex min-h-10 items-center gap-2 rounded-control border border-control bg-surface-raised px-3 text-label font-semibold text-foreground hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      Cart{" "}
      <Badge tone={count > 0 ? "accent" : "neutral"}>
        {count}
        <span className="sr-only"> {count === 1 ? "item" : "items"}</span>
      </Badge>
    </Link>
  );
}
