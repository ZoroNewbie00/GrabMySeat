import React from "react";
import { Routes, Route } from "react-router-dom";
import "slick-carousel/slick/slick.css";
import "slick-carousel/slick/slick-theme.css";

import { AuthProvider } from "./context/Auth.context";
import { HoldProvider } from "./context/Hold.context";
import ErrorBoundary from "./components/ErrorBoundary";

import HomePage from "./pages/Home.Page";
import MoviePage from "./pages/Movie.Page";
import BookingsPage from "./pages/Bookings.Page";
import AdminPage from "./pages/Admin.Page";
import ErrorPage from "./pages/404";
import LegalPage from "./pages/Legal.Page";
import { SQLInspector } from "./components/SQLInspector/SQLInspector.Component";

function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <HoldProvider>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/movie/:id" element={<MoviePage />} />
            <Route path="/bookings" element={<BookingsPage />} />
            <Route path="/admin" element={<AdminPage />} />
            <Route path="/legal/privacy" element={<LegalPage />} />
            <Route path="/legal/terms" element={<LegalPage />} />
            <Route path="*" element={<ErrorPage />} />
          </Routes>
          <SQLInspector />
        </HoldProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;
