import type { ReactNode } from "react";

export function AuthCard({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <main className="grid flex-1 items-start justify-items-center px-4 py-6 sm:min-h-[36rem] sm:items-center sm:py-8">
      <section
        aria-labelledby="auth-title"
        className="grid w-full max-w-[26.25rem] gap-4 rounded-card border border-border bg-surface p-4 sm:px-8 sm:py-7"
      >
        <div>
          <h1 id="auth-title" className="text-display font-bold tracking-tight">
            {title}
          </h1>
          {description && (
            <p className="mt-1 text-label text-muted">{description}</p>
          )}
        </div>
        {children}
      </section>
    </main>
  );
}
