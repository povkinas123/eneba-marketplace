import { redirect } from "next/navigation";
import { AuthCard } from "@/features/auth/auth-card";
import { AuthForm } from "@/features/auth/auth-form";
import { githubCredentials, minimumPasswordLength } from "@/lib/auth/config";
import { isDemoAuthWithoutEmail } from "@/lib/auth/demo";
import { safeReturnTo } from "@/lib/auth/return-to";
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

  return (
    <AuthCard title="Sign in">
      {!demoAuthWithoutEmail && (
        <>
          {verified === "1" && error === undefined && (
            <p role="status">Email verified. You can now sign in.</p>
          )}
          {verified === "1" && error !== undefined && (
            <p role="alert">
              This verification link is invalid or expired. Request a new link
              below.
            </p>
          )}
          {reset === "1" && (
            <p role="status">Password reset. Sign in with your new password.</p>
          )}
        </>
      )}
      {oauthError === "1" && (
        <p role="alert">GitHub sign-in couldn’t be completed.</p>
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
