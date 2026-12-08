import { notFound } from "next/navigation";
import { connection } from "next/server";
import { AuthCard } from "@/features/auth/auth-card";
import { AuthForm } from "@/features/auth/auth-form";
import { minimumPasswordLength } from "@/lib/auth/config";
import { isDemoAuthWithoutEmail } from "@/lib/auth/demo";

export default async function ForgotPasswordPage() {
  await connection();
  if (isDemoAuthWithoutEmail()) notFound();

  return (
    <AuthCard title="Forgot password">
      <AuthForm
        mode="forgot-password"
        minimumPasswordLength={minimumPasswordLength}
      />
    </AuthCard>
  );
}
