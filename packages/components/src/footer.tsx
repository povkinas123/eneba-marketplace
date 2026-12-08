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
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap justify-between gap-x-12 gap-y-6">
          <a
            href={brand.href}
            className="self-start rounded-control text-title font-bold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            {brand.label}
          </a>
          <div className="flex flex-wrap gap-x-10 gap-y-6">
            {groups.map((group) => (
              <nav key={group.label} aria-label={group.label}>
                <p className="mb-2 text-label font-semibold">{group.label}</p>
                <ul className="space-y-1">
                  {group.links.map(({ href, label }) => (
                    <li key={href + ":" + label}>
                      <a
                        href={href}
                        className="inline-flex min-h-8 items-center rounded-control text-body text-muted underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                      >
                        {label}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
        </div>
        {legal != null && (
          <div className="border-t border-border pt-4 text-caption text-muted">
            {legal}
          </div>
        )}
      </div>
    </footer>
  );
}
