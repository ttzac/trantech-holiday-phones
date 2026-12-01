import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decryptToken, encryptToken, generateReference, generateToken, hashToken, isWellFormedToken, signValue, verifySigned } from "@/lib/crypto";
import { verifySvix } from "@/lib/email/webhook";
import { esc, renderEmail } from "@/lib/email/templates";
import { parseCsv } from "@/lib/staff/clients";

describe("invitation tokens", () => {
  it("are 256-bit, URL-safe and unique", () => {
    const tokens = new Set(Array.from({ length: 1000 }, generateToken));
    expect(tokens.size).toBe(1000);
    for (const t of tokens) expect(isWellFormedToken(t)).toBe(true);
  });
  it("hash deterministically, differently per purpose", () => {
    const t = generateToken();
    expect(hashToken(t, "invitation").equals(hashToken(t, "invitation"))).toBe(true);
    expect(hashToken(t, "invitation").equals(hashToken(t, "session"))).toBe(false);
  });
  it("encrypt with authentication — tampering is detected", () => {
    const t = generateToken();
    const c = encryptToken(t);
    expect(c).not.toContain(t);
    expect(decryptToken(c)).toBe(t);
    const parts = c.split(".");
    parts[2] = parts[2].slice(0, -2) + (parts[2].endsWith("A") ? "BB" : "AA");
    expect(() => decryptToken(parts.join("."))).toThrow();
  });
  it("rejects malformed tokens before any lookup", () => {
    expect(isWellFormedToken("short")).toBe(false);
    expect(isWellFormedToken("x".repeat(43) + "'")).toBe(false);
    expect(isWellFormedToken(null)).toBe(false);
  });
  it("signs dev-session cookies", () => {
    const s = signValue("abc");
    expect(verifySigned(s)).toBe("abc");
    expect(verifySigned(s.replace("abc", "abd"))).toBeNull();
    expect(verifySigned(undefined)).toBeNull();
  });
  it("makes readable references", () => {
    expect(generateReference()).toMatch(/^TT-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
  });
});

describe("Resend webhook signatures", () => {
  const secret = "whsec_" + Buffer.from("super-secret-key").toString("base64");
  const sign = (id: string, ts: number, body: string) => "v1," + createHmac("sha256", Buffer.from("super-secret-key")).update(`${id}.${ts}.${body}`).digest("base64");
  it("accepts a valid signature and rejects anything else", () => {
    const ts = 1_800_000_000;
    const body = '{"type":"email.delivered"}';
    const h = (sig: string, t = ts) => new Headers({ "svix-id": "msg_1", "svix-timestamp": String(t), "svix-signature": sig });
    expect(verifySvix(secret, h(sign("msg_1", ts, body)), body, ts)).toBe(true);
    expect(verifySvix(secret, h(sign("msg_1", ts, body)), body + " ", ts)).toBe(false);
    expect(verifySvix(secret, h("v1,AAAA"), body, ts)).toBe(false);
    expect(verifySvix(secret, h(sign("msg_1", ts, body)), body, ts + 600)).toBe(false); // replay window
  });
});

describe("email templates", () => {
  it("escape every client-supplied value", () => {
    expect(esc(`<img src=x onerror=alert(1)>"'`)).toBe("&lt;img src=x onerror=alert(1)&gt;&quot;&#39;");
    const e = renderEmail({ kind: "submission_confirmation", subject: "s", params: { reference: "TT-1", businessName: "<b>Evil</b>" }, baseUrl: "https://x", company: { name: "TranTech", email: "a@b.c", phone: "" } });
    expect(e!.html).not.toContain("<b>Evil</b>");
    expect(e!.html).toContain("&lt;b&gt;Evil&lt;/b&gt;");
  });
  it("won't render an invitation without a link", () => {
    expect(renderEmail({ kind: "invitation", subject: "s", params: {}, baseUrl: "https://x", company: { name: "T", email: "a@b.c", phone: "" }, link: null })).toBeNull();
  });
});

describe("CSV import parser", () => {
  it("handles quotes, commas, CRLF and BOM", () => {
    expect(parseCsv('﻿business_name,state\r\n"Smith, Jones & Co",QLD\r\n"Say ""hi""",NSW\n')).toEqual([
      ["business_name", "state"],
      ["Smith, Jones & Co", "QLD"],
      ['Say "hi"', "NSW"],
    ]);
  });
});
