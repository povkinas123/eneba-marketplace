"use client";

import { Button } from "@repo/components/button";
import { useCallback, useEffect, useRef, useState } from "react";
import { revealKey } from "./reveal-key";

const errors = {
  "not-found": "This key is no longer available.",
  "signed-out": "Sign in again to reveal this key.",
  unavailable: "We couldn’t reveal this key. Try again.",
} as const;

export function KeyReveal({ keyId, label }: { keyId: string; label: string }) {
  const headingId = `heading-key-${keyId}`;
  const attempt = useRef(0);
  const [code, setCode] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const hide = useCallback(() => {
    attempt.current++;
    setCode(null);
    setPending(false);
    setMessage("");
    setError("");
  }, []);

  useEffect(() => {
    window.addEventListener("pagehide", hide);
    return () => {
      window.removeEventListener("pagehide", hide);
    };
  }, [hide]);

  async function reveal() {
    const current = ++attempt.current;
    setPending(true);
    setError("");
    setMessage("");
    try {
      const result = await revealKey(keyId);
      if (current !== attempt.current) return;
      if (result.status === "revealed") {
        setCode(result.code);
        setMessage("Key revealed.");
      } else {
        setError(errors[result.status]);
      }
    } catch {
      if (current === attempt.current) setError(errors.unavailable);
    } finally {
      if (current === attempt.current) setPending(false);
    }
  }

  async function copy() {
    if (code === null) return;
    const current = attempt.current;
    setError("");
    setMessage("");
    try {
      await navigator.clipboard.writeText(code);
      if (current === attempt.current) setMessage("Key copied to clipboard.");
    } catch {
      if (current === attempt.current)
        setError("Couldn’t copy the key. Select and copy the code manually.");
    }
  }

  return (
    <section
      id={`key-${keyId}`}
      aria-labelledby={headingId}
      className="grid scroll-mt-24 gap-3 rounded-control border border-border bg-surface-raised p-3 target:border-primary"
    >
      <h3 id={headingId} className="text-label font-semibold">
        {label}
      </h3>
      <Button
        size="sm"
        variant="secondary"
        className="justify-self-start"
        aria-busy={pending}
        aria-disabled={pending}
        aria-expanded={code !== null}
        aria-controls={`code-key-${keyId}`}
        onClick={() => {
          if (code !== null) hide();
          else if (!pending) void reveal();
        }}
      >
        {code !== null ? "Hide key" : pending ? "Revealing…" : "Reveal key"}
      </Button>
      <div
        id={`code-key-${keyId}`}
        hidden={code === null}
        className="space-y-2"
      >
        {code !== null && (
          <>
            <code className="block select-all rounded-control bg-surface p-3 text-body wrap-anywhere">
              {code}
            </code>
            <Button size="sm" onClick={() => void copy()}>
              Copy key
            </Button>
          </>
        )}
      </div>
      <p role="status" className={message ? "text-caption" : "sr-only"}>
        {message}
      </p>
      {error && (
        <p role="alert" className="text-danger">
          {error}
        </p>
      )}
    </section>
  );
}
