import React from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import MoviePage from "./Movie.Page";

jest.mock("../components/Navbar/Navbar.Component", () => () => <div />);
jest.mock("../components/Footer/Footer.Component", () => () => <div />);
jest.mock("../components/MovieHero/MovieHero.Component", () => () => <div />);
jest.mock("../components/Cast/Cast.Component", () => () => <div />);
jest.mock("../components/Seats/SeatMatrix.Component", () => () => <div />);
jest.mock("../components/PaymentModel/Payment.Component", () => () => <div />);
jest.mock("../components/RelatedMovies/RelatedMovies.Component", () => () => (
  <section>
    <h2>You Might Also Like</h2>
  </section>
));
jest.mock("../components/Loader/Loader", () => () => <div />);
jest.mock("../components/Modal/Modal.Component", () => ({ trigger, openRequest }) =>
  trigger === false ? <div data-testid={`auth-modal-${openRequest}`} /> : null
);
jest.mock("../context/Auth.context", () => ({
  useAuth: () => ({ isAuthenticated: false }),
}));
jest.mock("../context/Hold.context", () => ({
  useHold: () => ({ activeHold: null, lockSeats: jest.fn() }),
}));
jest.mock("../hooks/useSeats", () => ({
  useSeats: () => ({
    seats: [],
    selectedIds: [10],
    toggleSeat: jest.fn(),
    clearSelection: jest.fn(),
    conflictMessage: null,
    clearConflict: jest.fn(),
    connectionStatus: "connected",
    showHeader: null,
    refreshSeats: jest.fn(),
  }),
}));
jest.mock("../services/catalogService", () => ({
  listCities: jest.fn().mockResolvedValue([]),
  listMovies: jest.fn().mockResolvedValue([
    { movie_id: 12, title: "Movie" },
    { movie_id: 13, title: "Related Movie" },
  ]),
  moviePageData: () => Promise.resolve({
    movie: { movie_id: 12, title: "Movie", overview: "Overview" },
    shows: [],
    reviews: [],
    degraded: { shows: false, reviews: false },
  }),
  movieReviews: jest.fn(),
}));
jest.mock("../services/waitlistService", () => ({ joinWaitlist: jest.fn() }));

describe("MoviePage authentication", () => {
  test("shows sign-in prompt before an unauthenticated booking attempt reaches the API", async () => {
    render(
      <MemoryRouter initialEntries={["/movie/12"]}>
        <Routes>
          <Route path="/movie/:id" element={<MoviePage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText(/showtimes & theatres/i)).not.toBeNull();
    expect(screen.getByTestId("auth-modal-0")).not.toBeNull();
  });

  test("places related movies immediately before user reviews", async () => {
    render(
      <MemoryRouter initialEntries={["/movie/12"]}>
        <Routes>
          <Route path="/movie/:id" element={<MoviePage />} />
        </Routes>
      </MemoryRouter>
    );

    const relatedSection = (await screen.findByRole("heading", { name: /you might also like/i }))
      .closest("section");
    const reviewsSection = screen.getByRole("heading", { name: /user reviews/i }).closest("section");

    expect(relatedSection.nextElementSibling).toBe(reviewsSection);
  });
});
