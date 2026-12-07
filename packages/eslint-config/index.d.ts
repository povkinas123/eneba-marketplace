type FlatConfig = ReturnType<typeof import("eslint/config").defineConfig>;

export function typescriptConfig(root: string): FlatConfig;
export function nextConfig(root: string): FlatConfig;
