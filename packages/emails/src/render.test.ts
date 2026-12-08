import { describe, expect, it } from "vitest";

import { renderEmail, type EmailTemplate } from "./render";

const link = "https://shop.example/continue?token=abcd";
const templates: Array<{ template: EmailTemplate; label: string }> = [
  {
    template: { kind: "verify-email", name: "<Customer>", url: link },
    label: "Verify email",
  },
  {
    template: { kind: "reset-password", name: "<Customer>", url: link },
    label: "Reset password",
  },
  {
    template: { kind: "order-delivered", orderId: "order-1", url: link },
    label: "View order and keys",
  },
];

describe("transactional email templates", () => {
  it.each(templates)(
    "renders HTML and plain text for $template.kind",
    async ({ template, label }) => {
      const rendered = await renderEmail(template);
      expect(rendered.subject).toBeTruthy();
      expect(rendered.html).toContain(label);
      expect(rendered.html).toContain(`href="${link}"`);
      expect(rendered.html).not.toContain("<Customer>");
      expect(rendered.text).toContain(label);
      expect(rendered.text).toContain(link);
    },
  );
});
