import {
  parseServerTime,
  remainingSeconds,
  formatCountdown,
  toISTDateString,
} from "./time";

describe("Time utilities", () => {
  test("parses ISO strings with offset +05:30", () => {
    const d = parseServerTime("2026-10-10T21:00:00+05:30");
    expect(d.getTime()).toBe(new Date("2026-10-10T21:00:00+05:30").getTime());
  });

  test("parses ISO strings with UTC 'Z'", () => {
    const d = parseServerTime("2026-10-10T15:30:00Z");
    expect(d.getTime()).toBe(new Date("2026-10-10T15:30:00Z").getTime());
  });

  test("rejects invalid timestamps loudly", () => {
    expect(() => parseServerTime("not-a-date")).toThrow("Unparseable timestamp");
    expect(() => parseServerTime("")).toThrow("Invalid timestamp");
  });

  test("computes remaining seconds accounting for server clock skew", () => {
    const now = Date.now();
    // Server says lock expires in 120 seconds
    const lockedUntil = new Date(now + 120 * 1000).toISOString();

    // With 0 clock offset: approx 120s
    const rem0 = remainingSeconds(lockedUntil, 0);
    expect(rem0).toBeGreaterThanOrEqual(119);
    expect(rem0).toBeLessThanOrEqual(121);

    // With +10s clock offset (client clock is 10s behind server)
    const remSkewed = remainingSeconds(lockedUntil, 10 * 1000);
    expect(remSkewed).toBeGreaterThanOrEqual(109);
    expect(remSkewed).toBeLessThanOrEqual(111);

    // Expired lock returns 0, never negative
    const expired = new Date(now - 10 * 1000).toISOString();
    expect(remainingSeconds(expired, 0)).toBe(0);
  });

  test("formats countdown as MM:SS with leading zeroes", () => {
    expect(formatCountdown(600)).toBe("10:00");
    expect(formatCountdown(65)).toBe("01:05");
    expect(formatCountdown(9)).toBe("00:09");
    expect(formatCountdown(0)).toBe("00:00");
  });

  test("formats date string in Asia/Kolkata (en-CA YYYY-MM-DD)", () => {
    // 2026-06-15 01:00:00 UTC is 2026-06-15 06:30:00 IST
    const date = new Date("2026-06-15T01:00:00Z");
    expect(toISTDateString(date)).toBe("2026-06-15");
  });
});
