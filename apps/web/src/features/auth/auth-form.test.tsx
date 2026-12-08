import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AuthForm } from "./auth-form";

const { signIn, signUp } = vi.hoisted(() => ({
  signIn: vi.fn(),
  signUp: vi.fn(),
}));

vi.mock("@/lib/auth/client", () => ({
  authClient: { signIn: { email: signIn }, signUp: { email: signUp } },
}));

afterEach(() => {
  cleanup();
  signIn.mockReset();
  signUp.mockReset();
});

it.each([
  {
    demoAuthWithoutEmail: true,
    callbackURL: undefined,
    message: "You can now sign in with your email and password.",
  },
  {
    demoAuthWithoutEmail: false,
    callbackURL: "/sign-in?returnTo=%2Fcart&verified=1",
    message:
      "If registration can proceed for that address, you’ll receive a verification link.",
  },
])(
  "shows the applicable signup confirmation when demo mode is $demoAuthWithoutEmail",
  async ({ demoAuthWithoutEmail, callbackURL, message }) => {
    signUp.mockResolvedValue({});
    const name = "Test Shopper";
    const email = "shopper@example.test";
    const password = "test-password";
    render(
      <AuthForm
        mode="sign-up"
        minimumPasswordLength={8}
        demoAuthWithoutEmail={demoAuthWithoutEmail}
        returnTo="/cart"
      />,
    );

    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: name },
    });
    fireEvent.change(screen.getByLabelText("Email address"), {
      target: { value: email },
    });
    fireEvent.change(screen.getByLabelText("Password"), {
      target: { value: password },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));

    expect((await screen.findByText(message)).getAttribute("role")).toBe(
      "status",
    );
    expect(signUp).toHaveBeenCalledWith({ name, email, password, callbackURL });
    expect(
      screen
        .getByRole("link", { name: "Back to sign in" })
        .getAttribute("href"),
    ).toBe("/sign-in?returnTo=%2Fcart");
  },
);

it("keeps email-based account help out of demo sign-in", () => {
  const { rerender } = render(
    <AuthForm mode="sign-in" minimumPasswordLength={8} demoAuthWithoutEmail />,
  );
  const forgotPassword = { name: "Forgot password?" };
  const resendVerification = { name: "Resend verification email" };

  expect(screen.queryByRole("link", forgotPassword)).toBeNull();
  expect(screen.queryByRole("link", resendVerification)).toBeNull();
  expect(screen.getByRole("link", { name: "Create account" })).toBeTruthy();

  rerender(<AuthForm mode="sign-in" minimumPasswordLength={8} />);

  expect(screen.getByRole("link", forgotPassword)).toBeTruthy();
  expect(screen.queryByRole("link", resendVerification)).toBeNull();
});

it("shows the password on demand and offers recovery after an unverified sign-in", async () => {
  signIn.mockResolvedValue({ error: { code: "EMAIL_NOT_VERIFIED" } });
  render(
    <AuthForm mode="sign-in" minimumPasswordLength={12} returnTo="/cart" />,
  );

  const email = screen.getByLabelText("Email address");
  const password = screen.getByLabelText("Password");
  expect(email.getAttribute("autocomplete")).toBe("username");
  fireEvent.change(email, { target: { value: "shopper@example.test" } });
  fireEvent.change(password, { target: { value: "sample-password" } });
  fireEvent.click(screen.getByRole("button", { name: "Show password" }));
  expect(password.getAttribute("type")).toBe("text");
  fireEvent.click(screen.getByRole("button", { name: "Hide password" }));
  expect(password.getAttribute("type")).toBe("password");

  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  expect(
    screen.getByRole("button", { name: "Signing in…" }).matches(":disabled"),
  ).toBe(true);

  expect((await screen.findByRole("alert")).textContent).toContain(
    "Verify your email",
  );
  expect(email).toHaveProperty("value", "shopper@example.test");
  expect(
    screen
      .getByRole("link", { name: "Resend verification email" })
      .getAttribute("href"),
  ).toBe("/verify-email?returnTo=%2Fcart");
});
