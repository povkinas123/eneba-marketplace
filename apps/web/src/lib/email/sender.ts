import "server-only";

import { renderEmail, type EmailTemplate } from "@eneba/emails/render";
import { createEmailSender, type EmailSender } from "@eneba/emails/sender";

let sender: EmailSender | undefined;

function getSender() {
  if (sender) return sender;

  const from = process.env.EMAIL_FROM;
  const provider = process.env.EMAIL_PROVIDER;
  if (!from) throw new Error("EMAIL_FROM is required");

  if (provider === "resend" && process.env.RESEND_API_KEY) {
    sender = createEmailSender({
      provider,
      from,
      apiKey: process.env.RESEND_API_KEY,
    });
    return sender;
  }
  if (provider === "smtp" && process.env.SMTP_HOST) {
    const portValue = process.env.SMTP_PORT ?? "1025";
    const port = Number(portValue);
    if (!/^\d+$/.test(portValue) || port < 1 || port > 65_535) {
      throw new Error("SMTP_PORT must be a valid port");
    }
    sender = createEmailSender({
      provider,
      from,
      host: process.env.SMTP_HOST,
      port,
    });
    return sender;
  }

  throw new Error("Transactional email provider is not configured");
}

type AuthEmail = Extract<
  EmailTemplate,
  { kind: "verify-email" | "reset-password" }
> & {
  to: string;
};

export async function sendAuthEmail({
  to,
  ...template
}: AuthEmail): Promise<void> {
  const email = await renderEmail(template);
  await getSender().send({ to, ...email });
}

export async function sendOrderDelivered(
  to: string,
  orderId: string,
): Promise<void> {
  const origin = process.env.SITE_ORIGIN ?? "http://127.0.0.1:3000";
  const url = new URL(`/account/orders/${encodeURIComponent(orderId)}`, origin)
    .href;
  const email = await renderEmail({ kind: "order-delivered", orderId, url });
  await getSender().send({
    to,
    idempotencyKey: `order-delivered/${orderId}`,
    ...email,
  });
}
