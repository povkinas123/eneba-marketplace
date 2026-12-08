import type { NextConfig } from "next";
import { resolve } from "node:path";

const config: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: resolve(import.meta.dirname, "../.."),
  transpilePackages: ["@eneba/api-client", "@repo/components"],
  // Keep local development from rewriting the repository's agent guide.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default config;
