import type { ReactNode } from "react";
import { cn } from "./cn";

export type NavigationLink = {
  label: string;
  href: string;
};

export type HeaderProps = {
  brand: NavigationLink;
  links?: readonly NavigationLink[];
  search?: ReactNode;
  actions?: ReactNode;
  className?: string;
};

export function Header({
  brand,
  links,
  search,
  actions,
  className,
}: HeaderProps) {
  return (
    <header
      className={cn(
        "border-b border-border bg-surface text-foreground",
        className,
      )}
    >
      <div className="mx-auto grid max-w-7xl grid-cols-[auto_1fr] items-center gap-x-6 gap-y-3 px-4 py-4 sm:px-6 lg:grid-cols-[auto_1fr_auto]">
        <a
          href={brand.href}
          className="justify-self-start rounded-control text-title font-bold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          {brand.label}
        </a>
        {search != null && (
          <div className="col-span-full row-start-2 min-w-0 lg:col-span-1 lg:col-start-2 lg:row-start-1">
            {search}
          </div>
        )}
        {actions != null && (
          <div className="col-start-2 row-start-1 flex min-w-0 flex-wrap items-center justify-end gap-2 lg:col-start-3">
            {actions}
          </div>
        )}
        {links && links.length > 0 && (
          <nav aria-label="Primary" className="col-span-full">
            <ul className="flex flex-wrap gap-x-2 gap-y-1">
              {links.map(({ label, href }) => (
                <li key={href + ":" + label}>
                  <a
                    href={href}
                    className="inline-flex min-h-8 items-center rounded-pill px-3 text-label font-semibold text-muted hover:bg-surface-raised hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                  >
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </div>
    </header>
  );
}
