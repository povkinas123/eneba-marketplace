"use client";

import { Button } from "@repo/components/button";
import Link from "next/link";
import { useId, useState, type SubmitEvent } from "react";
import { authClient } from "@/lib/auth/client";
import { authPath } from "@/lib/auth/return-to";
import { useHydrated } from "@/lib/use-hydrated";

type Mode =
  "sign-in" | "sign-up" | "forgot-password" | "reset-password" | "verify-email";

const labels = {
  "sign-in": "Sign in",
  "sign-up": "Create account",
  "forgot-password": "Send reset link",
  "reset-password": "Reset password",
  "verify-email": "Send verification link",
};

const pendingLabels = {
  "sign-in": "Signing in…",
  "sign-up": "Creating account…",
  "forgot-password": "Sending reset link…",
  "reset-password": "Resetting password…",
  "verify-email": "Sending verification link…",
};

const inputClass =
  "min-h-11 w-full rounded-control border border-control bg-background px-3 text-body text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";
const linkClass =
  "inline-flex min-h-11 items-center rounded-control text-label font-semibold text-foreground underline underline-offset-4 hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

function readValue(form: FormData, name: string) {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

export function AuthForm({
  mode,
  returnTo = "/account",
  githubEnabled = false,
  demoAuthWithoutEmail = false,
  minimumPasswordLength,
  token,
}: {
  mode: Mode;
  returnTo?: string;
  githubEnabled?: boolean;
  demoAuthWithoutEmail?: boolean;
  minimumPasswordLength: number;
  token?: string;
}) {
  const hydrated = useHydrated();
  const passwordId = useId();
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [busy, setBusy] = useState<"email" | "github" | null>(null);
  const [recovery, setRecovery] = useState<"verify" | "reset" | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const signInPath = authPath("/sign-in", returnTo);
  const verificationPath = authPath("/verify-email", returnTo);
  const completePath = authPath("/auth/complete", returnTo);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const email = readValue(form, "email");
    const password = readValue(form, "password");
    setBusy("email");
    setError("");
    setMessage("");
    setRecovery(null);

    try {
      if (mode === "sign-in") {
        const { error } = await authClient.signIn.email({ email, password });
        if (!error) {
          window.location.replace(completePath);
          return;
        }

        if (!demoAuthWithoutEmail && error.code === "EMAIL_NOT_VERIFIED") {
          setRecovery("verify");
          setError(
            "Verify your email before signing in. Check your inbox for a verification link.",
          );
        } else {
          setError(
            error.status === 429
              ? "Too many attempts. Try again shortly."
              : "Check your email address and password, then try again.",
          );
        }
      } else if (mode === "sign-up") {
        const { error } = await authClient.signUp.email({
          name: readValue(form, "name"),
          email,
          password,
          callbackURL: demoAuthWithoutEmail
            ? undefined
            : signInPath + "&verified=1",
        });

        if (error) {
          setError(
            error.status === 429
              ? "Too many attempts. Try again shortly."
              : "We couldn’t submit your sign-up. Check the form and try again.",
          );
        } else {
          setMessage(
            demoAuthWithoutEmail
              ? "You can now sign in with your email and password."
              : "If registration can proceed for that address, you’ll receive a verification link.",
          );
        }
      } else if (mode === "forgot-password") {
        const { error } = await authClient.requestPasswordReset({
          email,
          redirectTo: "/reset-password",
        });

        if (error) {
          setError(
            error.status === 429
              ? "Too many attempts. Try again shortly."
              : "We couldn’t submit your request. Try again.",
          );
        } else {
          setMessage(
            "If an account exists for that address, you’ll receive a password reset link.",
          );
        }
      } else if (mode === "verify-email") {
        const { error } = await authClient.sendVerificationEmail({
          email,
          callbackURL: signInPath + "&verified=1",
        });
        if (error) {
          setError(
            error.status === 429
              ? "Too many attempts. Try again shortly."
              : "We couldn’t submit your request. Try again.",
          );
        } else {
          setMessage(
            "If the address still needs verification, you’ll receive a verification link.",
          );
        }
      } else if (token) {
        const { error } = await authClient.resetPassword({
          token,
          newPassword: password,
        });
        if (error) {
          setRecovery("reset");
          setError(
            "This reset link may be invalid or expired. Request a new link and try again.",
          );
        } else {
          window.location.replace("/sign-in?reset=1");
        }
      }
    } catch {
      setError("We couldn’t complete the request. Try again.");
    } finally {
      setBusy(null);
    }
  }

  async function signInWithGitHub() {
    if (busy) return;
    setBusy("github");
    setError("");
    setMessage("");
    setRecovery(null);
    try {
      const { data, error } = await authClient.signIn.social({
        provider: "github",
        callbackURL: completePath,
        errorCallbackURL: signInPath + "&oauthError=1",
        disableRedirect: true,
      });
      if (error || !data.url) {
        setError("We couldn’t start GitHub sign-in. Try again.");
      } else {
        window.location.assign(data.url);
      }
    } catch {
      setError("We couldn’t start GitHub sign-in. Try again.");
    } finally {
      setBusy(null);
    }
  }

  const isSignIn = mode === "sign-in";
  const isSignUp = mode === "sign-up";
  const needsPassword = isSignIn || isSignUp || mode === "reset-password";
  const showGitHub = githubEnabled && (isSignIn || isSignUp);

  if (mode === "reset-password" && !token) {
    return (
      <>
        <p className="text-label text-muted">
          This reset link is invalid or expired.
        </p>
        <Link
          href="/forgot-password"
          className="inline-flex min-h-12 items-center justify-center rounded-control bg-primary px-4 text-label font-semibold text-primary-foreground hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          Request a new link
        </Link>
        <Link href={signInPath} className={`${linkClass} justify-self-center`}>
          Back to sign in
        </Link>
      </>
    );
  }

  return (
    <div className="grid gap-3">
      {error && (
        <p
          className="rounded-control border-s-2 border-danger bg-background px-3 py-2 text-label text-danger"
          role="alert"
        >
          {error}
        </p>
      )}
      {recovery === "verify" && (
        <Link
          href={verificationPath}
          className={`${linkClass} justify-self-start`}
        >
          Resend verification email
        </Link>
      )}
      {recovery === "reset" && (
        <Link
          href="/forgot-password"
          className={`${linkClass} justify-self-start`}
        >
          Request a new link
        </Link>
      )}
      {message && (
        <p
          className="rounded-control bg-success px-3 py-2 text-label text-success-foreground"
          role="status"
        >
          {message}
        </p>
      )}
      <form method="post" onSubmit={(event) => void submit(event)}>
        <fieldset
          disabled={!hydrated || busy !== null}
          className="grid min-w-0 gap-3"
        >
          {isSignUp && (
            <label className="grid gap-1 text-label font-semibold">
              Name
              <input
                name="name"
                autoComplete="name"
                required
                maxLength={100}
                className={inputClass}
              />
            </label>
          )}
          {mode !== "reset-password" && (
            <label className="grid gap-1 text-label font-semibold">
              Email address
              <input
                name="email"
                type="email"
                autoComplete={isSignIn ? "username" : "email"}
                autoCapitalize="none"
                spellCheck={false}
                required
                className={inputClass}
              />
            </label>
          )}
          {needsPassword && (
            <div className="grid gap-1 text-label font-semibold">
              <label htmlFor={passwordId}>
                {mode === "reset-password" ? "New password" : "Password"}
              </label>
              <div className="relative">
                <input
                  id={passwordId}
                  name="password"
                  type={passwordVisible ? "text" : "password"}
                  autoComplete={isSignIn ? "current-password" : "new-password"}
                  required
                  minLength={isSignIn ? undefined : minimumPasswordLength}
                  maxLength={128}
                  aria-describedby={isSignIn ? undefined : `${passwordId}-help`}
                  className={`${inputClass} pe-18`}
                />
                <button
                  type="button"
                  aria-label={
                    passwordVisible ? "Hide password" : "Show password"
                  }
                  aria-controls={passwordId}
                  onClick={() => {
                    setPasswordVisible((visible) => !visible);
                  }}
                  className="absolute inset-y-0 end-px min-w-14 rounded-control px-2 text-caption text-muted hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-3 focus-visible:outline-focus"
                >
                  {passwordVisible ? "Hide" : "Show"}
                </button>
              </div>
              {!isSignIn && (
                <p
                  id={`${passwordId}-help`}
                  className="text-caption font-normal text-muted"
                >
                  Use at least {minimumPasswordLength} characters.
                </p>
              )}
            </div>
          )}
          {isSignIn && !demoAuthWithoutEmail && (
            <Link
              href="/forgot-password"
              className={`${linkClass} -my-2 justify-self-end`}
            >
              Forgot password?
            </Link>
          )}
          <Button type="submit" size="lg">
            {busy === "email" ? pendingLabels[mode] : labels[mode]}
          </Button>
        </fieldset>
      </form>
      {showGitHub && (
        <>
          <div className="flex items-center gap-3 text-caption text-muted before:flex-1 before:border-t before:border-border after:flex-1 after:border-t after:border-border">
            or
          </div>
          <Button
            type="button"
            variant="secondary"
            size="lg"
            className="bg-transparent enabled:hover:bg-surface-raised enabled:active:bg-surface-raised"
            disabled={!hydrated || busy !== null}
            onClick={() => void signInWithGitHub()}
          >
            {busy === "github" ? "Opening GitHub…" : "Continue with GitHub"}
          </Button>
        </>
      )}
      {busy && (
        <p className="sr-only" role="status">
          {busy === "email" ? pendingLabels[mode] : "Opening GitHub…"}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-center gap-x-1.5 text-label text-muted">
        {isSignIn ? (
          <>
            New here?
            <Link href={authPath("/sign-up", returnTo)} className={linkClass}>
              Create account
            </Link>
          </>
        ) : (
          <Link href={signInPath} className={linkClass}>
            Back to sign in
          </Link>
        )}
      </div>
    </div>
  );
}
