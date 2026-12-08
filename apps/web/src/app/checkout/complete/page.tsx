import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { readCheckoutAttempt } from "@/features/checkout/read-checkout";
import { parseUuid } from "@/lib/uuid";
import { CompleteClient } from "./complete-client";

export const metadata: Metadata = { title: "Payment status" };

export default async function CheckoutCompletePage({
  searchParams,
}: PageProps<"/checkout/complete">) {
  const attemptId = parseUuid((await searchParams).attempt);
  if (!attemptId) notFound();

  const initial = await readCheckoutAttempt(attemptId);
  return (
    <main className="mx-auto grid w-full max-w-3xl flex-1 content-start gap-6 px-gutter py-8 lg:py-12">
      {initial ? (
        <CompleteClient key={attemptId} initial={initial} />
      ) : (
        <section className="grid gap-4 rounded-card border border-border bg-surface p-5">
          <h1 className="text-display font-bold">Payment status unavailable</h1>
          <p>
            Reload the page to check again or look for the order in your
            account.
          </p>
          <Link
            href="/account/orders"
            className="w-fit font-semibold underline underline-offset-4"
          >
            View orders
          </Link>
        </section>
      )}
    </main>
  );
}
