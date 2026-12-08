import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ProfileForm } from "@/features/account/profile-form";
import { SignOutButton } from "@/features/auth/sign-out-button";
import { isDemoAuthWithoutEmail } from "@/lib/auth/demo";
import { authPath } from "@/lib/auth/return-to";
import { getAuthSession } from "@/lib/auth/server";

export const metadata: Metadata = { title: "Profile | Eneba Marketplace" };

export default async function AccountPage() {
  const session = await getAuthSession();
  if (!session) redirect(authPath("/sign-in", "/account"));

  return (
    <>
      <h1 className="text-display font-bold">Profile</h1>
      <div className="grid max-w-lg gap-6 rounded-card border border-border bg-surface p-5 sm:p-6">
        <ProfileForm
          name={session.user.name}
          email={session.user.email}
          demoAuthWithoutEmail={isDemoAuthWithoutEmail()}
        />
        <SignOutButton />
      </div>
    </>
  );
}
