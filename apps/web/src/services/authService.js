/**
 * Auth service — login, register, refresh, logout, me.
 *
 * Citations:
 *   backend/internal/handlers/auth.go — Register, Login, Refresh, Logout, Me
 *   backend/internal/handlers/router.go:registerAuth — POST /api/auth/{login,register,refresh,logout}, GET /api/auth/me
 */

import { request, setAccessToken } from "../lib/http/client";

/**
 * @param {{ name: string, email: string, password: string, phone?: string }} data
 * @returns {Promise<{ access_token: string, token_type: string, expires_at: string, user_id: number, role: string }>}
 */
export async function register(data) {
  const body = { name: data.name, email: data.email, password: data.password };
  if (data.phone) body.phone = data.phone;
  const res = await request("/auth/register", { method: "POST", body });
  setAccessToken(res.access_token);
  return res;
}

/**
 * @param {{ email: string, password: string }} data
 * @returns {Promise<{ access_token: string, token_type: string, expires_at: string, user_id: number, role: string }>}
 */
export async function login(data) {
  const res = await request("/auth/login", {
    method: "POST",
    body: { email: data.email, password: data.password },
  });
  setAccessToken(res.access_token);
  return res;
}

/**
 * Attempt a token refresh using the HttpOnly cookie.
 * @returns {Promise<{ access_token: string, token_type: string, expires_at: string, user_id: number, role: string }>}
 */
export async function refresh() {
  const res = await request("/auth/refresh", { method: "POST" });
  setAccessToken(res.access_token);
  return res;
}

/**
 * Logout — always succeeds (204).
 */
export async function logout() {
  try {
    await request("/auth/logout", { method: "POST" });
  } catch {
    // Backend always returns 204; swallow network errors.
  }
  setAccessToken(null);
}

/**
 * @returns {Promise<{ user_id: number, email: string, name: string, role: string, expires: string }>}
 */
export async function me() {
  return request("/auth/me");
}

/**
 * Request password reset link.
 * @param {string} email
 */
export async function forgotPassword(email) {
  return request("/auth/forgot-password", {
    method: "POST",
    body: { email },
  });
}

/**
 * Reset password with token.
 * @param {{ token: string, new_password: string }} data
 */
export async function resetPassword(data) {
  return request("/auth/reset-password", {
    method: "POST",
    body: data,
  });
}

/**
 * Exchange Apple OAuth token/code for session.
 * @param {{ code: string, id_token: string }} data
 */
export async function loginWithApple(data) {
  const res = await request("/auth/apple", {
    method: "POST",
    body: data,
  });
  if (res.access_token) {
    setAccessToken(res.access_token);
  }
  return res;
}
