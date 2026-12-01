import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { verifySigned } from "../crypto";
import { sql, withStaffTx, type StaffClaims, type Tx } from "../db";
import { localDevAuthEnabled, supabaseConfigured } from "../env";
import { supabaseServer } from "./supabase";

export type StaffRole = "admin" | "technician" | "read_only";
export type Staff = { id: string; email: string; fullName: string; role: StaffRole; claims: StaffClaims; mode: "supabase" | "local" };

export type StaffState =
  | { status: "signed_out" }
  | { status: "needs_mfa"; enrolled: boolean }
  | { status: "not_staff" }
  | { status: "ok"; staff: Staff };

export const DEV_STAFF_COOKIE = "ttpp_dev_staff";

async function profile(id: string) {
  const [p] = await sql()<{ id: string; email: string; fullName: string; role: StaffRole; isActive: boolean; lastSeenAt: Date | null }[]>`
    select id, email, full_name, role, is_active, last_seen_at from app.staff_profiles where id = ${id}`;
  return p;
}

async function touch(id: string, lastSeenAt: Date | null) {
  if (!lastSeenAt || Date.now() - lastSeenAt.getTime() > 5 * 60_000) {
    await sql()`update app.staff_profiles set last_seen_at = now() where id = ${id}`;
  }
}

/** Resolves the signed-in staff member for this request. Cached per request. */
export const getStaffState = cache(async (): Promise<StaffState> => {
  // Reading cookies first also marks every staff page as per-request (never prerendered or cached).
  const store = await cookies();
  if (localDevAuthEnabled()) {
    const id = verifySigned(store.get(DEV_STAFF_COOKIE)?.value);
    if (!id) return { status: "signed_out" };
    const p = await profile(id);
    if (!p || !p.isActive) return { status: "not_staff" };
    await touch(p.id, p.lastSeenAt);
    return {
      status: "ok",
      staff: { id: p.id, email: p.email, fullName: p.fullName, role: p.role, mode: "local", claims: { sub: p.id, email: p.email, aal: "aal2", role: "authenticated" } },
    };
  }
  if (!supabaseConfigured()) return { status: "signed_out" };

  const supabase = await supabaseServer();
  // getClaims verifies the JWT signature; never trust an unverified session cookie.
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) return { status: "signed_out" };
  const claims = data.claims as { sub: string; email?: string; aal?: string; session_id?: string };
  if (claims.aal !== "aal2") {
    const { data: factors } = await supabase.auth.mfa.listFactors();
    return { status: "needs_mfa", enrolled: Boolean(factors?.totp?.some((f) => f.status === "verified")) };
  }
  const p = await profile(claims.sub);
  if (!p || !p.isActive) return { status: "not_staff" };
  await touch(p.id, p.lastSeenAt);
  return {
    status: "ok",
    staff: {
      id: p.id,
      email: p.email,
      fullName: p.fullName,
      role: p.role,
      mode: "supabase",
      claims: { sub: p.id, email: p.email, aal: "aal2", role: "authenticated", session_id: claims.session_id },
    },
  };
});

export type Permission = "view" | "operate" | "admin";

export function can(staff: Pick<Staff, "role">, permission: Permission): boolean {
  if (permission === "view") return true;
  if (permission === "operate") return staff.role === "admin" || staff.role === "technician";
  return staff.role === "admin";
}

/** Use at the top of every staff page, action and route. Redirects instead of rendering for anyone else. */
export async function requireStaff(permission: Permission = "view"): Promise<Staff> {
  const state = await getStaffState();
  if (state.status === "signed_out") redirect("/staff/sign-in");
  if (state.status === "needs_mfa") redirect("/staff/mfa");
  if (state.status === "not_staff") redirect("/staff/sign-in?error=inactive");
  if (!can(state.staff, permission)) redirect("/app?denied=1");
  return state.staff;
}

/** For server actions: throws instead of redirecting so the caller can return an error state. */
export async function assertStaff(permission: Permission = "view"): Promise<Staff> {
  const state = await getStaffState();
  if (state.status !== "ok") throw new PermissionError("Your session has ended. Sign in again.");
  if (!can(state.staff, permission)) throw new PermissionError("You don't have permission to do that.");
  return state.staff;
}

export class PermissionError extends Error {}

/** Runs staff work under RLS as the signed-in staff member. */
export function asStaff<T>(staff: Staff, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return withStaffTx(staff.claims, fn);
}

export async function audit(
  tx: Tx,
  action: string,
  entity: { type: string; id?: string | null; clientId?: string | null },
  summary: string,
  metadata: Record<string, unknown> = {},
) {
  await tx`select app.write_audit(${action}, ${entity.type}, ${entity.id ?? null}, ${entity.clientId ?? null}, ${summary.slice(0, 500)}, ${tx.json(metadata as never)})`;
}
