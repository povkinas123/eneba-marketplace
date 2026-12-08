"use client";

import { Button } from "@repo/components/button";
import { Input } from "@repo/components/input";
import { useRouter } from "next/navigation";
import { useState, type SubmitEvent } from "react";
import { authClient } from "@/lib/auth/client";
import {
  maxDisplayNameLength,
  parseDisplayName,
} from "@/lib/auth/profile-name";
import { useHydrated } from "@/lib/use-hydrated";

export function ProfileForm({
  name,
  email,
  demoAuthWithoutEmail,
}: {
  name: string;
  email: string;
  demoAuthWithoutEmail: boolean;
}) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [displayName, setDisplayName] = useState(name);
  const [savedName, setSavedName] = useState(name);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function save(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextName = parseDisplayName(displayName);
    setMessage("");
    setError("");
    if (!nextName) {
      setError("Enter a display name of 1 to 100 characters.");
      return;
    }

    setBusy(true);
    try {
      const { error: updateError } = await authClient.updateUser({
        name: nextName,
      });
      if (updateError) {
        setError(
          updateError.status === 401
            ? "Sign in again to update your profile."
            : "We couldn’t update your profile. Try again.",
        );
        return;
      }

      setDisplayName(nextName);
      setSavedName(nextName);
      setMessage("Profile saved.");
      router.refresh();
    } catch {
      setError("We couldn’t update your profile. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form method="post" onSubmit={(event) => void save(event)}>
      <fieldset disabled={!hydrated || busy} className="grid min-w-0 gap-4">
        <Input
          autoComplete="name"
          label="Display name"
          value={displayName}
          maxLength={maxDisplayNameLength}
          required
          onChange={(event) => {
            setDisplayName(event.target.value);
            setMessage("");
            setError("");
          }}
        />
        <dl>
          <dt className="text-label font-semibold">
            {demoAuthWithoutEmail
              ? "Sign-in email address"
              : "Verified email address"}
          </dt>
          <dd className="wrap-anywhere text-body text-muted">{email}</dd>
        </dl>
        <Button
          className="justify-self-start"
          type="submit"
          disabled={displayName === savedName}
        >
          Save profile
        </Button>
        {message && <p role="status">{message}</p>}
        {error && (
          <p role="alert" className="text-danger">
            {error}
          </p>
        )}
      </fieldset>
    </form>
  );
}
