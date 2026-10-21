import { request } from "../lib/http/client";

export const loyaltyService = {
  getLoyalty: () => request("/loyalty"),
  redeemLoyalty: (bookingId, points) =>
    request("/loyalty/redeem", {
      method: "POST",
      body: JSON.stringify({ booking_id: bookingId || null, points }),
    }),
};
