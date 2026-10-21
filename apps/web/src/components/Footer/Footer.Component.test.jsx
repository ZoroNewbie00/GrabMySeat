import React from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Footer from "./Footer.Component";

describe("Footer", () => {
  test("provides working navigation and support links", () => {
    render(
      <MemoryRouter>
        <Footer />
      </MemoryRouter>
    );

    expect(screen.getByRole("link", { name: /browse movies/i }).getAttribute("href")).toBe("/");
    expect(screen.getByRole("link", { name: /contact support/i }).getAttribute("href")).toBe(
      "mailto:support@grabmyseat.example"
    );
    expect(screen.getByRole("link", { name: /privacy policy/i }).getAttribute("href")).toBe(
      "/legal/privacy"
    );
    expect(screen.queryByRole("link", { name: /coming soon/i })).toBeNull();
  });
});
