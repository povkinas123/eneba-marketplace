import Link from "next/link";
import type { ReactNode } from "react";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="flex min-h-15 flex-wrap items-center justify-between gap-x-3 border-b border-border bg-surface px-4 sm:min-h-16 sm:px-8">
        <p className="font-bold tracking-tight sm:text-lg">
          Eneba <span className="font-medium text-muted">Marketplace</span>
        </p>
        <Link
          href="/store"
          className="inline-flex min-h-11 items-center gap-1 rounded-control text-caption font-semibold underline underline-offset-4 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus sm:text-label"
        >
          <span aria-hidden="true">←</span> Back to store
        </Link>
      </header>
      {children}
    </>
  );
}
