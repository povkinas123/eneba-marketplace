// @vitest-environment node

import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const script = fileURLToPath(new URL("./ignore-build.sh", import.meta.url));

it("skips only docs changes on a subsequent Vercel preview", ({
  onTestFinished,
}) => {
  const repo = mkdtempSync(join(tmpdir(), "eneba-ignore-build-"));
  onTestFinished(() => {
    rmSync(repo, { recursive: true, force: true });
  });

  const web = join(repo, "apps/web");
  function git(...args: string[]) {
    return execFileSync(
      "git",
      [
        "-C",
        repo,
        "-c",
        "user.name=Test",
        "-c",
        "user.email=test@example.test",
        "-c",
        "commit.gpgsign=false",
        "-c",
        "core.hooksPath=/dev/null",
        ...args,
      ],
      { encoding: "utf8" },
    ).trim();
  }
  function commitFile(path: string) {
    const file = join(repo, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, path);
    git("add", path);
    git("commit", "-qm", path);
    return git("rev-parse", "HEAD");
  }
  function ignoreBuild(mode: string, previous: string) {
    const result = spawnSync("bash", [script], {
      cwd: web,
      env: {
        ...process.env,
        VERCEL_ENV: mode,
        VERCEL_GIT_PREVIOUS_SHA: previous,
      },
    });
    if (result.error) throw result.error;
    return result.status;
  }

  git("init", "-q");
  const lastDeployment = commitFile("apps/web/page.tsx");
  commitFile("docs/guide.md");

  expect(ignoreBuild("preview", lastDeployment)).toBe(0);
  expect(ignoreBuild("production", lastDeployment)).toBe(1);
  expect(ignoreBuild("preview", "")).toBe(1);
  expect(ignoreBuild("preview", "0".repeat(40))).toBe(1);

  commitFile("apps/api/main.go");
  commitFile("CONTRIBUTING.md");
  expect(ignoreBuild("preview", lastDeployment)).toBe(1);
});
