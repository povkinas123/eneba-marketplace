import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ProfileForm } from "@/features/account/profile-form";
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
      <ProfileForm
        name={session.user.name}
        email={session.user.email}
        demoAuthWithoutEmail={isDemoAuthWithoutEmail()}
      />
    </>
  );
}
