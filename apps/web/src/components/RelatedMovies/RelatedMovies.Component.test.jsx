import React from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import RelatedMovies from "./RelatedMovies.Component";

jest.mock("../Poster/Poster.Component", () => ({ title }) => (
  <div data-testid="related-movie">{title}</div>
));

describe("RelatedMovies", () => {
  test("renders five movies in one row", () => {
    const movies = Array.from({ length: 6 }, (_, index) => ({
      movie_id: index + 1,
      title: `Movie ${index + 1}`,
    }));

    render(
      <MemoryRouter>
        <RelatedMovies movies={movies} />
      </MemoryRouter>
    );

    expect(screen.getAllByTestId("related-movie")).toHaveLength(5);
    expect(screen.getAllByTestId("related-movie")[0].parentElement.className).toContain(
      "grid-cols-5"
    );
  });
});
