"use client";

import { Collapsible } from "@base-ui/react/collapsible";
import type { ReactNode } from "react";
import { cn } from "./cn";

export type DisclosureProps = {
  label: string;
  children: ReactNode;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
};

export function Disclosure({
  label,
  children,
  className,
  ...props
}: DisclosureProps) {
  return (
    <Collapsible.Root
      {...props}
      className={cn("border-b border-border text-foreground", className)}
    >
      <Collapsible.Trigger className="group flex min-h-10 w-full items-center justify-between gap-3 rounded-control px-2 text-left text-label font-semibold hover:bg-surface-raised focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
        {label}
        <span
          aria-hidden="true"
          className="size-2 shrink-0 -translate-y-0.5 rotate-45 border-r-2 border-b-2 text-muted group-data-panel-open:translate-y-0.5 group-data-panel-open:rotate-225"
        />
      </Collapsible.Trigger>
      <Collapsible.Panel className="px-2 pt-1 pb-3">
        {children}
      </Collapsible.Panel>
    </Collapsible.Root>
  );
}
