import "server-only";
import { createCipheriv, createDecipheriv, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { env } from "./env";

const TOKEN_BYTES = 32;
/** 32 random bytes, base64url without padding = 43 characters. */
export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export function generateToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

export function isWellFormedToken(value: unknown): value is string {
  return typeof value === "string" && TOKEN_PATTERN.test(value);
}

/** Keyed hash used to look up invitation and session tokens. Plain tokens are never stored. */
export function hashToken(token: string, purpose: "invitation" | "session"): Buffer {
  return createHmac("sha256", env().INVITATION_TOKEN_PEPPER).update(`${purpose}:${token}`).digest();
}

/** Keyed hash of an emailed verification code, bound to its challenge so a code can't be replayed on another. */
export function hashVerificationCode(challengeId: string, code: string): Buffer {
  return createHmac("sha256", env().INVITATION_TOKEN_PEPPER).update(`otp:${challengeId}:${code}`).digest();
}

/** Uniformly random six-digit code (leading zeros kept). */
export function generateVerificationCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export function safeEqual(a: Buffer, b: Buffer): boolean {
  return a.length === b.length && timingSafeEqual(a, b);
}

/** AES-256-GCM so staff can re-copy a live invitation link. Requires the server key; useless from a DB dump alone. */
export function encryptToken(token: string): string {
  const key = Buffer.from(env().TOKEN_ENCRYPTION_KEY, "base64");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), ct.toString("base64url"), cipher.getAuthTag().toString("base64url")].join(".");
}

export function decryptToken(payload: string): string {
  const [version, iv, ct, tag] = payload.split(".");
  if (version !== "v1" || !iv || !ct || !tag) throw new Error("Unsupported token ciphertext");
  const key = Buffer.from(env().TOKEN_ENCRYPTION_KEY, "base64");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(ct, "base64url")), decipher.final()]).toString("utf8");
}

/** Coarse, non-reversible fingerprint for abuse tracking. Never store raw IP addresses. */
export function fingerprint(ip: string | null, userAgent: string | null): string {
  return createHmac("sha256", env().INVITATION_TOKEN_PEPPER)
    .update(`fp:${ip ?? "?"}:${(userAgent ?? "").slice(0, 200)}`)
    .digest("hex")
    .slice(0, 24);
}

export function signValue(value: string): string {
  const mac = createHmac("sha256", env().INVITATION_TOKEN_PEPPER).update(`sig:${value}`).digest("base64url");
  return `${value}.${mac}`;
}

export function verifySigned(signed: string | undefined): string | null {
  if (!signed) return null;
  const i = signed.lastIndexOf(".");
  if (i <= 0) return null;
  const value = signed.slice(0, i);
  const expected = Buffer.from(signValue(value).slice(i + 1));
  const given = Buffer.from(signed.slice(i + 1));
  return safeEqual(expected, given) ? value : null;
}

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
/** Human-friendly request reference, e.g. TT-7K2M-Q9XD (40 bits of randomness). */
export function generateReference(): string {
  const bytes = randomBytes(8);
  let out = "";
  for (let i = 0; i < 8; i++) out += CROCKFORD[bytes[i] % 32];
  return `TT-${out.slice(0, 4)}-${out.slice(4)}`;
}
