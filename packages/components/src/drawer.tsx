"use client";

import { Drawer as BaseDrawer } from "@base-ui/react/drawer";
import type { ReactElement, ReactNode } from "react";
import { cn } from "./cn";

export type DrawerProps = {
  trigger: ReactElement;
  title: string;
  children: ReactNode;
  side?: "right" | "bottom";
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
};

export function Drawer({
  trigger,
  title,
  children,
  side = "right",
  open,
  onOpenChange,
  className,
}: DrawerProps) {
  const bottom = side === "bottom";
  return (
    <BaseDrawer.Root
      open={open}
      onOpenChange={onOpenChange}
      swipeDirection={bottom ? "down" : "right"}
    >
      <BaseDrawer.Trigger render={trigger} />
      <BaseDrawer.Portal>
        <BaseDrawer.Backdrop className="fixed inset-0 z-40 bg-black/60 transition-opacity motion-reduce:transition-none data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <BaseDrawer.Viewport
          className={cn(
            "fixed inset-0 z-50 flex",
            bottom ? "items-end justify-center" : "justify-end",
          )}
        >
          <BaseDrawer.Popup
            className={cn(
              "w-full overflow-y-auto overscroll-contain border-border bg-background text-foreground shadow-overlay transition-transform motion-reduce:transition-none",
              bottom
                ? "max-h-[85dvh] max-w-lg rounded-t-card border-t data-ending-style:translate-y-full data-starting-style:translate-y-full"
                : "h-full max-w-sm border-l data-ending-style:translate-x-full data-starting-style:translate-x-full",
              className,
            )}
          >
            <BaseDrawer.Content className="grid gap-5 p-4 sm:p-5">
              <div className="flex items-center justify-between gap-3">
                <BaseDrawer.Title className="text-title font-bold">
                  {title}
                </BaseDrawer.Title>
                <BaseDrawer.Close className="inline-flex min-h-10 items-center rounded-control border border-control bg-surface-raised px-3 text-label font-semibold hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
                  Close
                </BaseDrawer.Close>
              </div>
              {children}
            </BaseDrawer.Content>
          </BaseDrawer.Popup>
        </BaseDrawer.Viewport>
      </BaseDrawer.Portal>
    </BaseDrawer.Root>
  );
}
