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
      className="inline-flex min-h-11 items-center gap-1.5 rounded-control border border-border px-2.5 text-label font-semibold text-foreground hover:bg-surface-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
    >
      <span
        aria-hidden="true"
        className="relative mt-1 size-3.5 rounded-xs border-[1.5px] border-current before:absolute before:-top-1.5 before:left-1/2 before:h-1.5 before:w-1.5 before:-translate-x-1/2 before:rounded-t-full before:border-[1.5px] before:border-b-0 before:border-current"
      />
      <span className="sr-only lg:not-sr-only">Cart</span>{" "}
      <Badge tone={count > 0 ? "accent" : "neutral"}>
        {count}
        <span className="sr-only"> {count === 1 ? "item" : "items"}</span>
      </Badge>
    </Link>
  );
}
