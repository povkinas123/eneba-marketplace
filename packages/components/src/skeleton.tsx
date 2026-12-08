import { cn } from "./cn";

export type SkeletonProps = {
  className?: string;
};

export function Skeleton({ className }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "rounded-control bg-surface-raised motion-safe:animate-pulse",
        className,
      )}
    />
  );
}
