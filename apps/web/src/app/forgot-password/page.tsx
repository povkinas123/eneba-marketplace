import { AuthCard } from "@/features/auth/auth-card";
import { AuthForm } from "@/features/auth/auth-form";
import { minimumPasswordLength } from "@/lib/auth/config";

export default function ForgotPasswordPage() {
  return (
    <AuthCard title="Forgot password">
      <AuthForm
        mode="forgot-password"
        minimumPasswordLength={minimumPasswordLength}
      />
    </AuthCard>
  );
}
