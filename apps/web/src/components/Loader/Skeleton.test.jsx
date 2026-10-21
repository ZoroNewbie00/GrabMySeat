import React from "react";
import { render, screen } from "@testing-library/react";
import { Skeleton, MovieGridSkeleton } from "./Skeleton";

describe("Skeleton loading primitives", () => {
  it("exposes an accessible loading region", () => {
    render(<Skeleton className="h-10 w-20" />);

    expect(screen.getByRole("status", { name: "Loading content" }).className).toEqual(
      expect.stringContaining("h-10 w-20")
    );
  });

  it("renders the requested number of movie placeholders", () => {
    render(<MovieGridSkeleton count={4} />);

    expect(screen.getAllByRole("status", { name: "Loading movie" })).toHaveLength(4);
  });

  it("renders no placeholders when the requested count is zero", () => {
    render(<MovieGridSkeleton count={0} />);

    expect(screen.queryAllByRole("status")).toHaveLength(0);
  });

  it("preserves custom labels and busy state", () => {
    render(<Skeleton label="Loading checkout" />);

    const loading = screen.getByRole("status", { name: "Loading checkout" });
    expect(loading.getAttribute("aria-busy")).toBe("true");
  });
});
