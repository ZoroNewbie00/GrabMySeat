import React, { useState } from "react";
import { Link } from "react-router-dom";
import { FaFacebook, FaInstagram, FaLinkedin, FaYoutube, FaXTwitter } from "react-icons/fa6";

const Footer = () => {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");

  const handleSupportRequest = (event) => {
    event.preventDefault();
    const value = email.trim();
    if (!value || !value.includes("@")) {
      setMessage("Enter a valid email so our team can help.");
      return;
    }
    window.location.href = `mailto:support@grabmyseat.example?subject=GrabMySeat%20support&body=Please%20help%20with%20my%20account%20or%20booking.%0A%0AReply%20to:%20${encodeURIComponent(value)}`;
    setMessage("Opening your email app…");
  };

  return (
    <footer className="mt-16 border-t border-neutral-800 bg-neutral-950 text-neutral-300">
      <div className="mx-auto max-w-7xl px-6 py-12 lg:px-8">
        <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-[1.3fr_1fr_1fr_1.2fr]">
          <div>
            <Link to="/" className="flex items-center gap-2.5 text-2xl font-black tracking-tight text-white group">
              <div className="w-8 h-8 rounded-lg bg-red-600 flex items-center justify-center flex-shrink-0 shadow-md group-hover:scale-105 transition-transform">
                <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" aria-hidden="true">
                  <path
                    d="M3.5 7.5C3.5 6.67 4.17 6 5 6H19C19.83 6 20.5 6.67 20.5 7.5V9.6C19.4 9.6 18.5 10.5 18.5 12C18.5 13.5 19.4 14.4 20.5 14.4V16.5C20.5 17.33 19.83 18 19 18H5C4.17 18 3.5 17.33 3.5 16.5V14.4C4.6 14.4 5.5 13.5 5.5 12C5.5 10.5 4.6 9.6 3.5 9.6V7.5Z"
                    fill="white"
                  />
                  <circle cx="12" cy="10" r="0.9" fill="#dc2626" />
                  <circle cx="12" cy="14" r="0.9" fill="#dc2626" />
                </svg>
              </div>
              <span>Grab<span className="text-red-500">My</span>Seat</span>
            </Link>
            <p className="mt-4 max-w-xs text-sm leading-6 text-neutral-400">
              Find your next big-screen moment, choose your seats, and keep every ticket in one place.
            </p>
            <div className="mt-6 flex gap-3" aria-label="Social media">
              {[
                ["Facebook", "https://www.facebook.com/", FaFacebook],
                ["Instagram", "https://www.instagram.com/", FaInstagram],
                ["YouTube", "https://www.youtube.com/", FaYoutube],
                ["X", "https://x.com/", FaXTwitter],
                ["LinkedIn", "https://www.linkedin.com/", FaLinkedin],
              ].map(([label, href, Icon]) => (
                <a
                  key={label}
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={label}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-neutral-700 text-neutral-400 transition hover:border-red-500 hover:text-red-400"
                >
                  <Icon aria-hidden="true" />
                </a>
              ))}
            </div>
          </div>

          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-white">Explore</h2>
            <nav className="mt-4 grid gap-3 text-sm">
              <Link className="hover:text-red-400" to="/">Browse Movies</Link>
              <Link className="hover:text-red-400" to="/bookings">My Bookings</Link>
              <Link className="hover:text-red-400" to="/">Now Showing</Link>
              <a className="hover:text-red-400" href="mailto:support@grabmyseat.example">Contact Support</a>
            </nav>
          </div>

          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-white">Policies & help</h2>
            <nav className="mt-4 grid gap-3 text-sm">
              <Link className="hover:text-red-400" to="/legal/privacy">Privacy Policy</Link>
              <Link className="hover:text-red-400" to="/legal/terms">Terms of Service</Link>
              <a className="hover:text-red-400" href="tel:+918000000000">Call support</a>
              <a className="hover:text-red-400" href="mailto:support@grabmyseat.example">Booking help</a>
            </nav>
          </div>

          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-white">Need a hand?</h2>
            <p className="mt-4 text-sm leading-6 text-neutral-400">
              Tell us where to send help and your email app will open with a ready-to-send support request.
            </p>
            <form className="mt-4 flex gap-2" onSubmit={handleSupportRequest}>
              <label className="sr-only" htmlFor="support-email">Email address</label>
              <input
                id="support-email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                className="min-w-0 flex-1 rounded border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-white outline-none focus:border-red-500"
              />
              <button className="rounded bg-red-600 px-3 py-2 text-sm font-semibold text-white transition hover:bg-red-500" type="submit">
                Help me
              </button>
            </form>
            {message && <p className="mt-2 text-xs text-neutral-400" role="status">{message}</p>}
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-3 border-t border-neutral-800 pt-5 text-xs text-neutral-500 sm:flex-row sm:items-center sm:justify-between">
          <span>© {new Date().getFullYear()} GrabMySeat. All rights reserved.</span>
          <span>Secure booking · Live seat availability · Human support</span>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
