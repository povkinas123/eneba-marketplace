import "server-only";

import { isCatalogPreview } from "../deployment";

export function isDemoAuthWithoutEmail() {
  return process.env.DEMO_AUTH_WITHOUT_EMAIL === "true" && !isCatalogPreview();
}
