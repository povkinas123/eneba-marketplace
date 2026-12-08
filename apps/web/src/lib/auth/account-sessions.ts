import "server-only";

import { APIError } from "better-auth/api";
import { getAuth, getAuthSession } from "./server";

export type AccountSession = {
  id: string;
  deviceLabel: string;
  createdAt: string;
  expiresAt: string;
  current: boolean;
};

const browsers = [
  [/Edg(?:A|iOS)?\//, "Edge"],
  [/(?:OPR|Opera)\//, "Opera"],
  [/(?:Chrome|CriOS)\//, "Chrome"],
  [/(?:Firefox|FxiOS)\//, "Firefox"],
  [/Safari\//, "Safari"],
] as const;
const systems = [
  [/iPhone/, "iPhone"],
  [/iPad/, "iPad"],
  [/Android/, "Android"],
  [/Windows/, "Windows"],
  [/Macintosh/, "macOS"],
  [/Linux/, "Linux"],
] as const;

function deviceLabel(userAgent: string | null | undefined) {
  if (!userAgent) return "Unknown browser";

  const browser =
    browsers.find(([pattern]) => pattern.test(userAgent))?.[1] ?? "Browser";
  const device = systems.find(([pattern]) => pattern.test(userAgent))?.[1];
  return device ? `${browser} on ${device}` : browser;
}

async function activeAccountSessions(headers: Headers) {
  const identity = await getAuthSession(headers);
  if (!identity) return null;

  const { internalAdapter } = await getAuth().$context;
  const sessions = await internalAdapter.listSessions(identity.user.id, {
    onlyActiveSessions: true,
  });
  return { currentId: identity.session.id, sessions };
}

export async function listAccountSessions(
  headers: Headers,
): Promise<AccountSession[] | null> {
  const result = await activeAccountSessions(headers);
  if (!result) return null;

  return result.sessions
    .map((session) => ({
      id: session.id,
      current: session.id === result.currentId,
      deviceLabel: deviceLabel(session.userAgent),
      createdAt: session.createdAt.toISOString(),
      expiresAt: session.expiresAt.toISOString(),
    }))
    .sort((a, b) =>
      a.current === b.current
        ? b.createdAt.localeCompare(a.createdAt)
        : a.current
          ? -1
          : 1,
    );
}

export async function revokeAccountSession(headers: Headers, targetId: string) {
  try {
    const result = await activeAccountSessions(headers);
    if (!result) return "unauthorized";
    const target = result.sessions.find((session) => session.id === targetId);
    if (!target) return "not-found";
    if (target.id === result.currentId) return "current";

    const { status } = await getAuth().api.revokeSession({
      headers,
      body: { token: target.token },
    });
    return status ? "revoked" : "failed";
  } catch (error) {
    if (error instanceof APIError && error.statusCode === 401)
      return "unauthorized";
    throw error;
  }
}
