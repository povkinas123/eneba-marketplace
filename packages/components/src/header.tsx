import type { ReactNode } from "react";
import { cn } from "./cn";

export type NavigationLink = {
  label: string;
  href: string;
  current?: boolean;
};

export type HeaderProps = {
  brand: NavigationLink & { compactLabel?: string };
  links?: readonly NavigationLink[];
  navigation?: ReactNode;
  search?: ReactNode;
  actions?: ReactNode;
  className?: string;
};

export function Header({
  brand,
  links,
  navigation,
  search,
  actions,
  className,
}: HeaderProps) {
  const primaryLinks =
    navigation ?? (links?.length ? <HeaderLinks links={links} /> : null);

  return (
    <header
      className={cn(
        "border-b border-border bg-surface text-foreground",
        className,
      )}
    >
      <div className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 px-4 py-2 [reading-flow:grid-rows] sm:px-6 lg:grid-cols-[auto_auto_minmax(0,1fr)_auto] lg:gap-x-4 lg:py-3">
        <a
          href={brand.href}
          aria-label={brand.compactLabel ? brand.label : undefined}
          className="col-start-1 row-start-1 inline-flex min-h-11 items-center justify-self-start rounded-control text-lg font-bold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          {brand.compactLabel ? (
            <>
              <span className="lg:hidden">{brand.compactLabel}</span>
              <span className="hidden lg:inline">{brand.label}</span>
            </>
          ) : (
            brand.label
          )}
        </a>
        {actions != null && (
          <div className="col-start-2 row-start-1 flex min-w-0 flex-wrap items-center justify-end gap-1 lg:col-start-4">
            {actions}
          </div>
        )}
        {search != null && (
          <div className="col-span-full row-start-2 min-w-0 lg:col-span-1 lg:col-start-3 lg:row-start-1">
            {search}
          </div>
        )}
        {primaryLinks != null && (
          <nav
            aria-label="Primary"
            className={cn(
              "col-span-full lg:col-span-1 lg:col-start-2 lg:row-start-1",
              search != null ? "row-start-3" : "row-start-2",
            )}
          >
            {primaryLinks}
          </nav>
        )}
      </div>
    </header>
  );
}

export function HeaderLinks({ links }: { links: readonly NavigationLink[] }) {
  return (
    <ul className="flex flex-wrap gap-1">
      {links.map(({ label, href, current }) => (
        <li key={href + ":" + label}>
          <a
            href={href}
            aria-current={current ? "page" : undefined}
            className="inline-flex min-h-11 items-center rounded-control px-2.5 text-label font-semibold text-foreground hover:bg-surface-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus aria-[current=page]:bg-accent aria-[current=page]:text-accent-foreground"
          >
            {label}
          </a>
        </li>
      ))}
    </ul>
  );
}
