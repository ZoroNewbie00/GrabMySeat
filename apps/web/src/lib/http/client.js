/**
 * HTTP client — the only module that touches fetch.
 *
 * Components and pages never import this; they call services, which call this.
 *
 * Features:
 *   - In-memory access token (never stored in localStorage/sessionStorage)
 *   - credentials: "include" on every request (SameSite=Lax refresh cookie)
 *   - Single-flight 401 → refresh → replay (one shared promise for N concurrent 401s)
 *   - Server clock offset captured from the Date header
 *   - Idempotency-Key forwarding
 *   - AbortSignal support
 *   - Per-request timeout
 *   - Network/timeout/abort distinguished as separate error kinds
 *   - GET retry on 503 (up to 2 retries with backoff)
 *   - No headers or bodies of /auth routes are logged
 *
 * Citations:
 *   backend/internal/auth/jwt.go:Manager.Verify — RS256 Bearer
 *   backend/internal/handlers/auth.go:setRefreshCookie — HttpOnly SameSite=Lax
 *   backend/internal/middleware/security.go:CORS — exposed headers
 *   backend/internal/handlers/checkout.go:IdempotencyHeader — "Idempotency-Key"
 */

import { environment } from "../../config/env";
import { toApiError, ErrorCode } from "./errors";

// ── Token state (module-scoped, never persisted) ───────────────────────────
let accessToken = null;
let serverClockOffsetMs = 0;
let onSessionExpired = null; // set by AuthContext

export function setAccessToken(token) {
  accessToken = token || null;
}

export function getAccessToken() {
  return accessToken;
}

export function getServerClockOffsetMs() {
  return serverClockOffsetMs;
}

/**
 * Register a callback invoked when a refresh attempt fails (session truly expired).
 * AuthContext sets this so the HTTP layer can trigger logout without importing React.
 */
export function setSessionExpiredHandler(handler) {
  onSessionExpired = typeof handler === "function" ? handler : null;
}

// ── Single-flight refresh ──────────────────────────────────────────────────
let refreshPromise = null;

async function attemptRefresh() {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      const res = await fetch(`${environment.apiBase}/auth/refresh`, {
        method: "POST",
        credentials: "include",
        headers: { Accept: "application/json" },
      });
      if (!res.ok) {
        accessToken = null;
        if (onSessionExpired) onSessionExpired();
        return false;
      }
      const body = await res.json();
      accessToken = body.access_token || null;
      captureClockOffset(res);
      return true;
    } catch {
      accessToken = null;
      if (onSessionExpired) onSessionExpired();
      return false;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

// ── Clock offset ───────────────────────────────────────────────────────────
function captureClockOffset(response) {
  const dateStr = response.headers.get("Date");
  if (dateStr) {
    const serverNow = new Date(dateStr).getTime();
    if (!Number.isNaN(serverNow)) {
      serverClockOffsetMs = serverNow - Date.now();
    }
  }
}

// ── Response parsing ───────────────────────────────────────────────────────
async function parseResponse(response) {
  captureClockOffset(response);

  if (response.status === 204) return null;

  const body = await response.json().catch(() => null);

  if (!response.ok) {
    const err = toApiError(response.status, body || {});
    // Carry Retry-After if present
    const retryAfter = response.headers.get("Retry-After");
    if (retryAfter) {
      const secs = parseInt(retryAfter, 10);
      if (!Number.isNaN(secs) && secs > 0) {
        err.retryAfterSec = secs;
      }
    }
    throw err;
  }

  return body;
}

// ── Core request function ──────────────────────────────────────────────────
const DEFAULT_TIMEOUT_MS = 30000;
const MAX_GET_RETRIES = 2;
const RETRY_BACKOFF_MS = [500, 1500];
const inFlightGetRequests = new Map();

/**
 * @param {string} path   Path relative to apiBase (e.g. "/movies")
 * @param {object} [options]
 * @param {string} [options.method]
 * @param {object} [options.body]
 * @param {Record<string, string>} [options.headers]
 * @param {AbortSignal} [options.signal]
 * @param {string} [options.idempotencyKey]
 * @param {number} [options.timeoutMs]
 */
export async function request(path, options = {}) {
  const method = (options.method || "GET").toUpperCase();
  const isAuthRoute = path.startsWith("/auth/");
  const timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_MS;

  const headers = { Accept: "application/json", ...(options.headers || {}) };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.idempotencyKey) headers["Idempotency-Key"] = options.idempotencyKey;

  const executeRequest = async () => {
    const controller = new AbortController();
    const externalSignal = options.signal;

    // Link external abort signal
    if (externalSignal) {
      if (externalSignal.aborted) {
        controller.abort();
      } else {
        externalSignal.addEventListener("abort", () => controller.abort(), {
          once: true,
        });
      }
    }

    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let response;
    try {
      response = await fetch(`${environment.apiBase}${path}`, {
        method,
        credentials: "include",
        headers,
        cache: "no-store",
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: controller.signal,
      });
    } catch (cause) {
      clearTimeout(timer);
      if (cause.name === "AbortError") {
        if (externalSignal && externalSignal.aborted) {
          throw toApiError(0, { code: ErrorCode.ABORTED, error: "Request cancelled." });
        }
        throw toApiError(0, { code: ErrorCode.TIMEOUT, error: "Request timed out." });
      }
      throw toApiError(0, { code: ErrorCode.NETWORK, error: "Can't reach the server." });
    }
    clearTimeout(timer);

    // ── 401 → single-flight refresh → replay (only for non-auth routes) ────
    if (response.status === 401 && !isAuthRoute) {
      const refreshed = await attemptRefresh();
      if (refreshed) {
        const replayHeaders = { ...headers };
        if (accessToken) replayHeaders.Authorization = `Bearer ${accessToken}`;

        try {
          response = await fetch(`${environment.apiBase}${path}`, {
            method,
            credentials: "include",
            headers: replayHeaders,
            cache: "no-store",
            body: options.body === undefined ? undefined : JSON.stringify(options.body),
            signal: externalSignal,
          });
        } catch (cause) {
          if (cause.name === "AbortError") {
            throw toApiError(0, { code: ErrorCode.ABORTED, error: "Request cancelled." });
          }
          throw toApiError(0, { code: ErrorCode.NETWORK, error: "Can't reach the server." });
        }
      }
    }

    // ── GET retry on 503 RETRY (idempotent reads only, up to 2 retries) ────
    if (method === "GET" && response.status === 503) {
      for (let attempt = 0; attempt < MAX_GET_RETRIES; attempt++) {
        await sleep(RETRY_BACKOFF_MS[attempt] || 1500);
        try {
          response = await fetch(`${environment.apiBase}${path}`, {
            method,
            credentials: "include",
            headers,
            signal: externalSignal,
          });
          if (response.status !== 503) break;
        } catch {
          break;
        }
      }
    }

    // Log non-auth requests in dev mode
    if (environment.debugHttp && !isAuthRoute) {
      // eslint-disable-next-line no-console
      console.debug(`[HTTP] ${method} ${path} → ${response.status}`);
    }

    return parseResponse(response);
  };

  const shouldCoalesceGet =
    method === "GET" &&
    !isAuthRoute &&
    !options.body &&
    !options.idempotencyKey &&
    !options.signal;

  if (shouldCoalesceGet) {
    const cacheKey = `${method}:${path}:${accessToken || "anonymous"}`;
    if (inFlightGetRequests.has(cacheKey)) {
      return inFlightGetRequests.get(cacheKey);
    }

    const pending = executeRequest();
    inFlightGetRequests.set(cacheKey, pending);

    try {
      return await pending;
    } finally {
      inFlightGetRequests.delete(cacheKey);
    }
  }

  return executeRequest();
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
