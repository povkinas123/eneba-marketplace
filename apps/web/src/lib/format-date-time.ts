const dateTimeOptions = {
  dateStyle: "medium",
  timeStyle: "short",
} as const;
const localDateTime = new Intl.DateTimeFormat("en", dateTimeOptions);
const utcDateTime = new Intl.DateTimeFormat("en", {
  ...dateTimeOptions,
  timeZone: "UTC",
});

export function formatDateTime(value: string) {
  return localDateTime.format(new Date(value));
}

export function formatUtcDateTime(value: string) {
  return utcDateTime.format(new Date(value)) + " UTC";
}
