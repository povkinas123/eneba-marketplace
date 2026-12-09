"use client";

import { Button } from "@repo/components/button";
import { Input } from "@repo/components/input";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type SubmitEvent } from "react";
import { authClient } from "@/lib/auth/client";
import {
  maxDisplayNameLength,
  parseDisplayName,
} from "@/lib/auth/profile-name";
import { useHydrated } from "@/lib/use-hydrated";

const nameError = "Enter a display name of 1 to 100 characters.";
const saveError = "We couldn’t update your profile. Try again.";

function initialsFor(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const initials = words.length > 1 ? [words[0], words.at(-1)] : words;
  return initials
    .map((word) => Array.from(word ?? "")[0])
    .join("")
    .toUpperCase();
}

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
  const inputRef = useRef<HTMLInputElement>(null);
  const editRef = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const [editing, setEditing] = useState(false);
  const [displayName, setDisplayName] = useState(name);
  const [savedName, setSavedName] = useState(name);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
    } else if (restoreFocus.current) {
      restoreFocus.current = false;
      editRef.current?.focus();
    }
  }, [editing]);

  function editName() {
    setDisplayName(savedName);
    setError("");
    setMessage("");
    restoreFocus.current = true;
    setEditing(true);
  }

  async function save(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const nextName = parseDisplayName(displayName);
    if (!nextName) {
      setError(nameError);
      inputRef.current?.focus();
      return;
    }
    if (nextName === savedName) return;

    setError("");
    setBusy(true);
    try {
      const { error: updateError } = await authClient.updateUser({
        name: nextName,
      });
      if (updateError) {
        setError(
          updateError.status === 401
            ? "Sign in again to update your profile."
            : saveError,
        );
        return;
      }

      setSavedName(nextName);
      setEditing(false);
      setMessage("Profile saved.");
      router.refresh();
    } catch {
      setError(saveError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="profile-details"
      className="w-full max-w-3xl divide-y divide-border rounded-card border border-border bg-surface"
    >
      <h2
        id="profile-details"
        className="px-4 py-4 text-title font-bold sm:px-6 sm:py-5"
      >
        Personal details
      </h2>
      {editing ? (
        <form
          method="post"
          className="grid gap-3 px-4 py-4 sm:px-6 sm:py-5"
          noValidate
          onKeyDown={(event) => {
            if (event.key === "Escape" && !busy) setEditing(false);
          }}
          onSubmit={(event) => void save(event)}
        >
          <Input
            ref={inputRef}
            autoComplete="name"
            className="min-h-11 bg-background"
            label="Display name"
            value={displayName}
            maxLength={maxDisplayNameLength}
            required
            readOnly={busy}
            aria-invalid={error === nameError || undefined}
            aria-describedby={error ? "profile-name-error" : undefined}
            onChange={(event) => {
              setDisplayName(event.target.value);
              setError("");
            }}
          />
          {error && (
            <p
              id="profile-name-error"
              role="alert"
              className="text-label text-danger"
            >
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              className="min-h-11"
              type="submit"
              disabled={busy || displayName.trim() === savedName}
            >
              {busy ? "Saving…" : "Save profile"}
            </Button>
            <Button
              className="min-h-11"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setEditing(false);
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6 sm:py-5">
          <div className="flex min-w-0 flex-[1_1_10rem] items-center gap-3">
            <span
              aria-hidden="true"
              className="grid size-10 shrink-0 place-items-center rounded-pill bg-accent text-label font-bold text-accent-foreground sm:size-12"
            >
              {initialsFor(savedName)}
            </span>
            <dl className="min-w-0">
              <dt className="text-label font-semibold text-muted">
                Display name
              </dt>
              <dd className="wrap-anywhere text-body font-bold">{savedName}</dd>
            </dl>
          </div>
          <Button
            ref={editRef}
            className="min-h-11"
            disabled={!hydrated}
            onClick={editName}
          >
            Edit name
          </Button>
        </div>
      )}
      <div className="px-4 py-4 sm:px-6 sm:py-5">
        <dl>
          <dt className="text-label font-semibold">
            {demoAuthWithoutEmail
              ? "Sign-in email address"
              : "Verified email address"}
          </dt>
          <dd className="wrap-anywhere text-body text-muted">{email}</dd>
        </dl>
        <p
          role="status"
          className="text-label text-success-foreground not-empty:mt-3"
        >
          {message}
        </p>
      </div>
    </section>
  );
}
