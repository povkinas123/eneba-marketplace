import { storybookTest } from "@storybook/addon-vitest/vitest-plugin";
import { playwright } from "@vitest/browser-playwright";
import { resolve } from "node:path";
import { defineConfig, defineProject } from "vitest/config";

function storybookProject(theme: "light" | "dark") {
  return defineProject({
    plugins: [
      storybookTest({
        configDir: resolve(import.meta.dirname, ".storybook"),
        initialGlobals: { theme },
      }),
    ],
    test: {
      name: `storybook-${theme}`,
      browser: {
        enabled: true,
        headless: true,
        provider: playwright(),
        instances: [{ browser: "chromium" }],
      },
    },
  });
}

export default defineConfig({
  test: { projects: [storybookProject("light"), storybookProject("dark")] },
});
