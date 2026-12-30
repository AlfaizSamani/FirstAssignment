import { describe, expect, it } from "vitest";

import { formatPaise, paiseToRupeeInput, rupeesToPaise } from "@/lib/money";

describe("money is handled as integer paise", () => {
  it("parses rupee text into exact paise without floating point drift", () => {
    expect(rupeesToPaise("1299")).toBe(129900);
    expect(rupeesToPaise("1,299.50")).toBe(129950);
    expect(rupeesToPaise("₹ 0.07")).toBe(7);
    expect(rupeesToPaise("19.99")).toBe(1999); // 19.99 * 100 is 1998.9999999999998 in floats
    expect(rupeesToPaise("1299.5")).toBe(129950);
  });

  it("rejects anything that is not a plain amount", () => {
    for (const bad of ["", "abc", "-5", "12.345", "1e5", "12,34.5.6", "999999999999"]) {
      expect(rupeesToPaise(bad)).toBeNull();
    }
  });

  it("round-trips paise to form text", () => {
    expect(paiseToRupeeInput(129900)).toBe("1299");
    expect(paiseToRupeeInput(129905)).toBe("1299.05");
    expect(rupeesToPaise(paiseToRupeeInput(1999))).toBe(1999);
  });

  it("formats paise as rupees", () => {
    expect(formatPaise(129950)).toContain("1,299.5");
    expect(formatPaise(100000)).toContain("1,000");
  });
});
