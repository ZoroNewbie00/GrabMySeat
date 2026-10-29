import {
  validateName,
  validateEmail,
  validatePassword,
  validateSeatIds,
  validateRating,
  validateFoodQuantity,
  validateCouponCode,
  validatePaymentMethod,
  validateTicketCode,
  COUPON_PATTERN,
  TICKET_CODE_PATTERN,
} from "./validation";

describe("Validation rules", () => {
  test("validates name min (2) and max (80)", () => {
    expect(validateName("A")).toContain("at least 2");
    expect(validateName("Valid Name")).toBeNull();
    expect(validateName("a".repeat(81))).toContain("at most 80");
  });

  test("validates email max (254) and syntax", () => {
    expect(validateEmail("")).toContain("required");
    expect(validateEmail("invalid-email")).toContain("valid email");
    expect(validateEmail("user@example.com")).toBeNull();
  });

  test("validates password byte length (10 to 72 bytes)", () => {
    // 9 ASCII characters = 9 bytes (too short)
    expect(validatePassword("123456789")).toContain("at least 10");

    // 10 ASCII characters = 10 bytes (valid)
    expect(validatePassword("1234567890")).toBeNull();

    // 72 ASCII characters = 72 bytes (valid)
    expect(validatePassword("a".repeat(72))).toBeNull();

    // 73 ASCII characters = 73 bytes (too long)
    expect(validatePassword("a".repeat(73))).toContain("at most 72");

    // Multi-byte UTF-8 test: '€' is 3 bytes each.
    // 24 € characters = 72 bytes (valid)
    expect(validatePassword("€".repeat(24))).toBeNull();
    // 25 € characters = 75 bytes (too long)
    expect(validatePassword("€".repeat(25))).toContain("at most 72");

    // Rejects password equal to email
    expect(validatePassword("user@example.com", "user@example.com")).toContain(
      "same as your email"
    );
  });

  test("validates seat count cap", () => {
    expect(validateSeatIds([])).toContain("at least one seat");
    expect(validateSeatIds([1, 2, 3])).toBeNull();
    expect(validateSeatIds([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])).toContain(
      "no more than"
    );
  });

  test("validates review rating (1..10)", () => {
    expect(validateRating(0)).toContain("between 1 and 10");
    expect(validateRating(11)).toContain("between 1 and 10");
    expect(validateRating(8)).toBeNull();
  });

  test("validates food quantity (0..10)", () => {
    expect(validateFoodQuantity(-1)).toContain("between 0 and 10");
    expect(validateFoodQuantity(11)).toContain("between 0 and 10");
    expect(validateFoodQuantity(0)).toBeNull();
    expect(validateFoodQuantity(3)).toBeNull();
  });

  test("validates coupon code regex pattern", () => {
    expect(validateCouponCode("SAVE10")).toBeNull();
    expect(validateCouponCode("NEW-YEAR_2026")).toBeNull();
    expect(validateCouponCode("ab")).toContain("format"); // less than 3
    expect(validateCouponCode("toolongcouponcodethatexceeds20chars")).toContain("format");
    expect(validateCouponCode("INVALID@CODE")).toContain("format");
  });

  test("validates payment methods (oneof MOCK_UPI MOCK_CARD MOCK_WALLET)", () => {
    expect(validatePaymentMethod("MOCK_UPI")).toBeNull();
    expect(validatePaymentMethod("MOCK_CARD")).toBeNull();
    expect(validatePaymentMethod("MOCK_WALLET")).toBeNull();
    expect(validatePaymentMethod("RAZORPAY")).toContain("must be one of");
    expect(validatePaymentMethod("STRIPE")).toContain("must be one of");
  });

  test("validates ticket code (32 hex characters)", () => {
    expect(validateTicketCode("0123456789abcdef0123456789abcdef")).toBeNull();
    expect(validateTicketCode("xyz123")).toContain("32");
    expect(validateTicketCode("0123456789abcdef0123456789abcdeg")).toContain("32"); // 'g' is not hex
  });
});
