import type { components } from "@eneba/api-client";
import { createServerApiClient } from "@/lib/api/server";

const headers = { "Cache-Control": "no-store" };

function problem(status: number, title: string) {
  const body = {
    type: "about:blank",
    status,
    title,
  } satisfies components["schemas"]["ErrorModel"];

  return Response.json(body, {
    status,
    headers: { ...headers, "Content-Type": "application/problem+json" },
  });
}

export async function GET(
  request: Request,
  context: RouteContext<"/api/v1/[...path]">,
) {
  const { path } = await context.params;

  if (path.length !== 1 || path[0] !== "healthz") {
    return problem(404, "Not Found");
  }

  try {
    const { data, response } = await createServerApiClient().GET(
      "/v1/healthz",
      {
        signal: request.signal,
      },
    );

    if (response.ok && data) {
      return Response.json(data, { headers });
    }

    return problem(502, "Bad Gateway");
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") {
      return problem(504, "Gateway Timeout");
    }

    return problem(502, "Bad Gateway");
  }
}
