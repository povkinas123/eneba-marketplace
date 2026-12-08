"use client";

import { formatDateTime, formatUtcDateTime } from "./format-date-time";
import { useHydrated } from "./use-hydrated";

export function LocalDateTime({
  dateTime,
  className,
}: {
  dateTime: string;
  className?: string;
}) {
  const hydrated = useHydrated();

  return (
    <time className={className} dateTime={dateTime}>
      {hydrated ? formatDateTime(dateTime) : formatUtcDateTime(dateTime)}
    </time>
  );
}
