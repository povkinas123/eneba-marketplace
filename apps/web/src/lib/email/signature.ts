import { createHmac, timingSafeEqual } from "node:crypto";

export const internalEmailPath = "/api/internal/email";
const signatureVersion = "v1=";
const timestampSkewSeconds = 300;

export function isAuthenticEmailRequest(
  headers: Headers,
  body: Uint8Array,
  secret: string,
  now = Math.floor(Date.now() / 1000),
): boolean {
  const timestamp = headers.get("x-email-timestamp") ?? "";
  const signature = headers.get("x-email-signature") ?? "";
  if (
    !/^[1-9]\d{0,11}$/.test(timestamp) ||
    Math.abs(now - Number(timestamp)) > timestampSkewSeconds ||
    !/^v1=[0-9a-f]{64}$/.test(signature)
  ) {
    return false;
  }

  const expected = createHmac("sha256", secret)
    .update(`POST\n${internalEmailPath}\n${timestamp}\n`)
    .update(body)
    .digest();
  return timingSafeEqual(
    expected,
    Buffer.from(signature.slice(signatureVersion.length), "hex"),
  );
}
