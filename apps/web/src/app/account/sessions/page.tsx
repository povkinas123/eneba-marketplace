import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SessionsPanel } from "@/features/account/sessions-panel";
import { authPath } from "@/lib/auth/return-to";
import { getAuthSession } from "@/lib/auth/server";

export const metadata: Metadata = { title: "Sessions | Eneba Marketplace" };

export default async function AccountSessionsPage() {
  if (!(await getAuthSession()))
    redirect(authPath("/sign-in", "/account/sessions"));

  return (
    <>
      <h1 className="text-display font-bold">Sessions</h1>
      <SessionsPanel />
    </>
  );
}
