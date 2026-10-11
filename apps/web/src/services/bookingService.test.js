import { buildLockRequest } from "./bookingService";

test("builds a sorted, de-duplicated lock request without extra fields", () => {
  expect(buildLockRequest([8, 3, 8])).toEqual({ seat_ids: [3, 8] });
});

test("rejects empty and oversized seat selections", () => {
  expect(() => buildLockRequest([])).toThrow("at least one seat");
  expect(() => buildLockRequest(Array.from({ length: 11 }, (_, index) => index + 1))).toThrow("10");
});
