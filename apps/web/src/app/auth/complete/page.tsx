import { redirect } from "next/navigation";
import { CartSignInCompletion } from "@/features/cart/cart-sign-in-completion";
import { authPath, safeReturnTo } from "@/lib/auth/return-to";
import { getAuthSession } from "@/lib/auth/server";

export default async function AuthCompletionPage({
  searchParams,
}: PageProps<"/auth/complete">) {
  const returnTo = safeReturnTo((await searchParams).returnTo);
  const session = await getAuthSession();
  if (!session) redirect(authPath("/sign-in", returnTo));

  return <CartSignInCompletion userId={session.user.id} returnTo={returnTo} />;
}
