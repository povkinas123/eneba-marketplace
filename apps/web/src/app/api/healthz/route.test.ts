// @vitest-environment node

import { afterEach, expect, it, vi } from "vitest";
import { GET } from "./route";

afterEach(() => vi.unstubAllEnvs());

it("reports the Vercel release identity without caching", async () => {
  const sha = "0123456789abcdef0123456789abcdef01234567";
  vi.stubEnv("VERCEL_GIT_COMMIT_SHA", sha);
  vi.stubEnv("VERCEL_DEPLOYMENT_ID", "dpl_test");

  const response = GET();
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual({
    status: "ok",
    sha,
    deploymentId: "dpl_test",
  });
});

it("reports healthy locally without Vercel metadata", async () => {
  vi.stubEnv("VERCEL_GIT_COMMIT_SHA", undefined);
  vi.stubEnv("VERCEL_DEPLOYMENT_ID", undefined);

  expect(await GET().json()).toEqual({
    status: "ok",
    sha: null,
    deploymentId: null,
  });
});
