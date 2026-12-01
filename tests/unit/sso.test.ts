import { describe, expect, it } from "vitest";
import { isAllowedSsoEmail, signInProvider } from "@/lib/auth/sso";

const domains = ["trantech.com.au", "test.example.com"];

describe("Microsoft sign-in domain rule", () => {
  it("accepts addresses in an allowed domain, case-insensitively", () => {
    expect(isAllowedSsoEmail("zac@trantech.com.au", domains)).toBe(true);
    expect(isAllowedSsoEmail("Zac@TranTech.com.AU", domains)).toBe(true);
    expect(isAllowedSsoEmail("tester@test.example.com", domains)).toBe(true);
  });
  it("rejects other domains, look-alikes and sub-domains", () => {
    expect(isAllowedSsoEmail("zac@gmail.com", domains)).toBe(false);
    expect(isAllowedSsoEmail("zac@trantech.com.au.evil.com", domains)).toBe(false);
    expect(isAllowedSsoEmail("zac@evil-trantech.com.au", domains)).toBe(false);
    expect(isAllowedSsoEmail("zac@mail.trantech.com.au", domains)).toBe(false);
  });
  it("rejects malformed input and an empty allow-list", () => {
    expect(isAllowedSsoEmail(null, domains)).toBe(false);
    expect(isAllowedSsoEmail("", domains)).toBe(false);
    expect(isAllowedSsoEmail("no-at-sign", domains)).toBe(false);
    expect(isAllowedSsoEmail("a@b@trantech.com.au", domains)).toBe(false);
    expect(isAllowedSsoEmail("@trantech.com.au", domains)).toBe(false);
    expect(isAllowedSsoEmail("zac@trantech.com.au", [])).toBe(false);
  });
  it("reads the provider from verified claims", () => {
    expect(signInProvider({ app_metadata: { provider: "azure" } })).toBe("azure");
    expect(signInProvider({})).toBeNull();
    expect(signInProvider(null)).toBeNull();
  });
});
