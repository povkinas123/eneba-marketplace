import { expect, type Page } from "@playwright/test";

const mailpit = process.env.MAILPIT_BASE_URL ?? "http://127.0.0.1:8025";

type MailSearch = { messages: { ID: string; Subject: string }[] };
type Mail = { Text: string };

export async function mailText(to: string, subject: string) {
  const search = new URL("/api/v1/search", mailpit);
  search.searchParams.set("query", `to:${to}`);
  let messageId: string | undefined;
  await expect
    .poll(
      async () => {
        const response = await fetch(search);
        if (!response.ok) return false;
        const { messages } = (await response.json()) as MailSearch;
        messageId = messages.find((message) => message.Subject === subject)?.ID;
        return Boolean(messageId);
      },
      { message: "Expected matching message in Mailpit", timeout: 15_000 },
    )
    .toBe(true);
  if (!messageId) throw new Error("Missing Mailpit message");
  const response = await fetch(
    new URL(`/api/v1/message/${encodeURIComponent(messageId)}`, mailpit),
  );
  if (!response.ok) throw new Error("Could not retrieve Mailpit message");
  return ((await response.json()) as Mail).Text;
}

export async function followAuthLink(
  page: Page,
  message: string,
  path: RegExp,
) {
  const origin = new URL(page.url()).origin;
  for (const match of message.matchAll(/https?:\/\/[^\s<>\[\]()]+/g)) {
    const url = new URL(match[0]);
    if (url.origin === origin && path.test(url.pathname)) {
      try {
        await page.goto(url.href);
      } catch {
        throw new Error("Could not open the email link");
      }
      return;
    }
  }
  throw new Error("Missing same-origin authentication link");
}

export async function submitSignIn(
  page: Page,
  email: string,
  password: string,
) {
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

export async function signUpVerifiedShopper(
  page: Page,
  email: string,
  password: string,
  displayName: string,
) {
  await page.goto("/sign-up");
  await page.getByLabel("Name", { exact: true }).fill(displayName);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel(/^Password/).fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(
    page.getByText(/you’ll receive a verification link/),
  ).toBeVisible();
  await followAuthLink(
    page,
    await mailText(email, "Verify your email address"),
    /^\/api\/auth\/verify-email$/,
  );
  await expect(
    page.getByText("Email verified. You can now sign in."),
  ).toBeVisible();
}
