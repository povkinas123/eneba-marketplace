import { themeTokens } from "@repo/components/theme-tokens";
import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Html,
  Preview,
  Text,
} from "react-email";
import type { ReactNode } from "react";

const colors = themeTokens.colors.light;
const fontFamily = themeTokens.typography.sans;
const linkStyle = {
  color: colors["primary-foreground"],
  backgroundColor: colors.primary,
  borderRadius: themeTokens.radii.control,
  fontWeight: 700,
  padding: "12px 20px",
};

export function EmailLayout({
  preview,
  title,
  children,
}: {
  preview: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <Html lang="en">
      <Head />
      <Preview>{preview}</Preview>
      <Body
        style={{
          backgroundColor: colors.background,
          color: colors.foreground,
          fontFamily,
        }}
      >
        <Container
          style={{
            backgroundColor: colors.surface,
            border: `1px solid ${colors.border}`,
            borderRadius: themeTokens.radii.card,
            margin: "32px auto",
            maxWidth: "540px",
            padding: "24px",
          }}
        >
          <Text style={{ color: colors["accent-foreground"], fontWeight: 700 }}>
            Eneba
          </Text>
          <Heading as="h1" style={{ fontSize: "24px", lineHeight: "1.25" }}>
            {title}
          </Heading>
          {children}
        </Container>
      </Body>
    </Html>
  );
}

export function EmailButton({
  href,
  children,
}: {
  href: string;
  children: string;
}) {
  return (
    <Button href={href} style={linkStyle}>
      {children}
    </Button>
  );
}
