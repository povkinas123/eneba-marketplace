import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { AccountMenu } from "@/features/account/account-menu";
import { authPath } from "@/lib/auth/return-to";
import { getAuthSession } from "@/lib/auth/server";

export default async function AccountLayout({
  children,
}: {
  children: ReactNode;
}) {
  if (!(await getAuthSession())) redirect(authPath("/sign-in", "/account"));

  return (
    <main className="mx-auto grid w-full max-w-6xl flex-1 content-start gap-6 px-gutter py-8 lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-10 lg:py-12">
      <AccountMenu />
      <div className="grid min-w-0 content-start gap-5">{children}</div>
    </main>
  );
}
