import { betterAuth } from "better-auth";
import { jwt } from "better-auth/plugins";
import { PostgresDialect } from "kysely";
import { Pool } from "pg";

const minute = 60;
const day = 24 * 60 * minute;
export const minimumPasswordLength = 12;

type AuthEmail = {
  kind: "verify-email" | "reset-password";
  to: string;
  name: string;
  url: string;
};

type AuthServices = {
  sendEmail?: (message: AuthEmail) => Promise<void>;
  demoWithoutEmail?: boolean;
};

export function authOrigin() {
  const configuredOrigin =
    process.env.SITE_ORIGIN ??
    process.env.BETTER_AUTH_URL ??
    "http://127.0.0.1:3000";
  const url = new URL(configuredOrigin);
  const localHttp =
    url.protocol === "http:" &&
    ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);

  if (
    (url.protocol !== "https:" && !localHttp) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  ) {
    throw new Error("SITE_ORIGIN must be an HTTPS or loopback HTTP origin");
  }

  return url.origin;
}

export function githubCredentials() {
  const clientId = process.env.GITHUB_CLIENT_ID;
  const clientSecret = process.env.GITHUB_CLIENT_SECRET;
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

export function createAuth({
  sendEmail,
  demoWithoutEmail = false,
}: AuthServices = {}) {
  const baseURL = authOrigin();
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("BETTER_AUTH_SECRET must be at least 32 characters");
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is required for Better Auth");
  }

  const pool = new Pool({ connectionString, connectionTimeoutMillis: 2_500 });
  pool.on("error", () => {
    console.error("Better Auth database connection lost");
  });

  const github = githubCredentials();
  const clientIpHeader = process.env.AUTH_CLIENT_IP_HEADER;
  const deliverEmail = demoWithoutEmail ? undefined : sendEmail;

  return betterAuth({
    baseURL,
    secret,
    database: {
      dialect: new PostgresDialect({ pool }),
      type: "postgres",
      schemaName: "auth",
      transaction: true,
    },
    emailAndPassword: {
      enabled: true,
      autoSignIn: false,
      requireEmailVerification: !demoWithoutEmail,
      minPasswordLength: minimumPasswordLength,
      maxPasswordLength: 128,
      resetPasswordTokenExpiresIn: 30 * minute,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: deliverEmail
        ? ({ user, url }) =>
            deliverEmail({
              kind: "reset-password",
              to: user.email,
              name: user.name,
              url,
            })
        : undefined,
    },
    emailVerification: {
      sendOnSignUp: !demoWithoutEmail,
      sendOnSignIn: !demoWithoutEmail,
      autoSignInAfterVerification: false,
      expiresIn: day,
      sendVerificationEmail: deliverEmail
        ? ({ user, url }) =>
            deliverEmail({
              kind: "verify-email",
              to: user.email,
              name: user.name,
              url,
            })
        : undefined,
    },
    socialProviders: github
      ? { github: { ...github, requireEmailVerification: true } }
      : undefined,
    account: {
      accountLinking: { enabled: false },
      encryptOAuthTokens: true,
    },
    session: {
      expiresIn: 7 * day,
      disableSessionRefresh: true,
      cookieCache: { enabled: false },
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      window: minute,
      max: 100,
      customRules: {
        "/sign-in/email": { window: minute, max: 10 },
        "/sign-up/email": { window: minute, max: 5 },
        "/request-password-reset": { window: minute, max: 5 },
        "/send-verification-email": { window: minute, max: 5 },
        "/get-session": false,
        "/jwks": false,
      },
    },
    databaseHooks: demoWithoutEmail
      ? {
          user: {
            create: {
              before: (user, ctx) =>
                Promise.resolve(
                  ctx?.path === "/sign-up/email"
                    ? { data: { ...user, emailVerified: true } }
                    : undefined,
                ),
            },
          },
          session: {
            create: {
              async before(session, ctx) {
                if (ctx?.path !== "/sign-in/email") return;

                // Better Auth calls this after accepting the credential and
                // before creating the session for that user.
                const adapter = ctx.context.internalAdapter;
                const user = await adapter.findUserById(session.userId);
                if (!user) return false;
                if (user.emailVerified) return;

                const verified = await adapter.updateUser(user.id, {
                  emailVerified: true,
                });
                if (!verified.emailVerified) return false;
              },
            },
          },
        }
      : undefined,
    advanced: {
      database: { generateId: "uuid" },
      // Trust an IP header only when the ingress overwrites it.
      ipAddress: { ipAddressHeaders: clientIpHeader ? [clientIpHeader] : [] },
    },
    logger: { disabled: true },
    telemetry: { enabled: false },
    disabledPaths: ["/token"],
    plugins: [
      jwt({
        disableSettingJwtHeader: true,
        jwks: {
          keyPairConfig: { alg: "EdDSA", crv: "Ed25519" },
          rotationInterval: 30 * day,
          gracePeriod: day,
        },
        jwt: {
          issuer: baseURL,
          audience: process.env.AUTH_JWT_AUDIENCE ?? "eneba-api",
          expirationTime: "5m",
          definePayload: () => ({}),
        },
      }),
    ],
  });
}
