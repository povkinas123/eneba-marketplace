import { Text } from "react-email";

import { EmailButton, EmailLayout } from "./email-layout";

export function ResetPassword({ name, url }: { name: string; url: string }) {
  return (
    <EmailLayout
      preview="Choose a new password for your account"
      title="Reset your password"
    >
      <Text>Hi {name},</Text>
      <Text>Use the link below to choose a new password for your account.</Text>
      <EmailButton href={url}>Reset password</EmailButton>
      <Text>
        If you did not request a password reset, you can ignore this email.
      </Text>
    </EmailLayout>
  );
}
