import { describe, expect, it } from "vite-plus/test";

import {
  buildVaultExpiryInput,
  formatVaultExpirySummary,
  vaultExpiryValueError,
  vaultSecretNameError,
} from "./vaultSettings.logic";

describe("vaultSecretNameError", () => {
  it("accepts an environment-variable style name", () => {
    expect(vaultSecretNameError(" OPENAI_API_KEY ", [])).toBeNull();
  });

  it("explains names the vault refuses", () => {
    expect(vaultSecretNameError("1KEY", [])).toMatch(/not starting with a digit/);
    expect(vaultSecretNameError("API-KEY", [])).toMatch(/letters, digits/);
    expect(vaultSecretNameError("TOKEN", ["TOKEN"])).toBe("TOKEN is already in the vault.");
  });
});

describe("vaultExpiryValueError and buildVaultExpiryInput", () => {
  it("accepts positive integers within bounds and rejects invalid values", () => {
    expect(vaultExpiryValueError("30")).toBeNull();
    expect(vaultExpiryValueError("0")).toMatch(/greater than 0/);
    expect(vaultExpiryValueError("-2")).toMatch(/greater than 0/);
    expect(vaultExpiryValueError("1.5")).toMatch(/greater than 0/);
    expect(vaultExpiryValueError("9999")).toMatch(/at most/);
  });

  it("maps keep, none, and after modes to contract inputs", () => {
    expect(buildVaultExpiryInput("keep", "30", "days")).toBeUndefined();
    expect(buildVaultExpiryInput("none", "30", "days")).toBeNull();
    expect(buildVaultExpiryInput("after", " 6 ", "months")).toEqual({ value: 6, unit: "months" });
  });
});

describe("formatVaultExpirySummary", () => {
  const now = Date.parse("2026-12-01T12:00:00.000Z");

  it("formats past, short-term, and long-term expirations", () => {
    expect(formatVaultExpirySummary("2026-12-01T11:59:00.000Z", now)).toBe("Expired");
    expect(formatVaultExpirySummary("2026-12-08T12:00:00.000Z", now)).toBe("Expires in 7 days");
    expect(formatVaultExpirySummary("2027-06-01T12:00:00.000Z", now)).toMatch(/^Expires /);
  });
});
