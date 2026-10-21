import React from "react";
import { Link, useLocation } from "react-router-dom";
import Navbar from "../components/Navbar/Navbar.Component";
import Footer from "../components/Footer/Footer.Component";

const LegalPage = () => {
  const { pathname } = useLocation();
  const isPrivacy = pathname.endsWith("/privacy");
  const title = isPrivacy ? "Privacy Policy" : "Terms of Service";

  return (
    <div className="flex min-h-screen flex-col bg-neutral-950 text-white">
      <Navbar />
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-16">
        <Link to="/" className="text-sm text-red-400 hover:text-red-300">← Back to movies</Link>
        <h1 className="mt-6 text-3xl font-black">{title}</h1>
        <p className="mt-2 text-sm text-neutral-500">GrabMySeat · Last updated October 2026</p>
        <div className="mt-8 space-y-6 text-sm leading-7 text-neutral-300">
          <p>This page explains the rules for using GrabMySeat and the information needed to operate your account and bookings.</p>
          <section>
            <h2 className="text-lg font-bold text-white">{isPrivacy ? "Information we use" : "Using the service"}</h2>
            <p className="mt-2">{isPrivacy ? "We use account, booking, and payment-selection details to authenticate you, reserve seats, confirm tickets, and provide support. We do not accept payment credentials in the browser application." : "Use accurate account details, keep your credentials private, and review your seats and total before confirming a booking. Availability is live and can change until seats are locked."}</p>
          </section>
          <section>
            <h2 className="text-lg font-bold text-white">Need help?</h2>
            <p className="mt-2">Contact <a className="text-red-400 hover:text-red-300" href="mailto:support@grabmyseat.example">support@grabmyseat.example</a> for account or booking assistance.</p>
          </section>
        </div>
      </main>
      <Footer />
    </div>
  );
};

export default LegalPage;
