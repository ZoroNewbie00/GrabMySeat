import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AuthProvider, useAuth } from "./Auth.context";
import * as authService from "../services/authService";

jest.mock("../services/authService");

function LoginProbe() {
  const { login, user } = useAuth();
  return (
    <>
      <button
        onClick={() => login({ email: "customer@example.com", password: "correct-password" })}
      >
        Sign in
      </button>
      <output role="status">{user?.name || "signed out"}</output>
    </>
  );
}

test("builds the user session from the login response without requesting /auth/me", async () => {
  authService.refresh.mockRejectedValue(new Error("no existing session"));
  authService.login.mockResolvedValue({
    access_token: "access-token",
    user_id: 42,
    role: "CUSTOMER",
    name: "Customer",
    email: "customer@example.com",
  });
  authService.me.mockRejectedValue(new Error("me should not be called"));

  render(
    <AuthProvider>
      <LoginProbe />
    </AuthProvider>
  );

  await userEvent.click(screen.getByRole("button", { name: "Sign in" }));

  await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Customer"));
  expect(authService.login).toHaveBeenCalledTimes(1);
  expect(authService.me).not.toHaveBeenCalled();
});
