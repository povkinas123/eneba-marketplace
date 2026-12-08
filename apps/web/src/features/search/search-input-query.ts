export const maxSearchQueryLength = 100;

export function normalizeSearchInput(value: string) {
  return value
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
