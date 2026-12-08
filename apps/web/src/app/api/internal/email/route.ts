import { isDemoAuthWithoutEmail } from "@/lib/auth/demo";
import { isCatalogPreview } from "@/lib/deployment";
import { sendOrderDelivered } from "@/lib/email/sender";
import { isAuthenticEmailRequest } from "@/lib/email/signature";

export const runtime = "nodejs";

const maxBodyBytes = 8 * 1024;
const emailAddress = /^[^@\s,<>;:"]+@[^@\s,<>;:"]+\.[^@\s,<>;:"]+$/;
const orderIdPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function emptyResponse(status: number) {
  return new Response(null, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

async function readBody(request: Request) {
  if (!request.body) return Buffer.alloc(0);

  const buffer = Buffer.alloc(maxBodyBytes);
  const reader = request.body.getReader();
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return buffer.subarray(0, length);
      if (length + value.byteLength > maxBodyBytes) {
        await reader.cancel();
        return null;
      }
      buffer.set(value, length);
      length += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
}

function parseDelivery(body: Uint8Array) {
  const value: unknown = JSON.parse(
    new TextDecoder("utf-8", { fatal: true }).decode(body),
  );
  if (
    typeof value !== "object" ||
    value === null ||
    !("template" in value) ||
    value.template !== "order-delivered" ||
    !("to" in value) ||
    typeof value.to !== "string" ||
    value.to.length > 254 ||
    !emailAddress.test(value.to) ||
    !("orderId" in value) ||
    typeof value.orderId !== "string" ||
    !orderIdPattern.test(value.orderId)
  ) {
    return null;
  }

  return { to: value.to, orderId: value.orderId.toLowerCase() };
}

export async function POST(request: Request): Promise<Response> {
  if (isCatalogPreview() || isDemoAuthWithoutEmail()) return emptyResponse(404);

  const secret = process.env.EMAIL_HMAC_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) return emptyResponse(503);

  let body: Buffer | null;
  try {
    body = await readBody(request);
  } catch {
    return emptyResponse(400);
  }
  if (!body) return emptyResponse(413);
  if (!isAuthenticEmailRequest(request.headers, body, secret))
    return emptyResponse(401);

  const contentType = request.headers
    .get("content-type")
    ?.split(";", 1)[0]
    ?.trim()
    .toLowerCase();
  if (contentType !== "application/json") return emptyResponse(415);

  let delivery: ReturnType<typeof parseDelivery>;
  try {
    delivery = parseDelivery(body);
  } catch {
    return emptyResponse(400);
  }
  if (!delivery) return emptyResponse(400);

  try {
    await sendOrderDelivered(delivery.to, delivery.orderId);
  } catch {
    console.error("Internal order email delivery failed");
    return emptyResponse(502);
  }
  return emptyResponse(204);
}
