import {
  listAccountSessions,
  revokeAccountSession,
} from "@/lib/auth/account-sessions";
import { authOrigin, githubCredentials } from "@/lib/auth/config";
import { isDemoAuthWithoutEmail } from "@/lib/auth/demo";
import { parseDisplayName } from "@/lib/auth/profile-name";
import { getAuth, getAuthSession } from "@/lib/auth/server";
import { isCatalogPreview } from "@/lib/deployment";
import { parseUuid } from "@/lib/uuid";

const authPath = "/api/auth";
const readRoutes = new Set([
  "/account-sessions",
  "/get-session",
  "/jwks",
  "/verify-email",
]);
const writeRoutes = new Set([
  "/request-password-reset",
  "/reset-password",
  "/revoke-account-session",
  "/send-verification-email",
  "/sign-in/email",
  "/sign-out",
  "/sign-up/email",
  "/update-user",
]);
const emailRoutes = new Set([
  "/verify-email",
  "/request-password-reset",
  "/reset-password",
  "/send-verification-email",
]);

function headersWithoutSecrets(response?: Response) {
  const headers = new Headers(response?.headers);
  headers.set("Cache-Control", "no-store");
  headers.set("Referrer-Policy", "no-referrer");
  headers.delete("Set-Auth-JWT");
  return headers;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function bodyWithOnly(request: Request, key: string): Promise<unknown> {
  const body: unknown = await request.json().catch(() => null);
  return isRecord(body) && Object.keys(body).length === 1 ? body[key] : null;
}

function accountProblem(status: number, message: string) {
  return Response.json(
    { message },
    { status, headers: headersWithoutSecrets() },
  );
}

async function accountSessions(request: Request, path: string) {
  try {
    if (path === "/account-sessions") {
      const sessions = await listAccountSessions(request.headers);
      return sessions
        ? Response.json({ sessions }, { headers: headersWithoutSecrets() })
        : accountProblem(401, "Sign in to manage your sessions.");
    }

    const id = parseUuid(await bodyWithOnly(request, "sessionId"));
    if (!id) return accountProblem(400, "Invalid session ID.");
    switch (await revokeAccountSession(request.headers, id)) {
      case "revoked":
        return genericSuccess(headersWithoutSecrets());
      case "unauthorized":
        return accountProblem(401, "Sign in to manage your sessions.");
      case "not-found":
        return accountProblem(404, "Session not found.");
      case "current":
        return accountProblem(409, "Use sign out to end the current session.");
      case "failed":
        return accountProblem(503, "Sessions are unavailable.");
    }
  } catch {
    return accountProblem(503, "Sessions are unavailable.");
  }
}

async function validatedProfileRequest(request: Request) {
  const name = parseDisplayName(await bodyWithOnly(request, "name"));
  if (!name)
    return accountProblem(400, "Enter a display name of 1 to 100 characters.");
  if (!(await getAuthSession(request.headers))) {
    return accountProblem(401, "Sign in to update your profile.");
  }

  const headers = new Headers(request.headers);
  headers.delete("Content-Length");
  headers.set("Content-Type", "application/json");
  return new Request(request.url, {
    method: "POST",
    headers,
    body: JSON.stringify({ name }),
  });
}

function isSameOriginWrite(request: Request) {
  const origin = request.headers.get("origin");
  return (
    origin === authOrigin() ||
    // Referrer-Policy no-referrer can cause a browser to send an opaque Origin.
    (origin === "null" &&
      request.headers.get("sec-fetch-site") === "same-origin")
  );
}

function genericSuccess(headers: Headers) {
  headers.delete("Content-Length");
  return Response.json({ status: true }, { headers });
}

async function handle(request: Request) {
  if (isCatalogPreview())
    return new Response(null, {
      status: 404,
      headers: headersWithoutSecrets(),
    });

  const path = new URL(request.url).pathname.slice(authPath.length);
  const isResetLink = /^\/reset-password\/[^/]+$/u.test(path);
  const demoWithoutEmail = isDemoAuthWithoutEmail();
  const githubEnabled = githubCredentials() !== null;
  const allowed =
    request.method === "GET"
      ? readRoutes.has(path) ||
        isResetLink ||
        (githubEnabled && path === "/callback/github")
      : writeRoutes.has(path) || (githubEnabled && path === "/sign-in/social");

  if (
    !allowed ||
    (demoWithoutEmail && (emailRoutes.has(path) || isResetLink))
  ) {
    return new Response(null, {
      status: 404,
      headers: headersWithoutSecrets(),
    });
  }

  if (request.method === "POST" && !isSameOriginWrite(request)) {
    return Response.json(
      { code: "INVALID_ORIGIN", message: "Invalid origin" },
      { status: 403, headers: headersWithoutSecrets() },
    );
  }

  if (path === "/account-sessions" || path === "/revoke-account-session") {
    return await accountSessions(request, path);
  }

  const authRequest =
    path === "/update-user" ? await validatedProfileRequest(request) : request;
  if (authRequest instanceof Response) return authRequest;

  const response = await getAuth().handler(authRequest);
  const headers = headersWithoutSecrets(response);
  const isJson = headers.get("content-type")?.includes("application/json");
  if (
    isJson &&
    path === "/send-verification-email" &&
    response.status === 400
  ) {
    const data: unknown = await response.clone().json();
    if (
      isRecord(data) &&
      (data.code === "EMAIL_MISMATCH" || data.code === "EMAIL_ALREADY_VERIFIED")
    ) {
      return genericSuccess(headers);
    }
  }

  if (!response.ok || !isJson) {
    return new Response(response.body, { status: response.status, headers });
  }

  switch (path) {
    case "/sign-up/email":
    case "/request-password-reset":
    case "/send-verification-email":
      return genericSuccess(headers);
    case "/get-session":
    case "/sign-in/email":
    case "/sign-in/social": {
      const data: unknown = await response.json();
      if (isRecord(data)) {
        delete data.token;
        if (isRecord(data.session)) delete data.session.token;
        if (
          demoWithoutEmail &&
          path === "/sign-in/email" &&
          isRecord(data.user)
        ) {
          // Better Auth serializes the user loaded before the session hook.
          data.user.emailVerified = true;
        }
      }

      headers.delete("Content-Length");
      return Response.json(data, { status: response.status, headers });
    }
    default:
      return new Response(response.body, { status: response.status, headers });
  }
}

export const GET = handle;
export const POST = handle;
