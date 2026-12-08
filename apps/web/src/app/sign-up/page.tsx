import { redirect } from "next/navigation";
import { AuthCard } from "@/features/auth/auth-card";
import { AuthForm } from "@/features/auth/auth-form";
import { githubCredentials, minimumPasswordLength } from "@/lib/auth/config";
import { isDemoAuthWithoutEmail } from "@/lib/auth/demo";
import { safeReturnTo } from "@/lib/auth/return-to";
import { getAuthSession } from "@/lib/auth/server";

export default async function SignUpPage({
  searchParams,
}: PageProps<"/sign-up">) {
  const { returnTo: requestedPath } = await searchParams;
  const returnTo = safeReturnTo(requestedPath);
  if (await getAuthSession()) redirect(returnTo);

  return (
    <AuthCard title="Create account">
      <AuthForm
        mode="sign-up"
        githubEnabled={githubCredentials() !== null}
        demoAuthWithoutEmail={isDemoAuthWithoutEmail()}
        minimumPasswordLength={minimumPasswordLength}
        returnTo={returnTo}
      />
    </AuthCard>
  );
}
