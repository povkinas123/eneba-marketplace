import type { ReactNode } from "react";
import { cn } from "./cn";
import type { NavigationLink } from "./header";

export type FooterGroup = {
  label: string;
  links: readonly NavigationLink[];
};

export type FooterProps = {
  brand: NavigationLink;
  groups: readonly FooterGroup[];
  legal?: ReactNode;
  className?: string;
};

export function Footer({ brand, groups, legal, className }: FooterProps) {
  return (
    <footer
      className={cn(
        "border-t border-border bg-surface text-foreground",
        className,
      )}
    >
      <div className="mx-auto max-w-7xl px-4 pt-6 pb-3 sm:px-6">
        <div className="grid grid-cols-2 items-start gap-x-4 gap-y-3 md:grid-cols-[minmax(0,1.6fr)_repeat(2,minmax(0,1fr))] md:gap-x-8">
          <a
            href={brand.href}
            className="col-span-full min-h-11 justify-self-start rounded-control text-title font-bold tracking-tight wrap-anywhere underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus md:col-span-1"
          >
            {brand.label}
          </a>
          {groups.map((group) => (
            <nav key={group.label} aria-label={group.label}>
              <p className="text-label font-semibold wrap-anywhere">
                {group.label}
              </p>
              <ul>
                {group.links.map(({ href, label }) => (
                  <li key={href + ":" + label}>
                    <a
                      href={href}
                      className="inline-flex min-h-11 min-w-11 max-w-full items-center rounded-control text-body wrap-anywhere text-muted underline decoration-control underline-offset-4 hover:text-foreground hover:decoration-current focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus md:no-underline md:hover:underline md:focus-visible:underline"
                    >
                      {label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        {legal != null && (
          <div className="mt-3 border-t border-border pt-3 text-caption text-muted">
            {legal}
          </div>
        )}
      </div>
    </footer>
  );
}
