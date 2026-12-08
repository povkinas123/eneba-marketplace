import "server-only";

import { APIError } from "better-auth/api";
import { headers as nextHeaders } from "next/headers";
import { after } from "next/server";
import { cache } from "react";
import { isCatalogPreview } from "../deployment";
import { sendAuthEmail } from "../email/sender";
import { createAuth } from "./config";
import { isDemoAuthWithoutEmail } from "./demo";

let auth: ReturnType<typeof createAuth> | undefined;
export type AuthSession = ReturnType<typeof createAuth>["$Infer"]["Session"];

export function getAuth() {
  if (isCatalogPreview())
    throw new Error("Auth is disabled in catalog previews");

  auth ??= createAuth({
    demoWithoutEmail: isDemoAuthWithoutEmail(),
    sendEmail(message) {
      after(async () => {
        try {
          await sendAuthEmail(message);
        } catch {
          console.error("Better Auth email delivery failed");
        }
      });
      return Promise.resolve();
    },
  });
  return auth;
}

async function readAuthSession(
  requestHeaders?: Headers,
): Promise<AuthSession | null> {
  if (isCatalogPreview()) return null;

  const headers = requestHeaders ?? (await nextHeaders());
  const session = await getAuth().api.getSession({ headers });

  return session?.user.emailVerified ? session : null;
}

export const getAuthSession = cache(readAuthSession);

export async function getApiToken(
  requestHeaders?: Headers,
): Promise<string | null> {
  if (isCatalogPreview()) return null;

  const headers = requestHeaders ?? (await nextHeaders());
  try {
    const { token } = await getAuth().api.getToken({ headers });
    return token;
  } catch (error) {
    if (error instanceof APIError && error.statusCode === 401) return null;
    throw error;
  }
}
