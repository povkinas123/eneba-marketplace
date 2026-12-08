import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { authPath } from "@/lib/auth/return-to";
import { getAuthSession } from "@/lib/auth/server";

export default async function AccountLayout({
  children,
}: {
  children: ReactNode;
}) {
  if (!(await getAuthSession())) redirect(authPath("/sign-in", "/account"));
  return children;
}
