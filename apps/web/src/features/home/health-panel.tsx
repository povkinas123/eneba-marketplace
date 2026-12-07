import { connection } from "next/server";
import { createServerApiClient } from "@/lib/api/server";
import { HealthButton } from "./health-button";

async function getServerHealth() {
  try {
    const { data } = await createServerApiClient().GET("/v1/healthz");
    return data?.status ?? "Unavailable";
  } catch {
    return "Unavailable";
  }
}

export async function HealthPanel() {
  await connection();
  const status = await getServerHealth();

  return (
    <>
      <p>
        Server status: <output aria-label="Server status">{status}</output>
      </p>
      <HealthButton />
    </>
  );
}
