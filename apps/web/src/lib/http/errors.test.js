import { describeApiError, toApiError } from "./errors";

test("parses the backend error envelope without exposing raw server failures", () => {
  const error = toApiError(503, { error: "database timeout", code: "RETRY", request_id: "req-1" });
  expect(error).toMatchObject({ status: 503, code: "RETRY", requestId: "req-1" });
  expect(describeApiError(error)).toMatchObject({
    title: "Seats are busy",
    message: "Seats are busy, try again.",
    requestId: "req-1",
  });
});

test("maps an unavailable seat to a recoverable inline outcome", () => {
  expect(describeApiError(toApiError(409, { code: "SEAT_UNAVAILABLE" }))).toMatchObject({
    severity: "warning",
    action: "refresh-seats",
  });
});
