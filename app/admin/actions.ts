"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { checkPassword, clearSession, isAdmin, setSession } from "@/lib/auth";
import { addClients, revokeClient, rotateToken, setStatus } from "@/lib/store";

let fails = 0, last = 0;
export async function login(fd: FormData) {
  if (Date.now() - last > 600_000) fails = 0; last = Date.now();
  if (fails >= 10) redirect("/admin?e=locked");
  if (!checkPassword(String(fd.get("password") ?? ""))) { fails++; redirect("/admin?e=bad"); }
  await setSession(); redirect("/admin");
}
export async function logout() { await clearSession(); redirect("/admin"); }
async function guard() { if (!(await isAdmin())) redirect("/admin"); }
export async function importClients(fd: FormData) {
  await guard();
  const rows = String(fd.get("csv") ?? "").split(/\r?\n/).map((l) => l.split(",").map((x) => x.trim())).filter((r) => r[0])
    .map(([name, email]) => ({ name: name.slice(0, 120), email: (email || "").slice(0, 160) }));
  await addClients(rows); revalidatePath("/admin");
}
export async function status(fd: FormData) { await guard(); await setStatus(String(fd.get("id")), String(fd.get("s")) as "new" | "in-progress" | "done"); revalidatePath("/admin"); }
export async function rotate(fd: FormData) { await guard(); await rotateToken(String(fd.get("id"))); revalidatePath("/admin"); }
export async function revoke(fd: FormData) { await guard(); await revokeClient(String(fd.get("id"))); revalidatePath("/admin"); }
