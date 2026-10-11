import { formatMoney, multiplyMoney, parseMoney } from "./money";

test("keeps decimal API money in integer paise", () => {
  expect(parseMoney("199.99")).toBe(19999);
  expect(multiplyMoney("199.99", 2)).toBe(39998);
  expect(formatMoney(39998)).toBe("₹399.98");
});
