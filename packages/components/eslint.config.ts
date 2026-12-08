import { typescriptConfig } from "@eneba/eslint-config";
import { defineConfig, globalIgnores } from "eslint/config";

export default defineConfig([
  globalIgnores(["storybook-static/**"]),
  ...typescriptConfig(import.meta.dirname),
]);
