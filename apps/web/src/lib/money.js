/**
 * Money arithmetic in integer paise.
 *
 * The backend serialises money as a decimal string with exactly two fractional
 * digits (e.g. "840.00") — never a float, never a number.
 *
 * Citation: backend/internal/models/amount.go:Amount.MarshalJSON, Amount.UnmarshalJSON
 */

const MONEY_PATTERN = /^\d+\.\d{2}$/;

/**
 * Parse a backend money string ("840.00") into integer paise (84000).
 * Rejects anything that is not a two-decimal string.
 *
 * @param {string} value
 * @returns {number} Integer paise
 */
export function parseMoney(value) {
  if (typeof value !== "string" || !MONEY_PATTERN.test(value)) {
    throw new Error(
      `Money must be a decimal string with two fractional digits, got: ${JSON.stringify(value)}`
    );
  }
  const [whole, fractional] = value.split(".");
  return Number(whole) * 100 + Number(fractional);
}

/**
 * Add two paise values.
 * @param {number} a
 * @param {number} b
 * @returns {number}
 */
export function addMoney(a, b) {
  if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b)) {
    throw new Error("Money values must be safe integers.");
  }
  return a + b;
}

/**
 * Multiply a money string by an integer quantity.
 * @param {string} value  Server money string
 * @param {number} quantity  Non-negative integer
 * @returns {number} Integer paise
 */
export function multiplyMoney(value, quantity) {
  if (!Number.isSafeInteger(quantity) || quantity < 0) {
    throw new Error("Money quantities must be non-negative integers.");
  }
  return parseMoney(value) * quantity;
}

/**
 * Format integer paise as an INR currency string.
 * Uses tabular digits for alignment in lists.
 *
 * @param {number} paise
 * @returns {string} e.g. "₹8,400.00"
 */
export function formatMoney(paise) {
  if (!Number.isSafeInteger(paise)) {
    throw new Error("Money must be represented as integer paise.");
  }
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(paise / 100);
}

/**
 * Format a server money string directly for display.
 * Convenience wrapper: parseMoney + formatMoney.
 *
 * @param {string} serverValue  e.g. "840.00"
 * @returns {string} e.g. "₹840.00"
 */
export function formatServerMoney(serverValue) {
  return formatMoney(parseMoney(serverValue));
}
