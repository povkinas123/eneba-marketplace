import compactTables from "prettier-plugin-markdown-compact-tables";

/** @type {import("prettier").Config} */
const config = {
  overrides: [
    { files: ["*.md", "*.markdown"], options: { plugins: [compactTables] } },
  ],
};

export default config;
