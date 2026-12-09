import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthCard } from "@/features/auth/auth-card";
import { AuthForm } from "@/features/auth/auth-form";
import { githubCredentials, minimumPasswordLength } from "@/lib/auth/config";
import { isDemoAuthWithoutEmail } from "@/lib/auth/demo";
import { authPath, safeReturnTo } from "@/lib/auth/return-to";
import { getAuthSession } from "@/lib/auth/server";

export default async function SignInPage({
  searchParams,
}: PageProps<"/sign-in">) {
  const {
    returnTo: requestedPath,
    verified,
    error,
    reset,
    oauthError,
  } = await searchParams;
  const returnTo = safeReturnTo(requestedPath);
  if (await getAuthSession()) redirect(returnTo);
  const demoAuthWithoutEmail = isDemoAuthWithoutEmail();
  const verificationLinkExpired = verified === "1" && error !== undefined;

  return (
    <AuthCard title="Sign in">
      {!demoAuthWithoutEmail && (
        <>
          {verified === "1" && error === undefined && (
            <p
              className="rounded-control bg-success px-3 py-2 text-label text-success-foreground"
              role="status"
            >
              Email verified. You can now sign in.
            </p>
          )}
          {verificationLinkExpired && (
            <div className="text-label">
              <p className="text-danger" role="alert">
                This verification link is invalid or expired.
              </p>
              <Link
                href={authPath("/verify-email", returnTo)}
                className="inline-flex min-h-11 items-center rounded-control font-semibold underline underline-offset-4 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                Resend verification email
              </Link>
            </div>
          )}
          {reset === "1" && (
            <p
              className="rounded-control bg-success px-3 py-2 text-label text-success-foreground"
              role="status"
            >
              Password reset. Sign in with your new password.
            </p>
          )}
        </>
      )}
      {oauthError === "1" && (
        <p className="text-label text-danger" role="alert">
          GitHub sign-in couldn’t be completed.
        </p>
      )}
      <AuthForm
        mode="sign-in"
        githubEnabled={githubCredentials() !== null}
        demoAuthWithoutEmail={demoAuthWithoutEmail}
        minimumPasswordLength={minimumPasswordLength}
        returnTo={returnTo}
      />
    </AuthCard>
  );
}
