import { Text } from "react-email";

import { EmailButton, EmailLayout } from "./email-layout";

export function VerifyEmail({ name, url }: { name: string; url: string }) {
  return (
    <EmailLayout
      preview="Confirm the email address for your account"
      title="Verify your email address"
    >
      <Text>Hi {name},</Text>
      <Text>Confirm your email address to finish setting up your account.</Text>
      <EmailButton href={url}>Verify email</EmailButton>
      <Text>If you did not sign up, you can ignore this email.</Text>
    </EmailLayout>
  );
}
