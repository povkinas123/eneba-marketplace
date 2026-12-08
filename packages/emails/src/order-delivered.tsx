import { Text } from "react-email";

import { EmailButton, EmailLayout } from "./email-layout";

export function OrderDelivered({
  orderId,
  url,
}: {
  orderId: string;
  url: string;
}) {
  return (
    <EmailLayout
      preview="Your order is ready to view"
      title="Your order has been delivered"
    >
      <Text>
        Order {orderId} has been delivered. Sign in to view your account.
      </Text>
      <EmailButton href={url}>View your account</EmailButton>
    </EmailLayout>
  );
}
