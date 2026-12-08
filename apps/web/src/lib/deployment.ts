export function isCatalogPreview() {
  return process.env.VERCEL_ENV === "preview";
}
