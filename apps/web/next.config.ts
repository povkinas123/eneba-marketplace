import type { NextConfig } from "next";
import { resolve } from "node:path";

const config: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: resolve(import.meta.dirname, "../.."),
  transpilePackages: ["@eneba/api-client", "@eneba/emails", "@repo/components"],
  // Stripe can append a client secret to the return request.
  logging: {
    incomingRequests: { ignore: [/^\/checkout\/complete\/?(?:\?|$)/] },
  },
  headers() {
    return Promise.resolve([
      {
        source: "/reset-password",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
    ]);
  },
  // Keep local development from rewriting the repository's agent guide.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default config;
