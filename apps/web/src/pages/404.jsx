import React, { useState } from "react";
import { Link } from "react-router-dom";
import CustomModal from "../components/Modal/Modal.Component";
import Footer from "../components/Footer/Footer.Component";

const ErrorPage = () => {
  const [authRequest, setAuthRequest] = useState(0);

  return (
    <div className="flex min-h-screen flex-col bg-neutral-950 text-white">
      <main className="relative flex flex-1 items-center justify-center overflow-hidden px-6 py-24">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top,_rgba(248,68,100,0.18),_transparent_45%)]" />
        <div className="relative max-w-xl text-center">
          <p className="text-sm font-semibold uppercase tracking-[0.3em] text-red-400">Scene missing</p>
          <h1 className="mt-4 text-7xl font-black tracking-tight sm:text-9xl">404</h1>
          <h2 className="mt-4 text-2xl font-bold">This screening is not on the schedule.</h2>
          <p className="mt-3 text-sm leading-6 text-neutral-400">
            The page moved or the link expired. Sign in to keep your bookings and saved account details close,
            or head back to the movies currently playing.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link to="/" className="rounded bg-red-600 px-5 py-3 text-sm font-semibold text-white hover:bg-red-500">
              Back to Movies
            </Link>
            <button
              type="button"
              onClick={() => setAuthRequest((value) => value + 1)}
              className="rounded border border-neutral-700 px-5 py-3 text-sm font-semibold text-neutral-200 hover:border-red-500 hover:text-white"
            >
              Sign In
            </button>
          </div>
        </div>
        <CustomModal trigger={false} openRequest={authRequest} />
      </main>
      <Footer />
    </div>
  );
};

export default ErrorPage;
