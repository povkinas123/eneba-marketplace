import type { NavigationLink } from "@repo/components/header";
import type { ReactNode } from "react";

export function HomeIntro({
  search,
  gamesHref,
  platformLinks,
}: {
  search: ReactNode;
  gamesHref: string;
  platformLinks: readonly NavigationLink[];
}) {
  return (
    <section
      aria-labelledby="home-title"
      className="grid gap-5 pt-1 sm:justify-items-center sm:pt-4 sm:text-center"
    >
      <div className="grid gap-2">
        <h1
          id="home-title"
          className="text-4xl leading-tight font-bold tracking-tight sm:text-5xl"
        >
          Find your next game.
        </h1>
        <p className="text-muted">
          Shop digital games and gift cards for your platform.
        </p>
      </div>
      <div className="flex w-full max-w-2xl flex-col items-start gap-3 sm:flex-row sm:items-stretch">
        <div className="w-full min-w-0 sm:flex-1">{search}</div>
        <a
          href={gamesHref}
          className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-control bg-primary px-4 text-label font-semibold text-primary-foreground hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus active:bg-primary-active"
        >
          Browse games <span aria-hidden="true">→</span>
        </a>
      </div>
      <nav aria-label="Shop by platform">
        <ul className="flex flex-wrap gap-2 sm:justify-center">
          {platformLinks.map(({ label, href }) => (
            <li key={label}>
              <a
                href={href}
                className="inline-flex min-h-11 items-center rounded-pill border border-control bg-surface px-3 text-caption font-semibold hover:bg-surface-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                {label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </section>
  );
}
