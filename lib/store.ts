// Storage adapter. Dev: JSON file. For production swap the 4 functions for Postgres (Neon via Vercel Marketplace).
import { promises as fs } from "fs";
import path from "path";
import { randomBytes } from "crypto";

export type Period = { type: "closed" | "reduced"; from: string; to: string; hours?: string };
export type Payload = {
  contactName: string; contactPhone: string; numbers: string;
  periods: Period[]; greeting: string; useStandard: boolean;
  afterHours: "voicemail" | "divert" | "message-only"; divertNumber?: string; notes?: string;
};
export type Client = { id: string; token: string; name: string; email: string; createdAt: string; revoked?: boolean };
export type Request = { id: string; clientId: string; submittedAt: string; status: "new" | "in-progress" | "done"; payload: Payload; ip?: string };
type DB = { clients: Client[]; requests: Request[] };

import { neon } from "@neondatabase/serverless";
const sql = process.env.DATABASE_URL ? neon(process.env.DATABASE_URL) : null;
let ready = false;
async function init() {
  if (!sql || ready) return;
  await sql`CREATE TABLE IF NOT EXISTS clients (id text PRIMARY KEY, token text UNIQUE NOT NULL, name text NOT NULL, email text, created_at timestamptz DEFAULT now(), revoked boolean DEFAULT false)`;
  await sql`CREATE TABLE IF NOT EXISTS requests (id text PRIMARY KEY, client_id text NOT NULL, submitted_at timestamptz DEFAULT now(), status text DEFAULT 'new', payload jsonb NOT NULL, ip text)`;
  ready = true;
}
const mc = (r: any): Client => ({ id: r.id, token: r.token, name: r.name, email: r.email ?? "", createdAt: new Date(r.created_at).toISOString(), revoked: r.revoked });
const mr = (r: any): Request => ({ id: r.id, clientId: r.client_id, submittedAt: new Date(r.submitted_at).toISOString(), status: r.status, payload: r.payload, ip: r.ip });
const FILE = path.join(process.cwd(), "data", "db.json");
async function read(): Promise<DB> {
  try { return JSON.parse(await fs.readFile(FILE, "utf8")); } catch { return { clients: [], requests: [] }; }
}
async function write(db: DB) {
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  await fs.writeFile(FILE, JSON.stringify(db, null, 2));
}
const id = () => randomBytes(6).toString("hex");

export async function getClientByToken(token: string) {
  if (sql) { await init(); const r = await sql`SELECT * FROM clients WHERE token=${token} AND NOT revoked`; return r[0] ? mc(r[0]) : null; }
  const db = await read();
  const c = db.clients.find((c) => c.token === token && !c.revoked);
  return c ?? null;
}
export async function listClients() {
  if (sql) { await init(); return (await sql`SELECT * FROM clients ORDER BY created_at`).map(mc); } return (await read()).clients; }
export async function addClients(rows: { name: string; email: string }[]) {
  if (sql) { await init(); const added: Client[] = []; for (const r of rows) { if (!r.name) continue; const c = { id: id(), token: randomBytes(24).toString("base64url") }; await sql`INSERT INTO clients (id, token, name, email) VALUES (${c.id}, ${c.token}, ${r.name}, ${r.email})`; added.push({ ...c, name: r.name, email: r.email, createdAt: new Date().toISOString() }); } return added; }
  const db = await read(); const added: Client[] = [];
  for (const r of rows) {
    if (!r.name) continue;
    const c: Client = { id: id(), token: randomBytes(24).toString("base64url"), name: r.name, email: r.email, createdAt: new Date().toISOString() };
    db.clients.push(c); added.push(c);
  }
  await write(db); return added;
}
export async function revokeClient(cid: string) {
  if (sql) { await init(); await sql`UPDATE clients SET revoked=true WHERE id=${cid}`; return; }
  const db = await read(); const c = db.clients.find((c) => c.id === cid);
  if (c) { c.revoked = true; await write(db); }
}
export async function rotateToken(cid: string) {
  if (sql) { await init(); await sql`UPDATE clients SET token=${randomBytes(24).toString("base64url")}, revoked=false WHERE id=${cid}`; return; }
  const db = await read(); const c = db.clients.find((c) => c.id === cid);
  if (c) { c.token = randomBytes(24).toString("base64url"); c.revoked = false; await write(db); }
}
export async function addRequest(clientId: string, payload: Payload, ip?: string) {
  if (sql) { await init(); await sql`INSERT INTO requests (id, client_id, payload, ip) VALUES (${id()}, ${clientId}, ${JSON.stringify(payload)}::jsonb, ${ip ?? null})`; return; }
  const db = await read();
  db.requests.push({ id: id(), clientId, submittedAt: new Date().toISOString(), status: "new", payload, ip });
  await write(db);
}
export async function listRequests() {
  if (sql) { await init(); return (await sql`SELECT * FROM requests ORDER BY submitted_at DESC`).map(mr); } return (await read()).requests.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)); }
export async function latestRequestFor(clientId: string) {
  if (sql) { await init(); const r = await sql`SELECT * FROM requests WHERE client_id=${clientId} ORDER BY submitted_at DESC LIMIT 1`; return r[0] ? mr(r[0]) : null; }
  return (await read()).requests.filter((r) => r.clientId === clientId).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))[0] ?? null;
}
export async function setStatus(rid: string, status: Request["status"]) {
  if (sql) { await init(); await sql`UPDATE requests SET status=${status} WHERE id=${rid}`; return; }
  const db = await read(); const r = db.requests.find((r) => r.id === rid);
  if (r) { r.status = status; await write(db); }
}
