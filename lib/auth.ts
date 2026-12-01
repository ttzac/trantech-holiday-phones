import { cookies } from "next/headers";
import { createHmac, timingSafeEqual } from "crypto";
const secret = () => process.env.SESSION_SECRET || "dev-secret";
const sign = (v: string) => createHmac("sha256", secret()).update(v).digest("hex");
export function checkPassword(p: string) {
  const a = Buffer.from(p), b = Buffer.from(process.env.ADMIN_PASSWORD || "");
  return a.length === b.length && b.length > 0 && timingSafeEqual(a, b);
}
export async function setSession() {
  const exp = Date.now() + 8 * 3600_000; const v = `admin.${exp}`;
  (await cookies()).set("sess", `${v}.${sign(v)}`, { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 8 * 3600 });
}
export async function clearSession() { (await cookies()).delete("sess"); }
export async function isAdmin() {
  const c = (await cookies()).get("sess")?.value; if (!c) return false;
  const i = c.lastIndexOf("."); const v = c.slice(0, i), s = c.slice(i + 1);
  const ok = s.length === 64 && timingSafeEqual(Buffer.from(s), Buffer.from(sign(v)));
  return ok && Number(v.split(".")[1]) > Date.now();
}
