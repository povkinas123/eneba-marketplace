import { redirect } from "next/navigation";
import { AuthCard } from "@/features/auth/auth-card";
import { SignOutButton } from "@/features/auth/sign-out-button";

import { authPath } from "@/lib/auth/return-to";
import { getAuthSession } from "@/lib/auth/server";

export default async function AccountPage() {
  if (!(await getAuthSession())) redirect(authPath("/sign-in", "/account"));
  return (
    <AuthCard title="Your account">
      <SignOutButton />
    </AuthCard>
  );
}
