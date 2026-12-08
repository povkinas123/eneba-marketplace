"use client";

import { Badge } from "@repo/components/badge";
import { Button } from "@repo/components/button";
import { useEffect, useState } from "react";
import { authClient } from "@/lib/auth/client";
import type { AccountSession } from "@/lib/auth/account-sessions";
import { formatDateTime } from "@/lib/format-date-time";

const unavailable = "We couldn’t load your sessions. Try again.";

export function SessionsPanel() {
  const [attempt, setAttempt] = useState(0);
  const [sessions, setSessions] = useState<AccountSession[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [revoking, setRevoking] = useState<string | null>(null);
  const [revokeError, setRevokeError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    void authClient
      .$fetch<{ sessions: AccountSession[] }>("/account-sessions")
      .then(({ data, error }) => {
        if (cancelled) return;
        if (data) setSessions(data.sessions);
        else
          setLoadError(
            error.status === 401
              ? "Sign in again to manage your sessions."
              : unavailable,
          );
      })
      .catch(() => {
        if (!cancelled) setLoadError(unavailable);
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  async function revoke(sessionId: string) {
    setRevoking(sessionId);
    setRevokeError("");
    setMessage("");
    try {
      const { error } = await authClient.$fetch("/revoke-account-session", {
        method: "POST",
        body: { sessionId },
      });
      if (error && error.status !== 404) {
        setRevokeError(
          error.status === 401
            ? "Sign in again to manage your sessions."
            : "We couldn’t revoke this session. Try again.",
        );
        return;
      }
      setSessions(
        (active) => active?.filter(({ id }) => id !== sessionId) ?? null,
      );
      setMessage(error ? "Session has already ended." : "Session revoked.");
    } catch {
      setRevokeError("We couldn’t revoke this session. Try again.");
    } finally {
      setRevoking(null);
    }
  }

  if (loadError) {
    return (
      <div className="grid justify-items-start gap-3">
        <p role="alert" className="text-danger">
          {loadError}
        </p>
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            setLoadError("");
            setAttempt((value) => value + 1);
          }}
        >
          Retry sessions
        </Button>
      </div>
    );
  }
  if (!sessions) return <p role="status">Loading sessions…</p>;
  if (!sessions.length) return <p>No active sessions.</p>;

  return (
    <>
      <ul className="grid gap-3">
        {sessions.map(({ id, deviceLabel, current, createdAt, expiresAt }) => (
          <li
            key={id}
            className="flex flex-wrap items-start justify-between gap-4 rounded-card border border-border bg-surface p-4"
          >
            <div className="grid min-w-0 gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-label font-semibold">{deviceLabel}</h2>
                {current && <Badge tone="success">Current session</Badge>}
              </div>
              <dl className="grid gap-1 text-caption text-muted">
                <div className="flex flex-wrap gap-x-2">
                  <dt>Started</dt>
                  <dd>
                    <time dateTime={createdAt}>
                      {formatDateTime(createdAt)}
                    </time>
                  </dd>
                </div>
                <div className="flex flex-wrap gap-x-2">
                  <dt>Expires</dt>
                  <dd>
                    <time dateTime={expiresAt}>
                      {formatDateTime(expiresAt)}
                    </time>
                  </dd>
                </div>
              </dl>
            </div>
            {!current && (
              <Button
                variant="secondary"
                aria-label={`Revoke session for ${deviceLabel} started ${formatDateTime(createdAt)}`}
                disabled={revoking !== null}
                aria-busy={revoking === id}
                onClick={() => void revoke(id)}
              >
                Revoke session
              </Button>
            )}
          </li>
        ))}
      </ul>
      {revokeError && (
        <p role="alert" className="text-danger">
          {revokeError}
        </p>
      )}
      {message && <p role="status">{message}</p>}
    </>
  );
}
