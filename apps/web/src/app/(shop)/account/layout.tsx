import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { AccountMenu } from "@/features/account/account-menu";
import { SignOutButton } from "@/features/auth/sign-out-button";
import { authPath } from "@/lib/auth/return-to";
import { getAuthSession } from "@/lib/auth/server";

export default async function AccountLayout({
  children,
}: {
  children: ReactNode;
}) {
  if (!(await getAuthSession())) redirect(authPath("/sign-in", "/account"));

  return (
    <main className="mx-auto grid w-full max-w-6xl flex-1 content-start gap-6 px-gutter py-8 lg:grid-cols-[12rem_minmax(0,1fr)] lg:grid-rows-[auto_1fr] lg:gap-x-10 lg:gap-y-4 lg:py-12">
      <AccountMenu />
      <div className="grid min-w-0 content-start gap-5 lg:col-start-2 lg:row-span-2 lg:row-start-1">
        {children}
      </div>
      <div className="self-start border-t border-border pt-3 lg:col-start-1 lg:row-start-2">
        <SignOutButton />
      </div>
    </main>
  );
}
