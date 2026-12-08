"use client";

import { Button } from "@repo/components/button";
import Link from "next/link";
import { useState, type SubmitEvent } from "react";
import { authClient } from "@/lib/auth/client";
import { authPath, safeReturnTo } from "@/lib/auth/return-to";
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

const inputClass =
  "min-h-10 w-full rounded-control border border-control bg-surface px-3 text-body text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";
const linkClass = "font-semibold underline underline-offset-4";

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
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const signInPath = authPath("/sign-in", returnTo);
  const verificationPath = authPath("/verify-email", returnTo);
  const completePath = authPath("/auth/complete", returnTo);

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = readValue(form, "email");
    const password = readValue(form, "password");
    setBusy(true);
    setError("");
    setMessage("");

    try {
      if (mode === "sign-in") {
        const { error } = await authClient.signIn.email({ email, password });
        if (!error) {
          window.location.replace(completePath);
          return;
        }

        if (!demoAuthWithoutEmail && error.code === "EMAIL_NOT_VERIFIED") {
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
      setBusy(false);
    }
  }

  async function signInWithGitHub() {
    setBusy(true);
    setError("");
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
      setBusy(false);
    }
  }

  const needsPassword = mode !== "forgot-password" && mode !== "verify-email";

  if (mode === "reset-password" && !token) {
    return (
      <p className="text-body">
        This reset link is invalid or expired.{" "}
        <Link href="/forgot-password" className={linkClass}>
          Request a new link
        </Link>
        .
      </p>
    );
  }

  return (
    <>
      <form method="post" onSubmit={(event) => void submit(event)}>
        <fieldset disabled={!hydrated || busy} className="grid min-w-0 gap-4">
          {mode === "sign-up" && (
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
                autoComplete="email"
                required
                className={inputClass}
              />
            </label>
          )}
          {needsPassword && (
            <div className="grid gap-1 text-label font-semibold">
              <label htmlFor="auth-password">
                {mode === "reset-password" ? "New password" : "Password"}
              </label>
              <input
                id="auth-password"
                name="password"
                type="password"
                autoComplete={
                  mode === "sign-in" ? "current-password" : "new-password"
                }
                required
                minLength={
                  mode === "sign-in" ? undefined : minimumPasswordLength
                }
                maxLength={128}
                aria-describedby={
                  mode === "sign-in" ? undefined : "auth-password-help"
                }
                className={inputClass}
              />
              {mode !== "sign-in" && (
                <p
                  id="auth-password-help"
                  className="text-caption font-normal text-muted"
                >
                  Use at least {minimumPasswordLength} characters.
                </p>
              )}
            </div>
          )}
          <Button type="submit">{labels[mode]}</Button>
          {githubEnabled && (mode === "sign-in" || mode === "sign-up") && (
            <Button
              type="button"
              variant="secondary"
              onClick={() => void signInWithGitHub()}
            >
              Continue with GitHub
            </Button>
          )}
        </fieldset>
        {error && (
          <p className="mt-4 text-body text-danger" role="alert">
            {error}
          </p>
        )}
        {message && (
          <p className="mt-4 text-body" role="status">
            {message}
          </p>
        )}
      </form>
      {mode === "sign-in" ? (
        <div className="flex flex-wrap gap-4 text-label">
          {!demoAuthWithoutEmail && (
            <>
              <Link href="/forgot-password" className={linkClass}>
                Forgot password?
              </Link>
              <Link href={verificationPath} className={linkClass}>
                Resend verification email
              </Link>
            </>
          )}
          <Link
            href={authPath("/sign-up", safeReturnTo(returnTo))}
            className={linkClass}
          >
            Create account
          </Link>
        </div>
      ) : (
        <Link href={signInPath} className={linkClass}>
          Back to sign in
        </Link>
      )}
    </>
  );
}
