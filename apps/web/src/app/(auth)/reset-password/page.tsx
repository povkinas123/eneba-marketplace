import { notFound } from "next/navigation";
import { AuthCard } from "@/features/auth/auth-card";
import { AuthForm } from "@/features/auth/auth-form";
import { minimumPasswordLength } from "@/lib/auth/config";
import { isDemoAuthWithoutEmail } from "@/lib/auth/demo";

export default async function ResetPasswordPage({
  searchParams,
}: PageProps<"/reset-password">) {
  const { token, error } = await searchParams;
  if (isDemoAuthWithoutEmail()) notFound();
  const resetToken =
    typeof token === "string" && error === undefined ? token : undefined;

  return (
    <AuthCard
      title={resetToken ? "Choose a new password" : "Reset your password"}
    >
      <AuthForm
        mode="reset-password"
        minimumPasswordLength={minimumPasswordLength}
        token={resetToken}
      />
    </AuthCard>
  );
}
