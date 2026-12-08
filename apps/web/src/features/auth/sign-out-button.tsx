"use client";

import { Button } from "@repo/components/button";
import { useState } from "react";
import { authClient } from "@/lib/auth/client";

export function SignOutButton() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function signOut() {
    setBusy(true);
    setError(false);
    try {
      const { error } = await authClient.signOut();
      if (!error) {
        window.location.replace("/");
        return;
      }
    } catch {
      // Keep the current page so shoppers can retry.
    }
    setError(true);
    setBusy(false);
  }

  return (
    <div className="grid justify-items-start gap-2">
      <Button
        variant="ghost"
        className="min-h-11 px-2 text-muted"
        disabled={busy}
        onClick={() => void signOut()}
      >
        Sign out
      </Button>
      {error && (
        <p role="alert" className="text-danger">
          We couldn’t sign you out. Try again.
        </p>
      )}
    </div>
  );
}
