import { afterEach, describe, expect, it } from "vitest";

import { getCspMode } from "@/lib/security-headers.server";

describe("Content Security Policy mode", () => {
  afterEach(() => {
    delete process.env["CSP_MODE"];
  });

  it("defaults to enforcement", () => {
    delete process.env["CSP_MODE"];
    expect(getCspMode()).toBe("enforce");
  });

  it("supports explicit diagnostic modes", () => {
    process.env["CSP_MODE"] = "report-only";
    expect(getCspMode()).toBe("report-only");

    process.env["CSP_MODE"] = "off";
    expect(getCspMode()).toBe("off");
  });

  it("falls back to enforcement for unknown modes", () => {
    process.env["CSP_MODE"] = "invalid";
    expect(getCspMode()).toBe("enforce");
  });
});
