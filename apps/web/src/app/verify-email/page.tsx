import { AuthCard } from "@/features/auth/auth-card";
import { AuthForm } from "@/features/auth/auth-form";
import { minimumPasswordLength } from "@/lib/auth/config";
import { safeReturnTo } from "@/lib/auth/return-to";

export default async function VerifyEmailPage({
  searchParams,
}: PageProps<"/verify-email">) {
  return (
    <AuthCard title="Verify your email">
      <AuthForm
        mode="verify-email"
        minimumPasswordLength={minimumPasswordLength}
        returnTo={safeReturnTo((await searchParams).returnTo)}
      />
    </AuthCard>
  );
}
