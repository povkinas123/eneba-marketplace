import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { AuthForm } from "./auth-form";

const signUp = vi.hoisted(() => vi.fn());

vi.mock("@/lib/auth/client", () => ({
  authClient: { signUp: { email: signUp } },
}));

afterEach(() => {
  cleanup();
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

    expect((await screen.findByRole("status")).textContent).toBe(message);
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
  expect(screen.getByRole("link", resendVerification)).toBeTruthy();
});
