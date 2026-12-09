import type { Metadata } from "next";
import { KeyList } from "@/features/orders/key-list";
import {
  getKeys,
  purchasePageHref,
  readPurchasePage,
} from "@/features/orders/purchases";
import { PurchaseState } from "@/features/orders/purchase-ui";

export const metadata: Metadata = { title: "My keys | Eneba Marketplace" };

export default async function AccountKeysPage({
  searchParams,
}: PageProps<"/account/keys">) {
  const page = readPurchasePage((await searchParams).page);
  const keys = await getKeys(page);
  return (
    <>
      <h1 className="text-display font-bold">My keys</h1>
      {keys ? (
        <KeyList result={keys} />
      ) : (
        <PurchaseState
          message="We couldn’t load your keys."
          href={purchasePageHref("/account/keys", page)}
          linkLabel="Try again"
        />
      )}
    </>
  );
}
