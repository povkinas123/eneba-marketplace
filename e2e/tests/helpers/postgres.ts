import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../../", import.meta.url));

export function postgres(sql: string, variables: Record<string, string> = {}) {
  const values = Object.entries(variables).flatMap(([name, value]) => [
    "-v",
    `${name}=${value}`,
  ]);
  return execFileSync(
    "docker",
    [
      "compose",
      "exec",
      "-T",
      "--user",
      "postgres",
      "postgres",
      "psql",
      "-XAt",
      "-U",
      "eneba",
      "-d",
      "eneba",
      "-v",
      "ON_ERROR_STOP=1",
      ...values,
    ],
    { cwd: root, encoding: "utf8", input: sql, timeout: 10_000 },
  ).trim();
}
