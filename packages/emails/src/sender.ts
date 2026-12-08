import nodemailer from "nodemailer";
import { Resend } from "resend";

import type { RenderedEmail } from "./render";

type OutboundEmail = RenderedEmail & { to: string; idempotencyKey?: string };

export interface EmailSender {
  send(email: OutboundEmail): Promise<void>;
}

type Configuration =
  | { provider: "resend"; from: string; apiKey: string }
  | { provider: "smtp"; from: string; host: string; port: number };

export function createEmailSender(config: Configuration): EmailSender {
  if (config.provider === "resend") {
    const resend = new Resend(config.apiKey);
    return {
      async send({ idempotencyKey, ...email }) {
        const { error } = await resend.emails.send(
          { from: config.from, ...email },
          { idempotencyKey },
        );
        if (error) throw new Error("Resend rejected transactional email");
      },
    };
  }

  const smtp = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    connectionTimeout: 5_000,
    greetingTimeout: 5_000,
    socketTimeout: 5_000,
  });
  return {
    async send({ to, subject, html, text }) {
      const result = await smtp.sendMail({
        from: config.from,
        to,
        subject,
        html,
        text,
      });
      if (result.accepted.length === 0)
        throw new Error("SMTP rejected transactional email");
    },
  };
}
