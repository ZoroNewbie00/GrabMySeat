import { request } from "../lib/http/client";

export const devService = {
  getSQLLogs: (limit = 50) => request(`/dev/sql-log?limit=${limit}`),
  getGrants: () => request("/dev/grants"),
  runConcurrencyTest: (n = 20) => request(`/dev/concurrency-test?n=${n}`, { method: "POST" }),
  getDailySummaries: () => request("/admin/analytics/daily-summary"),
  refreshDailySummary: () => request("/admin/analytics/daily-summary/refresh", { method: "POST" }),
  verifyAuditChain: () => request("/admin/audit/verify"),
  triggerReminders: () => request("/admin/reminders/send", { method: "POST" }),
  blockSeat: (showId, seatId, reason = "Damaged / Maintenance") =>
    request(`/admin/shows/${showId}/seats/${seatId}/block`, { method: "POST", body: { reason } }),
  unblockSeat: (showId, seatId) =>
    request(`/admin/shows/${showId}/seats/${seatId}/block`, { method: "DELETE" }),
  setupTOTP: () => request("/auth/totp/setup", { method: "POST" }),
  enableTOTP: (code, secret) => request("/auth/totp/enable", { method: "POST", body: { code, secret } }),
  disableTOTP: () => request("/auth/totp/disable", { method: "POST" }),
  listSessions: () => request("/auth/sessions"),
  revokeSession: (familyId) => request(`/auth/sessions/${familyId}`, { method: "DELETE" }),
  revokeAllSessions: () => request("/auth/sessions", { method: "DELETE" }),
  simulatePaymentWebhook: (payload) => request("/payments/webhook", { method: "POST", body: payload }),
};
