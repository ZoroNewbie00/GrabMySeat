import React from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ErrorPage from "./404";

jest.mock("../components/Modal/Modal.Component", () => function MockAuthModal({ trigger }) {
  return trigger === false ? <div data-testid="auth-modal" /> : null;
});

describe("ErrorPage", () => {
  test("offers recovery navigation and sign-in", () => {
    render(
      <MemoryRouter>
        <ErrorPage />
      </MemoryRouter>
    );

    expect(screen.getByRole("link", { name: /back to movies/i }).getAttribute("href")).toBe("/");
    expect(screen.getByRole("button", { name: /sign in/i })).not.toBeNull();
  });
});
