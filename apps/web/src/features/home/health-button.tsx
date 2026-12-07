"use client";

import { useState } from "react";
import { createBrowserApiClient } from "@/lib/api/browser";

export function HealthButton() {
  const [status, setStatus] = useState("Ready to check");
  const [loading, setLoading] = useState(false);

  async function checkHealth() {
    setLoading(true);

    try {
      const { data } = await createBrowserApiClient().GET("/v1/healthz");
      setStatus(data?.status ?? "Unavailable");
    } catch {
      setStatus("Unavailable");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <button
        type="button"
        disabled={loading}
        onClick={() => void checkHealth()}
      >
        Recheck from browser
      </button>
      <p>
        Browser status:{" "}
        <output aria-label="Browser status">
          {loading ? "Checking…" : status}
        </output>
      </p>
    </div>
  );
}
