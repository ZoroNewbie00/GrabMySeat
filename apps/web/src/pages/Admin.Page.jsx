import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import Navbar from "../components/Navbar/Navbar.Component";
import Footer from "../components/Footer/Footer.Component";
import Loader from "../components/Loader/Loader";
import * as adminService from "../services/adminService";
import { devService } from "../services/devService";
import { useAuth } from "../context/Auth.context";
import { describeApiError } from "../lib/http/errors";

const AdminPage = () => {
  const { isAdmin, loading: authLoading } = useAuth();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState("scan");
  const [ticketCode, setTicketCode] = useState("");
  const [scanResult, setScanResult] = useState(null);
  const [isScanning, setIsScanning] = useState(false);

  // Integrity data
  const [integrityData, setIntegrityData] = useState(null);
  const [integrityLoading, setIntegrityLoading] = useState(false);

  // Revenue data
  const [theatreRevenue, setTheatreRevenue] = useState([]);
  const [revenueLoading, setRevenueLoading] = useState(false);

  // Audit data
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditLoading, setAuditLoading] = useState(false);

  // Catalogue data
  const [moviesList, setMoviesList] = useState([]);
  const [theatresList, setTheatresList] = useState([]);
  const [showsList, setShowsList] = useState([]);
  const [couponsList, setCouponsList] = useState([]);
  const [foodList, setFoodList] = useState([]);
  const [crudLoading, setCrudLoading] = useState(false);
  const [crudSuccess, setCrudSuccess] = useState(null);

  // Advanced features state
  const [summaryList, setSummaryList] = useState([]);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [chainVerifyResult, setChainVerifyResult] = useState(null);
  const [chainLoading, setChainLoading] = useState(false);
  const [totpSetup, setTotpSetup] = useState(null);
  const [totpInputCode, setTotpInputCode] = useState("");
  const [totpMessage, setTotpMessage] = useState(null);
  const [blockSeatForm, setBlockSeatForm] = useState({ show_id: 1, seat_id: 1, reason: "Damaged / Maintenance" });
  const [sessionsList, setSessionsList] = useState([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [remindersMessage, setRemindersMessage] = useState(null);

  // Forms
  const [movieForm, setMovieForm] = useState({ title: "", runtime: 120, overview: "" });
  const [theatreForm, setTheatreForm] = useState({ name: "", city_id: 1, address: "" });
  const [showForm, setShowForm] = useState({
    movie_id: 1,
    screen_id: 1,
    show_datetime: new Date(Date.now() + 86400000).toISOString().slice(0, 16),
    duration_min: 120,
    base_price: "250.00",
  });
  const [couponForm, setCouponForm] = useState({
    code: "",
    discount_type: "FLAT",
    discount_value: "50.00",
    min_amount: "200.00",
    max_uses: 100,
    valid_from: new Date().toISOString().slice(0, 16),
    valid_to: new Date(Date.now() + 86400000 * 30).toISOString().slice(0, 16),
  });
  const [foodForm, setFoodForm] = useState({
    name: "",
    category: "SNACK",
    price: "150.00",
    is_veg: true,
  });

  useEffect(() => {
    if (!authLoading && !isAdmin) {
      navigate("/");
    }
  }, [isAdmin, authLoading, navigate]);

  const handleScanTicket = async (e) => {
    e.preventDefault();
    if (!ticketCode.trim() || isScanning) return;
    setIsScanning(true);
    setScanResult(null);

    try {
      const res = await adminService.scanTicket(ticketCode.trim());
      setScanResult({
        success: res.valid !== false,
        message: res.message || "Ticket verified successfully.",
        detail: res,
      });
    } catch (err) {
      const desc = describeApiError(err);
      setScanResult({
        success: false,
        message: desc.message || "Invalid ticket or ticket already scanned.",
      });
    } finally {
      setIsScanning(false);
    }
  };

  const handleCheckIntegrity = async () => {
    setIntegrityLoading(true);
    try {
      const violations = await adminService.checkIntegrity();
      setIntegrityData(violations);
    } catch (err) {
      const desc = describeApiError(err);
      alert(desc.message);
    } finally {
      setIntegrityLoading(false);
    }
  };

  const handleLoadRevenue = async () => {
    setRevenueLoading(true);
    try {
      const data = await adminService.getTheatreRevenue();
      setTheatreRevenue(data);
    } catch (err) {
      const desc = describeApiError(err);
      alert(desc.message);
    } finally {
      setRevenueLoading(false);
    }
  };

  const handleLoadAudit = async () => {
    setAuditLoading(true);
    try {
      const logs = await adminService.getAuditLog();
      setAuditLogs(logs);
    } catch (err) {
      const desc = describeApiError(err);
      alert(desc.message);
    } finally {
      setAuditLoading(false);
    }
  };

  // CRUD Loaders
  const loadMovies = async () => {
    setCrudLoading(true);
    try {
      const res = await adminService.listAdminMovies();
      setMoviesList(res);
    } catch (err) {
      alert(describeApiError(err).message);
    } finally {
      setCrudLoading(false);
    }
  };

  const loadTheatres = async () => {
    setCrudLoading(true);
    try {
      const res = await adminService.listAdminTheatres();
      setTheatresList(res);
    } catch (err) {
      alert(describeApiError(err).message);
    } finally {
      setCrudLoading(false);
    }
  };

  const loadShows = async () => {
    setCrudLoading(true);
    try {
      const res = await adminService.listAdminShows();
      setShowsList(res);
    } catch (err) {
      alert(describeApiError(err).message);
    } finally {
      setCrudLoading(false);
    }
  };

  const loadCoupons = async () => {
    setCrudLoading(true);
    try {
      const res = await adminService.listAdminCoupons();
      setCouponsList(res);
    } catch (err) {
      alert(describeApiError(err).message);
    } finally {
      setCrudLoading(false);
    }
  };

  const loadFood = async () => {
    setCrudLoading(true);
    try {
      const res = await adminService.listAdminFood();
      setFoodList(res);
    } catch (err) {
      alert(describeApiError(err).message);
    } finally {
      setCrudLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === "revenue" && theatreRevenue.length === 0) handleLoadRevenue();
    if (activeTab === "integrity" && !integrityData) handleCheckIntegrity();
    if (activeTab === "audit" && auditLogs.length === 0) handleLoadAudit();
    if (activeTab === "movies") loadMovies();
    if (activeTab === "theatres") loadTheatres();
    if (activeTab === "shows") loadShows();
    if (activeTab === "coupons") loadCoupons();
    if (activeTab === "food") loadFood();
    if (activeTab === "summary" && summaryList.length === 0) handleLoadSummaries();
    if (activeTab === "security" && sessionsList.length === 0) handleLoadSessions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  const handleLoadSummaries = async () => {
    setSummaryLoading(true);
    try {
      const data = await devService.getDailySummaries();
      setSummaryList(data.summaries || []);
    } catch {
      setSummaryList([]);
    } finally {
      setSummaryLoading(false);
    }
  };

  const handleRefreshSummary = async () => {
    setSummaryLoading(true);
    try {
      await devService.refreshDailySummary();
      setCrudSuccess("Materialized daily theatre summary refreshed via stored procedure.");
      handleLoadSummaries();
    } catch (err) {
      alert("Failed to refresh summary: " + (err?.response?.data?.error || err.message));
      setSummaryLoading(false);
    }
  };

  const handleVerifyChain = async () => {
    setChainLoading(true);
    try {
      const data = await devService.verifyAuditChain();
      setChainVerifyResult(data);
    } catch (err) {
      alert("Chain verify error: " + (err?.response?.data?.error || err.message));
    } finally {
      setChainLoading(false);
    }
  };

  const handleTriggerReminders = async () => {
    try {
      const res = await devService.triggerReminders();
      setRemindersMessage(res.message);
    } catch (err) {
      alert("Failed to trigger reminders: " + (err?.response?.data?.error || err.message));
    }
  };

  const handleBlockSeat = async (e) => {
    e.preventDefault();
    try {
      await devService.blockSeat(blockSeatForm.show_id, blockSeatForm.seat_id, blockSeatForm.reason);
      setCrudSuccess(`Seat #${blockSeatForm.seat_id} successfully marked BLOCKED for maintenance.`);
    } catch (err) {
      alert("Failed to block seat: " + (err?.response?.data?.error || err.message));
    }
  };

  const handleUnblockSeat = async (showId, seatId) => {
    try {
      await devService.unblockSeat(showId, seatId);
      setCrudSuccess(`Seat #${seatId} restored to AVAILABLE status.`);
    } catch (err) {
      alert("Failed to unblock seat: " + (err?.response?.data?.error || err.message));
    }
  };

  const handleSetupTOTP = async () => {
    try {
      const res = await devService.setupTOTP();
      setTotpSetup(res);
      setTotpMessage(null);
    } catch (err) {
      alert("TOTP setup error: " + (err?.response?.data?.error || err.message));
    }
  };

  const handleEnableTOTP = async (e) => {
    e.preventDefault();
    if (!totpSetup?.secret || !totpInputCode) return;
    try {
      const res = await devService.enableTOTP(totpInputCode, totpSetup.secret);
      setTotpMessage(res.message || "2FA successfully enabled!");
      setTotpSetup(null);
      setTotpInputCode("");
    } catch (err) {
      alert("Code verification failed: " + (err?.response?.data?.error || err.message));
    }
  };

  const handleDisableTOTP = async () => {
    try {
      await devService.disableTOTP();
      setTotpMessage("Two-factor authentication disabled.");
    } catch (err) {
      alert("Disable TOTP error: " + (err?.response?.data?.error || err.message));
    }
  };

  const handleLoadSessions = async () => {
    setSessionsLoading(true);
    try {
      const data = await devService.listSessions();
      setSessionsList(data.sessions || []);
    } catch {
      setSessionsList([]);
    } finally {
      setSessionsLoading(false);
    }
  };

  const handleRevokeSession = async (familyId) => {
    try {
      await devService.revokeSession(familyId);
      setCrudSuccess("Session family revoked.");
      handleLoadSessions();
    } catch (err) {
      alert("Revoke session error: " + (err?.response?.data?.error || err.message));
    }
  };

  const handleRevokeAllSessions = async () => {
    try {
      await devService.revokeAllSessions();
      setCrudSuccess("All other active sessions revoked.");
      handleLoadSessions();
    } catch (err) {
      alert("Revoke all error: " + (err?.response?.data?.error || err.message));
    }
  };

  // CRUD actions
  const handleCreateMovie = async (e) => {
    e.preventDefault();
    try {
      await adminService.createAdminMovie({
        title: movieForm.title,
        runtime: Number(movieForm.runtime),
        overview: movieForm.overview || undefined,
      });
      setCrudSuccess("Movie created successfully!");
      setMovieForm({ title: "", runtime: 120, overview: "" });
      loadMovies();
    } catch (err) {
      alert(describeApiError(err).message);
    }
  };

  const handleRetireMovie = async (id) => {
    if (!window.confirm("Retire this movie?")) return;
    try {
      await adminService.retireAdminMovie(id);
      loadMovies();
    } catch (err) {
      alert(describeApiError(err).message);
    }
  };

  const handleCreateTheatre = async (e) => {
    e.preventDefault();
    try {
      await adminService.createAdminTheatre({
        name: theatreForm.name,
        city_id: Number(theatreForm.city_id),
        address: theatreForm.address || undefined,
      });
      setCrudSuccess("Theatre created successfully!");
      setTheatreForm({ name: "", city_id: 1, address: "" });
      loadTheatres();
    } catch (err) {
      alert(describeApiError(err).message);
    }
  };

  const handleRetireTheatre = async (id) => {
    if (!window.confirm("Retire this theatre?")) return;
    try {
      await adminService.retireAdminTheatre(id);
      loadTheatres();
    } catch (err) {
      alert(describeApiError(err).message);
    }
  };

  const handleCreateShow = async (e) => {
    e.preventDefault();
    try {
      await adminService.createAdminShow({
        movie_id: Number(showForm.movie_id),
        screen_id: Number(showForm.screen_id),
        show_datetime: new Date(showForm.show_datetime).toISOString(),
        duration_min: Number(showForm.duration_min),
        base_price: showForm.base_price,
      });
      setCrudSuccess("Show scheduled successfully!");
      loadShows();
    } catch (err) {
      alert(describeApiError(err).message);
    }
  };

  const handleCancelShow = async (id) => {
    if (!window.confirm("Cancel this show?")) return;
    try {
      await adminService.cancelAdminShow(id, "Cancelled by Admin");
      loadShows();
    } catch (err) {
      alert(describeApiError(err).message);
    }
  };

  const handleCreateCoupon = async (e) => {
    e.preventDefault();
    try {
      await adminService.createAdminCoupon({
        code: couponForm.code.toUpperCase().trim(),
        discount_type: couponForm.discount_type,
        discount_value: couponForm.discount_value,
        min_amount: couponForm.min_amount,
        max_uses: Number(couponForm.max_uses),
        valid_from: new Date(couponForm.valid_from).toISOString(),
        valid_to: new Date(couponForm.valid_to).toISOString(),
      });
      setCrudSuccess("Coupon created successfully!");
      loadCoupons();
    } catch (err) {
      alert(describeApiError(err).message);
    }
  };

  const handleRetireCoupon = async (id) => {
    if (!window.confirm("Retire this coupon?")) return;
    try {
      await adminService.retireAdminCoupon(id);
      loadCoupons();
    } catch (err) {
      alert(describeApiError(err).message);
    }
  };

  const handleCreateFood = async (e) => {
    e.preventDefault();
    try {
      await adminService.createAdminFood({
        name: foodForm.name,
        category: foodForm.category,
        price: foodForm.price,
        is_veg: foodForm.is_veg,
        available: true,
      });
      setCrudSuccess("Food item added successfully!");
      loadFood();
    } catch (err) {
      alert(describeApiError(err).message);
    }
  };

  const handleRetireFood = async (id) => {
    if (!window.confirm("Retire this food item?")) return;
    try {
      await adminService.retireAdminFood(id);
      loadFood();
    } catch (err) {
      alert(describeApiError(err).message);
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-neutral-950 flex items-center justify-center">
        <Loader />
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-neutral-950 text-white flex flex-col">
        <Navbar />
        <div className="flex-1 flex items-center justify-center p-6 text-center">
          <div className="bg-neutral-900 border border-neutral-800 p-8 rounded-xl max-w-md space-y-4">
            <h2 className="text-xl font-bold text-red-500">Access Denied</h2>
            <p className="text-sm text-neutral-400">
              You must be logged in as an administrator to access the admin portal.
            </p>
          </div>
        </div>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-neutral-950 text-white flex flex-col">
      <Navbar />

      <main className="flex-1 container mx-auto px-4 md:px-8 py-10 max-w-5xl">
        <div className="mb-8 border-b border-neutral-800 pb-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-black tracking-tight">Admin Console</h1>
            <p className="text-sm text-neutral-400">
              Cinema catalogue management, ticket verification, and system audits
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: "scan", label: "Scanner" },
              { id: "movies", label: "Movies" },
              { id: "theatres", label: "Theatres" },
              { id: "shows", label: "Shows" },
              { id: "coupons", label: "Coupons" },
              { id: "food", label: "Food" },
              { id: "integrity", label: "Integrity" },
              { id: "revenue", label: "Revenue" },
              { id: "summary", label: "Summaries" },
              { id: "audit", label: "Audit" },
              { id: "security", label: "Security & 2FA" },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => {
                  setActiveTab(tab.id);
                  setCrudSuccess(null);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  activeTab === tab.id
                    ? "bg-red-600 text-white"
                    : "bg-neutral-900 text-neutral-400 hover:text-white border border-neutral-800"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {crudSuccess && (
          <div className="mb-6 bg-green-950/80 border border-green-800 text-green-300 px-4 py-2 rounded-lg text-xs flex justify-between items-center">
            <span>{crudSuccess}</span>
            <button onClick={() => setCrudSuccess(null)} className="text-green-500 font-bold">
              ✕
            </button>
          </div>
        )}

        {/* Tab 1: Ticket Scanner */}
        {activeTab === "scan" && (
          <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-6 max-w-xl mx-auto space-y-6">
            <div>
              <h2 className="text-lg font-bold">Cinema Entrance Ticket Scanner</h2>
              <p className="text-xs text-neutral-400">
                Scan or enter the 32-character hexadecimal ticket code to admit attendees.
              </p>
            </div>

            <form onSubmit={handleScanTicket} className="space-y-4">
              <div>
                <label className="block text-xs uppercase font-semibold text-neutral-400 mb-1">
                  Ticket Code
                </label>
                <input
                  type="text"
                  maxLength={32}
                  required
                  value={ticketCode}
                  onChange={(e) => setTicketCode(e.target.value.toLowerCase())}
                  placeholder="e.g. 0123456789abcdef0123456789abcdef"
                  className="w-full bg-neutral-800 border border-neutral-700 rounded-lg p-3 text-sm font-mono text-white placeholder-neutral-500 focus:outline-none focus:border-red-500"
                />
              </div>

              <button
                type="submit"
                disabled={isScanning}
                className="w-full py-2.5 bg-red-600 hover:bg-red-700 text-white font-semibold rounded-lg text-sm transition disabled:opacity-50"
              >
                {isScanning ? "Verifying…" : "Scan & Verify Ticket"}
              </button>
            </form>

            {scanResult && (
              <div
                className={`p-4 rounded-lg border text-sm font-medium ${
                  scanResult.success
                    ? "bg-green-950/80 border-green-800 text-green-300"
                    : "bg-red-950/80 border-red-800 text-red-300"
                }`}
              >
                <div className="font-bold text-base mb-1">
                  {scanResult.success ? "✓ Ticket Valid" : "✕ Ticket Invalid / Used"}
                </div>
                <p className="text-xs">{scanResult.message}</p>
              </div>
            )}
          </div>
        )}

        {/* Tab: Movies CRUD */}
        {activeTab === "movies" && (
          <div className="space-y-6">
            <form onSubmit={handleCreateMovie} className="bg-neutral-900 border border-neutral-800 p-5 rounded-xl space-y-4">
              <h3 className="font-bold text-sm text-neutral-200">Add New Movie</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Title"
                  value={movieForm.title}
                  onChange={(e) => setMovieForm({ ...movieForm, title: e.target.value })}
                  className="bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white"
                />
                <input
                  type="number"
                  required
                  placeholder="Runtime (min)"
                  value={movieForm.runtime}
                  onChange={(e) => setMovieForm({ ...movieForm, runtime: e.target.value })}
                  className="bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white"
                />
                <input
                  type="text"
                  placeholder="Overview (optional)"
                  value={movieForm.overview}
                  onChange={(e) => setMovieForm({ ...movieForm, overview: e.target.value })}
                  className="bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white"
                />
              </div>
              <button type="submit" className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-semibold">
                Create Movie
              </button>
            </form>

            <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-5">
              <h3 className="font-bold text-sm text-neutral-200 mb-3">Catalogue Movies</h3>
              {crudLoading ? <Loader /> : (
                <div className="divide-y divide-neutral-800">
                  {moviesList.map((m) => (
                    <div key={m.movie_id} className="py-2.5 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-bold text-white mr-2">{m.title}</span>
                        <span className="text-neutral-400">({m.runtime} min)</span>
                      </div>
                      <button
                        onClick={() => handleRetireMovie(m.movie_id)}
                        className="px-2.5 py-1 bg-red-950 hover:bg-red-900 text-red-300 rounded border border-red-800"
                      >
                        Retire
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab: Theatres CRUD */}
        {activeTab === "theatres" && (
          <div className="space-y-6">
            <form onSubmit={handleCreateTheatre} className="bg-neutral-900 border border-neutral-800 p-5 rounded-xl space-y-4">
              <h3 className="font-bold text-sm text-neutral-200">Add New Theatre</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Theatre Name"
                  value={theatreForm.name}
                  onChange={(e) => setTheatreForm({ ...theatreForm, name: e.target.value })}
                  className="bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white"
                />
                <input
                  type="number"
                  required
                  placeholder="City ID (1 = Mumbai)"
                  value={theatreForm.city_id}
                  onChange={(e) => setTheatreForm({ ...theatreForm, city_id: e.target.value })}
                  className="bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white"
                />
                <input
                  type="text"
                  placeholder="Address"
                  value={theatreForm.address}
                  onChange={(e) => setTheatreForm({ ...theatreForm, address: e.target.value })}
                  className="bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white"
                />
              </div>
              <button type="submit" className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-semibold">
                Create Theatre
              </button>
            </form>

            <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-5">
              <h3 className="font-bold text-sm text-neutral-200 mb-3">Cinema Theatres</h3>
              {crudLoading ? <Loader /> : (
                <div className="divide-y divide-neutral-800">
                  {theatresList.map((t) => (
                    <div key={t.theatre_id} className="py-2.5 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-bold text-white mr-2">{t.name}</span>
                        <span className="text-neutral-400">{t.address || "City #" + t.city_id}</span>
                      </div>
                      <button
                        onClick={() => handleRetireTheatre(t.theatre_id)}
                        className="px-2.5 py-1 bg-red-950 hover:bg-red-900 text-red-300 rounded border border-red-800"
                      >
                        Retire
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab: Shows CRUD */}
        {activeTab === "shows" && (
          <div className="space-y-6">
            <form onSubmit={handleCreateShow} className="bg-neutral-900 border border-neutral-800 p-5 rounded-xl space-y-4">
              <h3 className="font-bold text-sm text-neutral-200">Schedule Show</h3>
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                <input
                  type="number"
                  required
                  placeholder="Movie ID"
                  value={showForm.movie_id}
                  onChange={(e) => setShowForm({ ...showForm, movie_id: e.target.value })}
                  className="bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white"
                />
                <input
                  type="number"
                  required
                  placeholder="Screen ID"
                  value={showForm.screen_id}
                  onChange={(e) => setShowForm({ ...showForm, screen_id: e.target.value })}
                  className="bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white"
                />
                <input
                  type="datetime-local"
                  required
                  value={showForm.show_datetime}
                  onChange={(e) => setShowForm({ ...showForm, show_datetime: e.target.value })}
                  className="bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white"
                />
                <input
                  type="number"
                  required
                  placeholder="Duration (min)"
                  value={showForm.duration_min}
                  onChange={(e) => setShowForm({ ...showForm, duration_min: e.target.value })}
                  className="bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white"
                />
                <input
                  type="text"
                  required
                  placeholder="Base Price (₹)"
                  value={showForm.base_price}
                  onChange={(e) => setShowForm({ ...showForm, base_price: e.target.value })}
                  className="bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white"
                />
              </div>
              <button type="submit" className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-semibold">
                Schedule Show
              </button>
            </form>

            <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-5">
              <h3 className="font-bold text-sm text-neutral-200 mb-3">Scheduled Shows</h3>
              {crudLoading ? <Loader /> : (
                <div className="divide-y divide-neutral-800">
                  {showsList.map((s) => (
                    <div key={s.show_id} className="py-2.5 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-bold text-white mr-2">Show #{s.show_id}</span>
                        <span className="text-neutral-400">
                          {new Date(s.show_datetime).toLocaleString()} • Screen #{s.screen_id} • ₹{s.base_price}
                        </span>
                      </div>
                      <button
                        onClick={() => handleCancelShow(s.show_id)}
                        className="px-2.5 py-1 bg-red-950 hover:bg-red-900 text-red-300 rounded border border-red-800"
                      >
                        Cancel
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Seat Maintenance / Damage Blocking (Idea 7) */}
            <form onSubmit={handleBlockSeat} className="bg-neutral-900 border border-neutral-800 p-5 rounded-xl space-y-4">
              <h3 className="font-bold text-sm text-neutral-200">Seat Maintenance / Damage Blocking (Idea 7)</h3>
              <p className="text-xs text-neutral-400">Mark a physical seat as BLOCKED so it cannot be locked or purchased by customers.</p>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <input
                  type="number"
                  required
                  placeholder="Show ID"
                  value={blockSeatForm.show_id}
                  onChange={(e) => setBlockSeatForm({ ...blockSeatForm, show_id: Number(e.target.value) })}
                  className="bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white"
                />
                <input
                  type="number"
                  required
                  placeholder="Seat ID"
                  value={blockSeatForm.seat_id}
                  onChange={(e) => setBlockSeatForm({ ...blockSeatForm, seat_id: Number(e.target.value) })}
                  className="bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white"
                />
                <input
                  type="text"
                  placeholder="Reason (optional)"
                  value={blockSeatForm.reason}
                  onChange={(e) => setBlockSeatForm({ ...blockSeatForm, reason: e.target.value })}
                  className="bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white"
                />
                <div className="flex gap-2">
                  <button type="submit" className="flex-1 px-3 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-xs font-semibold">
                    Block Seat
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUnblockSeat(blockSeatForm.show_id, blockSeatForm.seat_id)}
                    className="flex-1 px-3 py-2 bg-neutral-800 hover:bg-neutral-700 text-white rounded-lg text-xs font-semibold"
                  >
                    Unblock
                  </button>
                </div>
              </div>
            </form>
          </div>
        )}

        {/* Tab: Coupons CRUD */}
        {activeTab === "coupons" && (
          <div className="space-y-6">
            <form onSubmit={handleCreateCoupon} className="bg-neutral-900 border border-neutral-800 p-5 rounded-xl space-y-4">
              <h3 className="font-bold text-sm text-neutral-200">Create Promotion Coupon</h3>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Coupon Code"
                  value={couponForm.code}
                  onChange={(e) => setCouponForm({ ...couponForm, code: e.target.value.toUpperCase() })}
                  className="bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white uppercase"
                />
                <select
                  value={couponForm.discount_type}
                  onChange={(e) => setCouponForm({ ...couponForm, discount_type: e.target.value })}
                  className="bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white"
                >
                  <option value="FLAT">FLAT (₹)</option>
                  <option value="PERCENT">PERCENT (%)</option>
                </select>
                <input
                  type="text"
                  required
                  placeholder="Discount Value"
                  value={couponForm.discount_value}
                  onChange={(e) => setCouponForm({ ...couponForm, discount_value: e.target.value })}
                  className="bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white"
                />
                <input
                  type="number"
                  required
                  placeholder="Max Uses"
                  value={couponForm.max_uses}
                  onChange={(e) => setCouponForm({ ...couponForm, max_uses: e.target.value })}
                  className="bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white"
                />
              </div>
              <button type="submit" className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-semibold">
                Create Coupon
              </button>
            </form>

            <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-5">
              <h3 className="font-bold text-sm text-neutral-200 mb-3">Coupons</h3>
              {crudLoading ? <Loader /> : (
                <div className="divide-y divide-neutral-800">
                  {couponsList.map((c) => (
                    <div key={c.coupon_id} className="py-2.5 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-bold text-amber-400 mr-2">{c.code}</span>
                        <span className="text-neutral-400">
                          {c.discount_type === "FLAT" ? `₹${c.discount_value} off` : `${c.discount_value}% off`} • {c.used_count || 0}/{c.max_uses} used
                        </span>
                      </div>
                      <button
                        onClick={() => handleRetireCoupon(c.coupon_id)}
                        className="px-2.5 py-1 bg-red-950 hover:bg-red-900 text-red-300 rounded border border-red-800"
                      >
                        Retire
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab: Food CRUD */}
        {activeTab === "food" && (
          <div className="space-y-6">
            <form onSubmit={handleCreateFood} className="bg-neutral-900 border border-neutral-800 p-5 rounded-xl space-y-4">
              <h3 className="font-bold text-sm text-neutral-200">Add Concession Item</h3>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Item Name"
                  value={foodForm.name}
                  onChange={(e) => setFoodForm({ ...foodForm, name: e.target.value })}
                  className="bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white"
                />
                <select
                  value={foodForm.category}
                  onChange={(e) => setFoodForm({ ...foodForm, category: e.target.value })}
                  className="bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white"
                >
                  <option value="SNACK">SNACK</option>
                  <option value="BEVERAGE">BEVERAGE</option>
                  <option value="COMBO">COMBO</option>
                </select>
                <input
                  type="text"
                  required
                  placeholder="Price (₹)"
                  value={foodForm.price}
                  onChange={(e) => setFoodForm({ ...foodForm, price: e.target.value })}
                  className="bg-neutral-800 border border-neutral-700 rounded-lg px-3 py-2 text-xs text-white"
                />
                <label className="flex items-center gap-2 text-xs text-neutral-300">
                  <input
                    type="checkbox"
                    checked={foodForm.is_veg}
                    onChange={(e) => setFoodForm({ ...foodForm, is_veg: e.target.checked })}
                  />
                  Vegetarian
                </label>
              </div>
              <button type="submit" className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg text-xs font-semibold">
                Add Concession
              </button>
            </form>

            <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-5">
              <h3 className="font-bold text-sm text-neutral-200 mb-3">Food & Beverage Menu</h3>
              {crudLoading ? <Loader /> : (
                <div className="divide-y divide-neutral-800">
                  {foodList.map((f) => (
                    <div key={f.item_id} className="py-2.5 flex items-center justify-between text-xs">
                      <div>
                        <span className="font-bold text-white mr-2">{f.name}</span>
                        <span className="text-neutral-400">({f.category}) • ₹{f.price}</span>
                      </div>
                      <button
                        onClick={() => handleRetireFood(f.item_id)}
                        className="px-2.5 py-1 bg-red-950 hover:bg-red-900 text-red-300 rounded border border-red-800"
                      >
                        Retire
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab: Integrity Check */}
        {activeTab === "integrity" && (
          <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold">Database Integrity Verification</h2>
                <p className="text-xs text-neutral-400">
                  Executes sp_check_integrity to verify constraints, overbooking, and ledger invariants.
                </p>
              </div>
              <button
                onClick={handleCheckIntegrity}
                disabled={integrityLoading}
                className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-xs font-semibold rounded-lg transition"
              >
                {integrityLoading ? "Checking…" : "Run Integrity Check"}
              </button>
            </div>

            {integrityLoading ? (
              <div className="py-12 flex justify-center">
                <Loader />
              </div>
            ) : integrityData && integrityData.length === 0 ? (
              <div className="bg-green-950/60 border border-green-800 p-6 rounded-xl text-center space-y-1">
                <div className="text-green-400 font-bold text-lg">✓ Database Integrity Clean</div>
                <p className="text-xs text-neutral-400">
                  Zero integrity violations detected. All booking sums, seats, and constraints are consistent.
                </p>
              </div>
            ) : integrityData ? (
              <div className="space-y-2">
                <div className="text-red-400 font-bold text-sm">
                  {integrityData.length} Violation(s) Detected:
                </div>
                {integrityData.map((v, i) => (
                  <div
                    key={i}
                    className="bg-red-950/40 border border-red-800 p-3 rounded-lg text-xs font-mono text-red-300 flex justify-between"
                  >
                    <span>Subject #{v.subject_id}</span>
                    <span>{v.problem}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        )}

        {/* Tab: Revenue Reports */}
        {activeTab === "revenue" && (
          <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold">Theatre Revenue Report</h2>
                <p className="text-xs text-neutral-400">Aggregated revenue per theatre location.</p>
              </div>
              <button
                onClick={handleLoadRevenue}
                disabled={revenueLoading}
                className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-xs font-semibold rounded-lg transition"
              >
                {revenueLoading ? "Loading…" : "Refresh"}
              </button>
            </div>

            {revenueLoading ? (
              <div className="py-12 flex justify-center">
                <Loader />
              </div>
            ) : theatreRevenue.length === 0 ? (
              <p className="text-sm text-neutral-400 text-center py-8">
                No revenue records available yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-neutral-800 text-neutral-400 uppercase font-semibold">
                    <tr>
                      <th className="p-3">Theatre</th>
                      <th className="p-3">City</th>
                      <th className="p-3">Total Revenue</th>
                      <th className="p-3">Total Tickets</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-800 font-mono">
                    {theatreRevenue.map((row, i) => (
                      <tr key={i} className="hover:bg-neutral-850">
                        <td className="p-3 font-sans font-medium text-white">
                          {row.theatre || row.theatre_name}
                        </td>
                        <td className="p-3 font-sans text-neutral-400">{row.city || row.city_name}</td>
                        <td className="p-3 text-green-400 font-bold">₹{row.revenue}</td>
                        <td className="p-3 text-neutral-300">{row.tickets || row.ticket_count || 0}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Tab: Summaries (Materialized) */}
        {activeTab === "summary" && (
          <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold">Materialized Daily Theatre Summaries</h2>
                <p className="text-xs text-neutral-400">
                  Pre-aggregated snapshot tables updated via stored procedure and event scheduler (Idea 15).
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={handleLoadSummaries}
                  disabled={summaryLoading}
                  className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-xs font-semibold rounded-lg transition"
                >
                  {summaryLoading ? "Loading…" : "Refresh List"}
                </button>
                <button
                  onClick={handleRefreshSummary}
                  disabled={summaryLoading}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-lg transition"
                >
                  ⚡ Re-calculate Summary
                </button>
              </div>
            </div>

            {summaryLoading ? (
              <div className="py-12 flex justify-center">
                <Loader />
              </div>
            ) : summaryList.length === 0 ? (
              <div className="bg-neutral-800/40 p-6 rounded-xl text-center space-y-2">
                <p className="text-sm text-neutral-400">No summarized rows present yet.</p>
                <button
                  onClick={handleRefreshSummary}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-semibold"
                >
                  Populate Daily Summaries
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs font-mono">
                  <thead className="bg-neutral-800 text-neutral-400 uppercase font-sans font-semibold">
                    <tr>
                      <th className="p-3">Theatre</th>
                      <th className="p-3">Date</th>
                      <th className="p-3">Shows</th>
                      <th className="p-3">Tickets Sold</th>
                      <th className="p-3">Total Revenue</th>
                      <th className="p-3">Occupancy</th>
                      <th className="p-3">Refreshed At</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-800">
                    {summaryList.map((s, i) => (
                      <tr key={i} className="hover:bg-neutral-850">
                        <td className="p-3 font-sans font-medium text-white">{s.theatre_name}</td>
                        <td className="p-3 text-neutral-300">{s.summary_date}</td>
                        <td className="p-3 text-neutral-300">{s.total_shows}</td>
                        <td className="p-3 text-neutral-300">{s.total_tickets_sold}</td>
                        <td className="p-3 text-green-400 font-bold">₹{s.total_revenue}</td>
                        <td className="p-3 text-amber-400 font-bold">{s.avg_occupancy_pct}%</td>
                        <td className="p-3 text-neutral-500">{new Date(s.last_refreshed_at).toLocaleTimeString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Tab: Audit Logs */}
        {activeTab === "audit" && (
          <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold">System Audit Trail & Cryptographic Chain</h2>
                <p className="text-xs text-neutral-400">
                  Append-only log of state transitions with SHA-256 block hash-chain verification (Idea 21).
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={handleVerifyChain}
                  disabled={chainLoading}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-lg transition"
                >
                  {chainLoading ? "Verifying…" : "🛡️ Verify SHA-256 Chain"}
                </button>
                <button
                  onClick={handleLoadAudit}
                  disabled={auditLoading}
                  className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-xs font-semibold rounded-lg transition"
                >
                  {auditLoading ? "Loading…" : "Refresh"}
                </button>
              </div>
            </div>

            {chainVerifyResult && (
              <div className={`p-4 rounded-xl border text-xs ${chainVerifyResult.chain_valid ? 'bg-emerald-950/70 border-emerald-800 text-emerald-300' : 'bg-red-950/70 border-red-800 text-red-300'}`}>
                <div className="font-bold flex items-center gap-2 text-sm mb-1">
                  <span>{chainVerifyResult.chain_valid ? '✓ Cryptographic Audit Chain Valid' : '⚠ Audit Chain Broken'}</span>
                  <span className="text-[10px] bg-black/40 px-2 py-0.5 rounded font-mono">{chainVerifyResult.algorithm}</span>
                </div>
                <p className="text-neutral-300 text-[11px]">
                  Verified {chainVerifyResult.verified_records} records. Each row hashes the previous row's SHA-256 hash preventing retrospective tampering by anyone.
                </p>
              </div>
            )}

            {auditLoading ? (
              <div className="py-12 flex justify-center">
                <Loader />
              </div>
            ) : auditLogs.length === 0 ? (
              <p className="text-sm text-neutral-400 text-center py-8">
                No audit entries recorded yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs font-mono">
                  <thead className="bg-neutral-800 text-neutral-400 uppercase font-sans font-semibold">
                    <tr>
                      <th className="p-3">Log ID</th>
                      <th className="p-3">Entity</th>
                      <th className="p-3">Subject ID</th>
                      <th className="p-3">Transition</th>
                      <th className="p-3">Actor ID</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-800">
                    {auditLogs.map((log) => (
                      <tr key={log.log_id} className="hover:bg-neutral-850">
                        <td className="p-3 text-neutral-500">#{log.log_id}</td>
                        <td className="p-3 text-neutral-300 font-bold">{log.entity}</td>
                        <td className="p-3 text-neutral-400">#{log.entity_id}</td>
                        <td className="p-3 text-amber-400">
                          {log.old_status} → {log.new_status}
                        </td>
                        <td className="p-3 text-neutral-400">User #{log.changed_by}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Tab: Security & 2FA */}
        {activeTab === "security" && (
          <div className="space-y-6">
            {/* TOTP 2FA Setup */}
            <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-bold">Admin Two-Factor Authentication (TOTP)</h2>
                  <p className="text-xs text-neutral-400">
                    RFC 6238 time-based one-time password protection via Google Authenticator or Apple Keychain (Idea 19).
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={handleSetupTOTP}
                    className="px-3 py-1.5 bg-red-600 hover:bg-red-500 text-white text-xs font-semibold rounded-lg transition"
                  >
                    Setup 2FA
                  </button>
                  <button
                    onClick={handleDisableTOTP}
                    className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-xs font-semibold rounded-lg transition"
                  >
                    Disable 2FA
                  </button>
                </div>
              </div>

              {totpMessage && (
                <div className="bg-blue-950/70 border border-blue-800 text-blue-300 p-3 rounded-lg text-xs font-semibold">
                  {totpMessage}
                </div>
              )}

              {totpSetup && (
                <div className="bg-neutral-950 border border-neutral-800 p-4 rounded-xl space-y-3 max-w-md">
                  <h4 className="text-xs font-bold text-neutral-200">1. Add Secret to Authenticator App</h4>
                  <div className="bg-neutral-900 p-2.5 rounded font-mono text-xs text-amber-400 break-all select-all">
                    Secret: {totpSetup.secret}
                  </div>
                  <div className="text-[11px] text-neutral-400">
                    Or paste this URI in your authenticator:
                    <div className="font-mono text-[10px] text-neutral-500 truncate mt-0.5">{totpSetup.otpauth_uri}</div>
                  </div>

                  <form onSubmit={handleEnableTOTP} className="pt-2 flex gap-2">
                    <input
                      type="text"
                      maxLength={6}
                      placeholder="6-digit code"
                      value={totpInputCode}
                      onChange={(e) => setTotpInputCode(e.target.value)}
                      className="w-32 bg-neutral-900 border border-neutral-700 rounded px-2.5 py-1.5 text-xs text-white font-mono text-center tracking-widest"
                      required
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 bg-green-600 hover:bg-green-500 text-white text-xs font-semibold rounded"
                    >
                      Verify & Activate
                    </button>
                  </form>
                </div>
              )}
            </div>

            {/* Automated Reminders Trigger */}
            <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-6 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-bold">Automated Show Reminders</h2>
                  <p className="text-xs text-neutral-400">
                    Dispatches notification alerts for shows commencing within 2 hours (Idea 17).
                  </p>
                </div>
                <button
                  onClick={handleTriggerReminders}
                  className="px-4 py-2 bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold rounded-lg transition"
                >
                  ⏰ Run 2hr Reminder Scan
                </button>
              </div>
              {remindersMessage && (
                <div className="text-xs text-purple-300 bg-purple-950/60 border border-purple-800 p-2.5 rounded">
                  {remindersMessage}
                </div>
              )}
            </div>

            {/* Active Device Sessions List */}
            <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-bold">Active Device & Login Sessions</h2>
                  <p className="text-xs text-neutral-400">
                    Refresh token family management and session termination (Idea 11).
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={handleLoadSessions}
                    disabled={sessionsLoading}
                    className="px-3 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-xs font-semibold rounded-lg transition"
                  >
                    Refresh
                  </button>
                  <button
                    onClick={handleRevokeAllSessions}
                    className="px-3 py-1.5 bg-red-950 hover:bg-red-900 text-red-300 border border-red-800 text-xs font-semibold rounded-lg transition"
                  >
                    Log Out Everywhere
                  </button>
                </div>
              </div>

              {sessionsLoading ? (
                <div className="py-8 flex justify-center"><Loader /></div>
              ) : sessionsList.length === 0 ? (
                <p className="text-xs text-neutral-400 text-center py-4">No active secondary sessions detected.</p>
              ) : (
                <div className="space-y-2">
                  {sessionsList.map((sess, idx) => (
                    <div key={idx} className="p-3 bg-neutral-800/50 rounded-lg flex items-center justify-between text-xs font-mono">
                      <div>
                        <div className="text-white font-semibold">{sess.user_agent || "Browser Session"}</div>
                        <div className="text-[10px] text-neutral-400">
                          Family: {sess.family_id} • Created: {new Date(sess.created_at).toLocaleString()}
                        </div>
                      </div>
                      <button
                        onClick={() => handleRevokeSession(sess.family_id)}
                        className="px-2.5 py-1 bg-neutral-700 hover:bg-red-900 text-neutral-300 hover:text-white rounded text-[11px]"
                      >
                        Revoke
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
};

export default AdminPage;
