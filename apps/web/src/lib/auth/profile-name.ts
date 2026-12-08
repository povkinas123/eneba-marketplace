export const maxDisplayNameLength = 100;

export function parseDisplayName(value: unknown) {
  if (typeof value !== "string") return null;
  const name = value.trim();
  return name.length >= 1 && name.length <= maxDisplayNameLength ? name : null;
}
