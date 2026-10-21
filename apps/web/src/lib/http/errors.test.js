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

test("shows credential guidance for a failed login", () => {
  expect(
    describeApiError(
      toApiError(401, {
        code: "UNAUTHORIZED",
        error: "Email or password is incorrect.",
      }),
      "login"
    )
  ).toMatchObject({
    title: "Sign-in failed",
    message: "Email or password is incorrect.",
    action: "inline",
  });
});

test("shows session guidance for an expired session", () => {
  expect(
    describeApiError(
      toApiError(401, {
        code: "UNAUTHORIZED",
        error: "Your session is invalid or has expired.",
      })
    )
  ).toMatchObject({
    title: "Session expired",
    message: "Please sign in again.",
    action: "login",
  });
});
