import { createElement, type ReactElement } from "react";
import { render, toPlainText } from "react-email";

import { OrderDelivered } from "./order-delivered";
import { ResetPassword } from "./reset-password";
import { VerifyEmail } from "./verify-email";

export type EmailTemplate =
  | { kind: "verify-email" | "reset-password"; name: string; url: string }
  | { kind: "order-delivered"; orderId: string; url: string };

export type RenderedEmail = {
  subject: string;
  html: string;
  text: string;
};

const subjects = {
  "verify-email": "Verify your email address",
  "reset-password": "Reset your password",
  "order-delivered": "Your order has been delivered",
};

export async function renderEmail(
  template: EmailTemplate,
): Promise<RenderedEmail> {
  let element: ReactElement;
  switch (template.kind) {
    case "verify-email":
      element = createElement(VerifyEmail, template);
      break;
    case "reset-password":
      element = createElement(ResetPassword, template);
      break;
    case "order-delivered":
      element = createElement(OrderDelivered, template);
      break;
  }

  const html = await render(element);
  return { subject: subjects[template.kind], html, text: toPlainText(html) };
}
