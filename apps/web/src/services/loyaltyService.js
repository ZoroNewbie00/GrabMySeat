import { request } from "../lib/http/client";

export const loyaltyService = {
  getLoyalty: () => request("/loyalty"),
};
