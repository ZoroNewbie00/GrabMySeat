import { seatLockErrorMessage } from "./Movie.Page";
import { ErrorCode, describeApiError } from "../lib/http/errors";

describe("seatLockErrorMessage", () => {
  test("turns a seat race into an actionable refreshed-map message", () => {
    expect(
      seatLockErrorMessage({
        code: ErrorCode.SEAT_UNAVAILABLE,
        message: "Some selected seats are no longer available.",
        requestId: "req-1",
      })
    ).toContain("seat map has been refreshed");
  });

  test("preserves non-conflict lock errors", () => {
    const error = {
      code: ErrorCode.RETRY,
      message: "Seats are busy, try again.",
      requestId: "req-2",
    };

    expect(seatLockErrorMessage(error)).toBe(describeApiError(error).message);
  });
});
