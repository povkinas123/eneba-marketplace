import { cn } from "./cn";

export type PaginationLink = {
  label: string;
  href: string;
  current?: boolean;
  ariaLabel?: string;
};

export type PaginationProps = {
  links: readonly PaginationLink[];
  label?: string;
  className?: string;
};

export function Pagination({
  links,
  label = "Pagination",
  className,
}: PaginationProps) {
  if (links.length === 0) return null;

  return (
    <nav aria-label={label} className={className}>
      <ul className="flex flex-wrap items-center justify-center gap-2">
        {links.map(({ label, href, current, ariaLabel }) => (
          <li key={label}>
            <a
              href={href}
              aria-label={ariaLabel}
              aria-current={current ? "page" : undefined}
              className={cn(
                "inline-flex min-h-10 min-w-10 items-center justify-center rounded-control border px-3 text-label font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus",
                current
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-control bg-surface-raised text-foreground hover:bg-surface",
              )}
            >
              {label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
