import { describe, expect, it } from "vitest";

import { codeFromDbError, messageForCode } from "@/lib/errors";
import { delayForFailures } from "@/lib/login-throttle";
import { checkoutSchema, slugify } from "@/lib/validation";

describe("sign-in throttling", () => {
  it("adds a growing, capped delay and never a permanent lock", () => {
    expect(delayForFailures(0)).toBe(0);
    expect(delayForFailures(1)).toBe(0);
    expect(delayForFailures(2)).toBe(2000);
    expect(delayForFailures(3)).toBe(4000);
    expect(delayForFailures(50)).toBe(30_000);
  });
});

describe("database error mapping", () => {
  it("passes through known store codes only", () => {
    expect(codeFromDbError({ message: "INSUFFICIENT_STOCK" })).toBe("INSUFFICIENT_STOCK");
    expect(codeFromDbError({ message: 'relation "secret_table" does not exist' })).toBe("UNKNOWN");
    expect(codeFromDbError({ message: "JWT expired" })).toBe("AUTH_EXPIRED");
  });

  it("never shows raw database text to customers", () => {
    expect(messageForCode("UNKNOWN")).toBe("Something went wrong. Please try again.");
    expect(messageForCode("NOT_A_CODE")).toBe("Something went wrong. Please try again.");
  });
});

describe("checkout form validation", () => {
  const valid = {
    email: " Person@Example.com ", full_name: "A Person", phone: "+91 98765 43210",
    line1: "1 Lane", line2: "", city: "Pune", state: "Maharashtra", postal_code: "411001",
  };

  it("accepts a complete address and normalises the email", () => {
    expect(checkoutSchema.parse(valid).email).toBe("person@example.com");
  });

  it("rejects a bad PIN code, email or phone", () => {
    expect(checkoutSchema.safeParse({ ...valid, postal_code: "01234" }).success).toBe(false);
    expect(checkoutSchema.safeParse({ ...valid, email: "nope" }).success).toBe(false);
    expect(checkoutSchema.safeParse({ ...valid, phone: "<script>" }).success).toBe(false);
  });

  it("drops fields a tampered request might add (prices, totals)", () => {
    const parsed = checkoutSchema.parse({ ...valid, total_paise: 1, unit_price_paise: 1 });
    expect(Object.keys(parsed)).not.toContain("total_paise");
    expect(Object.keys(parsed)).not.toContain("unit_price_paise");
  });
});

describe("slugs", () => {
  it("makes URL-safe slugs", () => {
    expect(slugify("  Halo Headphones — Mk II! ")).toBe("halo-headphones-mk-ii");
  });
});
