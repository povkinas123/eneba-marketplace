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

  return (
    <AuthCard title="Reset password">
      <AuthForm
        mode="reset-password"
        minimumPasswordLength={minimumPasswordLength}
        token={
          typeof token === "string" && error === undefined ? token : undefined
        }
      />
    </AuthCard>
  );
}
