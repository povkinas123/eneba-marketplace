import { notFound } from "next/navigation";
import { AuthCard } from "@/features/auth/auth-card";
import { AuthForm } from "@/features/auth/auth-form";
import { minimumPasswordLength } from "@/lib/auth/config";
import { isDemoAuthWithoutEmail } from "@/lib/auth/demo";
import { safeReturnTo } from "@/lib/auth/return-to";

export default async function VerifyEmailPage({
  searchParams,
}: PageProps<"/verify-email">) {
  const { returnTo } = await searchParams;
  if (isDemoAuthWithoutEmail()) notFound();

  return (
    <AuthCard
      title="Resend verification email"
      description="Enter the email address you used to create your account."
    >
      <AuthForm
        mode="verify-email"
        minimumPasswordLength={minimumPasswordLength}
        returnTo={safeReturnTo(returnTo)}
      />
    </AuthCard>
  );
}
