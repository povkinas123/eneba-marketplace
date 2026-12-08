import boundaries from "eslint-plugin-boundaries";
import { defineConfig, globalIgnores } from "eslint/config";
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import { resolve } from "node:path";
import tseslint from "typescript-eslint";

export function typescriptConfig(root) {
  return defineConfig([
    globalIgnores([
      ".next/**",
      "next-env.d.ts",
      "playwright-report/**",
      "test-results/**",
      "src/schema.generated.ts",
    ]),
    {
      files: ["**/*.{ts,tsx}"],
      extends: [tseslint.configs.strictTypeChecked],
      languageOptions: {
        parserOptions: { projectService: true, tsconfigRootDir: root },
      },
    },
  ]);
}

export function nextConfig(root) {
  return defineConfig([
    ...nextCoreWebVitals,
    ...typescriptConfig(root),
    {
      files: ["src/**/*.{ts,tsx}"],
      plugins: { boundaries },
      settings: {
        "import/resolver": {
          typescript: { project: resolve(root, "tsconfig.json") },
        },
        "boundaries/root-path": root,
        "boundaries/flag-as-external": {
          customSourcePatterns: [
            "@eneba/api-client",
            "@eneba/emails/**",
            "@repo/components/**",
          ],
        },
        "boundaries/files": [{ pattern: "src/proxy.ts", category: "app" }],
        "boundaries/elements": [
          { type: "app", pattern: "src/app", partialMatch: false },
          { type: "lib", pattern: "src/lib", partialMatch: false },
          {
            type: "feature",
            pattern: "src/features/*",
            capture: ["feature"],
            partialMatch: false,
          },
        ],
      },
      rules: {
        "boundaries/no-unknown-files": "error",
        "boundaries/no-unknown-dependencies": "error",
        "boundaries/dependencies": [
          "error",
          {
            default: "disallow",
            policies: [
              {
                from: { file: { categories: "app" } },
                allow: { to: { element: { type: "lib" } } },
              },
              {
                from: { element: { type: "app" } },
                allow: { to: { element: { type: ["app", "feature", "lib"] } } },
              },
              {
                from: { element: { type: "feature" } },
                allow: {
                  to: [
                    { element: { type: "lib" } },
                    {
                      element: {
                        type: "feature",
                        captured: {
                          feature: "{{ from.element.captured.feature }}",
                        },
                      },
                    },
                  ],
                },
              },
              {
                from: { element: { type: "lib" } },
                allow: { to: { element: { type: "lib" } } },
              },
            ],
          },
        ],
      },
    },
  ]);
}
