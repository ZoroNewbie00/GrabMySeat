/**
 * Waitlist and notification service.
 *
 * Citations:
 *   backend/internal/handlers/waitlist.go — JoinWaitlist, MyWaitlist, LeaveWaitlist
 *   backend/internal/handlers/notifications.go — Notifications, MarkNotificationRead
 *   backend/internal/handlers/router.go:registerCustomer — customer endpoints
 */

import { request } from "../lib/http/client";

/**
 * Join waitlist for a sold-out show.
 * @param {number} showId
 * @param {{ seatsWanted: number, tierId: number }} data
 */
export async function joinWaitlist(showId, data) {
  return request(`/shows/${encodeURIComponent(showId)}/waitlist`, {
    method: "POST",
    body: {
      seats_wanted: data.seatsWanted,
      tier_id: data.tierId,
    },
  });
}

/**
 * Get current user's waitlist entries.
 */
export async function listMyWaitlist() {
  const res = await request("/waitlist");
  return Array.isArray(res.waitlist) ? res.waitlist : [];
}

/**
 * Leave a waitlist.
 * @param {number} waitlistId
 */
export async function leaveWaitlist(waitlistId) {
  return request(`/waitlist/${encodeURIComponent(waitlistId)}`, {
    method: "DELETE",
  });
}

/**
 * Get user notifications.
 */
export async function listNotifications() {
  const res = await request("/notifications");
  return Array.isArray(res.notifications) ? res.notifications : [];
}

/**
 * Mark notification as read.
 * @param {number} notificationId
 */
export async function markNotificationRead(notificationId) {
  return request(`/notifications/${encodeURIComponent(notificationId)}/read`, {
    method: "PATCH",
  });
}
