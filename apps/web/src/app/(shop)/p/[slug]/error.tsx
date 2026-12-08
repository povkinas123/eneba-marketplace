"use client";

import { Button } from "@repo/components/button";

export default function ProductPageError({ retry }: { retry: () => void }) {
  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-gutter py-6 sm:px-6 sm:py-10">
      <section className="grid justify-items-start gap-4 rounded-card border border-border bg-surface p-6 sm:p-8">
        <h1 className="text-display font-bold">
          Product temporarily unavailable
        </h1>
        <Button onClick={retry}>Try again</Button>
      </section>
    </main>
  );
}
