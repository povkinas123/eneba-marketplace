import type { ReactNode } from "react";

export function AuthCard({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto w-full max-w-lg flex-1 px-4 py-10 sm:py-16">
      <section className="grid gap-6 rounded-card border border-control bg-surface-raised p-6 sm:p-8">
        <h1 className="text-title font-semibold">{title}</h1>
        {children}
      </section>
    </main>
  );
}
