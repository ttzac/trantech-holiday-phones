#!/usr/bin/env node
// Exports every Autotask company and contact into one encrypted file (.ttdir) for the
// "Autotask directory" page (Clients → Autotask directory). No dependencies; Node 24+.
//
//   node export.mjs --key ttdk1_…   (copy the key from Clients → Autotask directory)
//
// Security:
// - The file is encrypted to the server's X25519 public key (ephemeral ECDH + HKDF-SHA-256 +
//   AES-256-GCM). Only the server holding DIRECTORY_ENCRYPTION_KEY can open it; this tool can't.
// - Nothing is written in plain text: data is fetched, compressed and encrypted in memory.
// - Autotask credentials come from the environment or a hidden prompt. They are never saved,
//   printed or accepted as command-line arguments (which would land in shell history).
//
// Options:
//   --key <ttdk1_…>         server encryption key (or env TRANTECH_DIRECTORY_KEY)
//   --out <file>            output path (default ./autotask-directory-<date>.ttdir)
//   --include-inactive      also export inactive companies and contacts
//   --types <labels>        only these company types, e.g. "Customer,Prospect"
//   --zone-url <url>        skip zone lookup, e.g. https://webservices6.autotask.net/ATServicesRest/
//
// Credentials (env, else prompted): AUTOTASK_USERNAME, AUTOTASK_SECRET, AUTOTASK_INTEGRATION_CODE
//
// Prefer a window? Double-click "Start Autotask Export.cmd" (or run node export-ui.mjs).

import { createCipheriv, createHash, createPublicKey, diffieHellman, generateKeyPairSync, hkdfSync, randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";

const MAGIC = Buffer.from([0x54, 0x54, 0x44, 0x49, 0x52, 0x01]); // "TTDIR" v1
const KEY_PREFIX = "ttdk1_";
const FILE_INFO = "trantech/directory/file/v1";
const ZONE_LOOKUP = "https://webservices.autotask.net/atservicesrest/v1.0/zoneInformation";
const PAGE_SIZE = 500; // Autotask's maximum

const COMPANY_FIELDS = ["id", "companyName", "companyNumber", "companyType", "isActive", "phone", "address1", "address2", "city", "state", "postalCode", "webAddress"];
const CONTACT_FIELDS = ["id", "companyID", "firstName", "lastName", "emailAddress", "phone", "mobilePhone", "title", "isActive", "primaryContact"];

// ─── Encryption ───────────────────────────────────────────────────────────────

/** Parses the "ttdk1_…" key shown on the directory page into a raw X25519 public key. */
export function parseRecipientKey(text) {
  const t = String(text ?? "").trim();
  if (!t.startsWith(KEY_PREFIX)) throw new Error("The key should start with ttdk1_. Copy it from Clients → Autotask directory.");
  const raw = Buffer.from(t.slice(KEY_PREFIX.length), "base64url");
  if (raw.length !== 32) throw new Error("That key is the wrong length. Copy it again from Clients → Autotask directory.");
  return raw;
}

/** Encrypts `payload` (any JSON value) so only the holder of the matching private key can read it. */
export function sealDirectory(payload, recipientKeyText) {
  const recipient = parseRecipientKey(recipientKeyText);
  const eph = generateKeyPairSync("x25519");
  const epk = Buffer.from(eph.publicKey.export({ format: "jwk" }).x, "base64url");
  const shared = diffieHellman({ privateKey: eph.privateKey, publicKey: createPublicKey({ key: { kty: "OKP", crv: "X25519", x: recipient.toString("base64url") }, format: "jwk" }) });
  const key = Buffer.from(hkdfSync("sha256", shared, Buffer.concat([epk, recipient]), FILE_INFO, 32));
  const aad = Buffer.concat([MAGIC, createHash("sha256").update(recipient).digest().subarray(0, 8), epk]);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(aad);
  const ct = Buffer.concat([cipher.update(gzipSync(Buffer.from(JSON.stringify(payload), "utf8"), { level: 9 })), cipher.final()]);
  return Buffer.concat([aad, iv, cipher.getAuthTag(), ct]);
}

// ─── Autotask REST API ────────────────────────────────────────────────────────

export class AutotaskError extends Error {}

/** Minimal Autotask REST client with retry on throttling and transient errors. */
export function autotaskClient({ baseUrl, username, secret, integrationCode, fetchImpl = fetch, log = () => {} }) {
  const root = baseUrl.replace(/\/+$/, "") + "/V1.0/";
  const headers = { ApiIntegrationCode: integrationCode, UserName: username, Secret: secret, "Content-Type": "application/json", Accept: "application/json" };

  async function call(url, init = {}) {
    for (let attempt = 1; ; attempt++) {
      let res;
      try {
        res = await fetchImpl(url, { ...init, headers });
      } catch (e) {
        if (attempt >= 5) throw new AutotaskError(`Couldn't reach Autotask (${e.message}).`);
        await sleep(500 * 2 ** attempt);
        continue;
      }
      if (res.ok) return res.json();
      if ((res.status === 429 || res.status >= 500) && attempt < 6) {
        const wait = Number(res.headers.get("retry-after")) * 1000 || 1000 * 2 ** attempt;
        log(`  Autotask returned ${res.status}; retrying in ${Math.round(wait / 1000)}s…`);
        await sleep(wait);
        continue;
      }
      const body = await res.text().catch(() => "");
      if (res.status === 401 || res.status === 403) throw new AutotaskError("Autotask rejected the API credentials. Check the API user's username, secret and integration code, and that the user has read access to Companies and Contacts.");
      throw new AutotaskError(`Autotask returned ${res.status} for ${new URL(url).pathname}: ${body.slice(0, 300)}`);
    }
  }

  /**
   * Runs a query and follows nextPageUrl until every record is fetched. A query sent with POST
   * returns a ".../query/next?paging=…" URL that only accepts POST with the same body (GET gets 405).
   */
  async function queryAll(entity, filter, includeFields, onPage) {
    const items = [];
    const body = JSON.stringify({ MaxRecords: PAGE_SIZE, IncludeFields: includeFields, Filter: filter });
    let page = await call(`${root}${entity}/query`, { method: "POST", body });
    for (const seen = new Set(); ; ) {
      items.push(...(page.items ?? []));
      onPage?.(items.length);
      const next = page.pageDetails?.nextPageUrl;
      if (!next || !page.items?.length) return items;
      if (seen.has(next)) throw new AutotaskError(`Autotask returned the same ${entity} page twice; stopping so the export doesn't loop.`);
      seen.add(next);
      page = await call(next, { method: "POST", body });
    }
  }

  async function picklist(entity, field) {
    const info = await call(`${root}${entity}/entityInformation/fields`, { method: "GET" });
    const f = (info.fields ?? []).find((x) => x.name === field);
    return new Map((f?.picklistValues ?? []).map((p) => [String(p.value), p.label]));
  }

  return { call, queryAll, picklist };
}

export async function lookupZone(username, fetchImpl = fetch) {
  const res = await fetchImpl(`${ZONE_LOOKUP}?user=${encodeURIComponent(username)}`, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new AutotaskError(`Couldn't find the Autotask zone for that API user (${res.status}). Check the username, or pass --zone-url.`);
  const zone = await res.json();
  if (!zone?.url) throw new AutotaskError("Autotask didn't return a zone for that API user. Check the username, or pass --zone-url.");
  return zone.url;
}

const clean = (v) => (v == null ? null : String(v).trim() || null);

/** Fetches companies and contacts in parallel and nests contacts under their company. */
export async function exportDirectory(client, { includeInactive = false, types = [], log = () => {}, onProgress = () => {} } = {}) {
  const typeLabels = await client.picklist("Companies", "companyType");
  // Company 0 is the Autotask account's own company (TranTech itself), never a client.
  const companyFilter = [{ op: "gt", field: "id", value: 0 }];
  if (!includeInactive) companyFilter.push({ op: "eq", field: "isActive", value: true });
  if (types.length) {
    const wanted = types.map((t) => t.toLowerCase());
    const values = [...typeLabels].filter(([, label]) => wanted.includes(String(label).toLowerCase())).map(([v]) => Number(v));
    if (!values.length) throw new AutotaskError(`None of these company types exist in Autotask: ${types.join(", ")}. Available: ${[...typeLabels.values()].join(", ")}.`);
    companyFilter.push({ op: "in", field: "companyType", value: values });
  }
  // Skips the account's own staff (company 0) as well.
  const contactFilter = [{ op: "gt", field: "companyID", value: 0 }];
  if (!includeInactive) contactFilter.push({ op: "eq", field: "isActive", value: 1 });

  let nCompanies = 0;
  let nContacts = 0;
  const progress = () => {
    log(`\r  Companies: ${nCompanies}   Contacts: ${nContacts}   `);
    onProgress({ companies: nCompanies, contacts: nContacts });
  };
  const [companies, contacts] = await Promise.all([
    client.queryAll("Companies", companyFilter, COMPANY_FIELDS, (n) => ((nCompanies = n), progress())),
    client.queryAll("Contacts", contactFilter, CONTACT_FIELDS, (n) => ((nContacts = n), progress())),
  ]);
  log("\n");

  const byCompany = new Map();
  for (const c of contacts) {
    const list = byCompany.get(c.companyID) ?? [];
    list.push({
      id: c.id,
      firstName: clean(c.firstName),
      lastName: clean(c.lastName),
      email: clean(c.emailAddress),
      phone: clean(c.phone),
      mobile: clean(c.mobilePhone),
      title: clean(c.title),
      primary: Boolean(c.primaryContact),
      active: c.isActive === 1 || c.isActive === true,
    });
    byCompany.set(c.companyID, list);
  }
  const out = companies
    .filter((c) => Number.isInteger(c.id) && c.id > 0 && clean(c.companyName))
    .map((c) => ({
      id: c.id,
      name: clean(c.companyName),
      number: clean(c.companyNumber),
      type: c.companyType == null ? null : (typeLabels.get(String(c.companyType)) ?? null),
      active: c.isActive === true || c.isActive === 1,
      phone: clean(c.phone),
      address1: clean(c.address1),
      address2: clean(c.address2),
      city: clean(c.city),
      state: clean(c.state),
      postcode: clean(c.postalCode),
      website: clean(c.webAddress),
      contacts: byCompany.get(c.id) ?? [],
    }));
  return { format: "trantech-directory", version: 1, source: "autotask", exportedAt: new Date().toISOString(), companies: out };
}

// ─── CLI ──────────────────────────────────────────────────────────────────────

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function parseArgs(argv) {
  const args = { includeInactive: false, types: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${a} needs a value`);
      return v;
    };
    if (a === "--key") args.key = val();
    else if (a === "--out") args.out = val();
    else if (a === "--zone-url") args.zoneUrl = val();
    else if (a === "--types") args.types = val().split(",").map((s) => s.trim()).filter(Boolean);
    else if (a === "--include-inactive") args.includeInactive = true;
    else if (a === "--help" || a === "-h") args.help = true;
    else if (a === "--secret" || a === "--password") throw new Error("Don't pass the secret on the command line. Set AUTOTASK_SECRET or type it when asked.");
    else throw new Error(`Unknown option ${a}. Use --help.`);
  }
  return args;
}

/** Reads a line from the terminal; with `hidden`, nothing is echoed. */
function prompt(question, { hidden = false } = {}) {
  const stdin = process.stdin;
  if (!stdin.isTTY) throw new Error(`No terminal to ask for ${question.replace(/:\s*$/, "")}. Set the AUTOTASK_* environment variables instead.`);
  process.stderr.write(question);
  return new Promise((resolvePrompt) => {
    let value = "";
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          process.stderr.write("\n");
          resolvePrompt(value);
          return;
        }
        if (ch === "\u0003") {
          stdin.setRawMode(false);
          process.stderr.write("\n");
          process.exit(130);
        }
        if (ch === "\u007f" || ch === "\b") {
          if (value) {
            value = value.slice(0, -1);
            if (!hidden) process.stderr.write("\b \b");
          }
          continue;
        }
        value += ch;
        if (!hidden) process.stderr.write(ch);
      }
    };
    stdin.on("data", onData);
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    const header = (await import("node:fs")).readFileSync(new URL(import.meta.url), "utf8").split("\n").filter((l) => l.startsWith("//")).map((l) => l.slice(3));
    console.log(header.join("\n"));
    return;
  }
  const key = args.key ?? process.env.TRANTECH_DIRECTORY_KEY;
  if (!key) throw new Error("Pass --key with the key from Clients → Autotask directory.");
  parseRecipientKey(key); // fail fast, before asking for credentials

  const username = process.env.AUTOTASK_USERNAME || (await prompt("Autotask API username: "));
  const secret = process.env.AUTOTASK_SECRET || (await prompt("Autotask API secret (hidden): ", { hidden: true }));
  const integrationCode = process.env.AUTOTASK_INTEGRATION_CODE || (await prompt("Autotask API integration code (hidden): ", { hidden: true }));
  if (!username || !secret || !integrationCode) throw new Error("The username, secret and integration code are all required.");

  const log = (msg) => process.stderr.write(msg);
  const started = Date.now();
  const baseUrl = args.zoneUrl ?? (await lookupZone(username));
  log(`Exporting from ${new URL(baseUrl).host}…\n`);
  const client = autotaskClient({ baseUrl, username, secret, integrationCode, log });
  const payload = await exportDirectory(client, { includeInactive: args.includeInactive, types: args.types, log });
  const contacts = payload.companies.reduce((n, c) => n + c.contacts.length, 0);

  const file = sealDirectory(payload, key);
  const out = resolve(args.out ?? `autotask-directory-${new Date().toISOString().slice(0, 10)}.ttdir`);
  writeFileSync(out, file, { mode: 0o600 });
  log(
    `Encrypted ${payload.companies.length} companies and ${contacts} contacts in ${((Date.now() - started) / 1000).toFixed(1)}s.\n` +
      `Saved ${out} (${(file.length / 1024).toFixed(0)} KB).\n` +
      `Upload it on Clients → Autotask directory, then delete it.\n`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((e) => {
    process.stderr.write(`\n${e instanceof AutotaskError || e instanceof Error ? e.message : String(e)}\n`);
    process.exit(1);
  });
}
