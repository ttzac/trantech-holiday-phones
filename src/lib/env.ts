import "server-only";
import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().url(),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(20).default(5),
  APP_BASE_URL: z.string().url(),
  INVITATION_TOKEN_PEPPER: z.string().min(32, "INVITATION_TOKEN_PEPPER must be at least 32 characters"),
  TOKEN_ENCRYPTION_KEY: z
    .string()
    .refine((v) => Buffer.from(v, "base64").length === 32, "TOKEN_ENCRYPTION_KEY must be 32 bytes, base64-encoded"),
  CRON_SECRET: z.string().min(32, "CRON_SECRET must be at least 32 characters"),
  // Master key for the Autotask directory (at-rest encryption, keyed hashes and the import key pair).
  // Unset = the directory and its import are hidden.
  DIRECTORY_ENCRYPTION_KEY: z
    .string()
    .refine((v) => Buffer.from(v, "base64").length === 32, "DIRECTORY_ENCRYPTION_KEY must be 32 bytes, base64-encoded")
    .optional(),
  // Cloudflare Turnstile bot check on the client portal. The site key is public by design but is served
  // from the server (not a NEXT_PUBLIC_ variable). Unset in production = the portal refuses to open.
  TURNSTILE_SITE_KEY: z.string().min(8).optional(),
  TURNSTILE_SECRET_KEY: z.string().min(8).optional(),
  NEXT_PUBLIC_SUPABASE_URL: z.string().url().optional(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(20).optional(),
  SUPABASE_SECRET_KEY: z.string().min(20).optional(),
  RESEND_API_KEY: z.string().startsWith("re_").optional(),
  RESEND_WEBHOOK_SECRET: z.string().startsWith("whsec_").optional(),
  LOCAL_DEV_AUTH: z.enum(["enabled", "disabled"]).default("disabled"),
  // Comma-separated email domains allowed to sign in with Microsoft (e.g. "trantech.com.au").
  // Unset = Microsoft sign-in is hidden and refused.
  STAFF_SSO_ALLOWED_DOMAINS: z
    .string()
    .regex(/^\s*[a-z0-9.-]+\.[a-z]{2,}(\s*,\s*[a-z0-9.-]+\.[a-z]{2,})*\s*$/i, "Use a comma-separated list of domains, e.g. trantech.com.au")
    .optional(),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

/** Validated server environment. Throws a descriptive error on first use when misconfigured. */
export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(
    Object.fromEntries(Object.entries(process.env).map(([k, v]) => [k, v === "" ? undefined : v])),
  );
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid server environment — ${issues}`);
  }
  cached = parsed.data;
  return cached;
}

export function supabaseConfigured(): boolean {
  const e = env();
  return Boolean(e.NEXT_PUBLIC_SUPABASE_URL && e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
}

export function emailConfigured(): boolean {
  return Boolean(env().RESEND_API_KEY);
}

/**
 * Local developer sign-in. Only honoured when explicitly enabled, never on Vercel, never in a
 * production build, and only against a database on this machine. It exists so the staff portal
 * can be exercised end-to-end without a Supabase project. It still goes through the same RLS path.
 */
export function localDevAuthEnabled(): boolean {
  const e = env();
  if (e.LOCAL_DEV_AUTH !== "enabled") return false;
  if (process.env.VERCEL || process.env.VERCEL_ENV) return false;
  if (process.env.NODE_ENV === "production" && process.env.ALLOW_LOCAL_DEV_AUTH_IN_PROD_BUILD !== "test-only") return false;
  const host = new URL(e.DATABASE_URL).hostname;
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

/**
 * Turnstile bot check for the client portal.
 *  - "on": both keys are set.
 *  - "skipped": no keys, but this is a local developer or test run (never production).
 *  - "unavailable": no keys in production. The portal fails closed rather than open without a check.
 */
export function turnstileMode(): "on" | "skipped" | "unavailable" {
  const e = env();
  if (e.TURNSTILE_SITE_KEY && e.TURNSTILE_SECRET_KEY) return "on";
  if (localDevAuthEnabled() || process.env.NODE_ENV !== "production") return "skipped";
  return "unavailable";
}
