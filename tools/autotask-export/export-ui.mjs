#!/usr/bin/env node
// Browser window for the Autotask export. Same export and encryption as export.mjs, no dependencies.
//
//   Double-click "Start Autotask Export.cmd" (Windows), or: node export-ui.mjs
//   node export-ui.mjs --key ttdk1_…   (pre-fills the server key)
//   It opens http://127.0.0.1:4781/s/<one-time token>/ in your browser.
//
// Security:
// - Listens on 127.0.0.1 only. Every page and request needs a random token that changes each run,
//   and requests must come from the page itself (Host and Origin checked), so other websites and
//   other users of the network can't drive it.
// - Autotask credentials go from the page to this process in memory, are used for this export and
//   are never saved, logged or written to disk. Only the server key is remembered by the browser.
// - The encrypted file is handed to the browser to download; this tool writes nothing to disk.
// - It shuts itself down after 30 idle minutes, or when you click "Close the tool".
//
// Options: --key <ttdk1_…>  --port <n> (default 4781)  --no-open

import { spawn } from "node:child_process";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { AutotaskError, autotaskClient, exportDirectory, lookupZone, parseRecipientKey, sealDirectory } from "./export.mjs";

const MAX_BODY = 64 * 1024;

/** Starts the local export UI. Returns its URL and a close function. */
export async function startExportUi({ port = 4781, defaultKey = "", fetchImpl = fetch, idleMinutes = 30, onIdle = () => {}, onQuit = () => {} } = {}) {
  const token = randomBytes(24).toString("base64url");
  const prefix = `/s/${token}/`;
  let busy = false;
  let idleTimer;
  let actualPort = port;

  const touch = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(onIdle, idleMinutes * 60_000);
    idleTimer.unref?.();
  };

  const allowedHosts = () => [`127.0.0.1:${actualPort}`, `localhost:${actualPort}`];
  const hasToken = (path) => {
    if (!path.startsWith("/s/")) return false;
    const given = Buffer.from(path.slice(0, prefix.length));
    const expected = Buffer.from(prefix);
    return given.length === expected.length && timingSafeEqual(given, expected);
  };

  const server = createServer(async (req, res) => {
    touch();
    const send = (status, body, headers = {}) => {
      res.writeHead(status, { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Content-Type": "text/plain; charset=utf-8", ...headers });
      res.end(body);
    };
    // DNS-rebinding guard: only answer to our own address.
    if (!allowedHosts().includes(req.headers.host ?? "")) return send(421, "Wrong host");
    const path = new URL(req.url ?? "/", "http://x").pathname;
    if (!hasToken(path)) return send(404, "Open the link printed in the terminal.");
    const route = path.slice(prefix.length);

    if (req.method === "GET" && route === "") {
      const nonce = randomBytes(16).toString("base64");
      return send(200, page(nonce, defaultKey), {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
        "X-Frame-Options": "DENY",
      });
    }
    if (req.method !== "POST") return send(404, "Not found");
    // CSRF guard: only the page itself may post.
    const origin = req.headers.origin ?? "";
    if (!allowedHosts().some((h) => origin === `http://${h}`)) return send(403, "Forbidden");
    if (!(req.headers["content-type"] ?? "").startsWith("application/json")) return send(415, "Send JSON");

    if (route === "quit") {
      send(200, "Closed");
      onQuit();
      return;
    }
    if (route !== "export") return send(404, "Not found");

    let body;
    try {
      body = JSON.parse(await readBody(req));
    } catch {
      return send(400, "Bad request");
    }
    if (busy) return send(409, "An export is already running.");
    busy = true;
    res.writeHead(200, { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
    const emit = (o) => res.write(JSON.stringify(o) + "\n");
    try {
      const input = validate(body);
      const started = Date.now();
      emit({ type: "stage", stage: "zone" });
      const baseUrl = input.zoneUrl ?? (await lookupZone(input.username, fetchImpl));
      emit({ type: "stage", stage: "download", host: new URL(baseUrl).host });
      const client = autotaskClient({ baseUrl, username: input.username, secret: input.secret, integrationCode: input.integrationCode, fetchImpl });
      const payload = await exportDirectory(client, { includeInactive: input.includeInactive, types: input.types, onProgress: (p) => emit({ type: "progress", ...p }) });
      emit({ type: "stage", stage: "encrypt" });
      const file = sealDirectory(payload, input.key);
      const contacts = payload.companies.reduce((n, c) => n + c.contacts.length, 0);
      emit({
        type: "done",
        filename: `autotask-directory-${new Date().toISOString().slice(0, 10)}.ttdir`,
        companies: payload.companies.length,
        contacts,
        bytes: file.length,
        seconds: (Date.now() - started) / 1000,
        file: file.toString("base64"),
      });
    } catch (e) {
      const known = e instanceof AutotaskError || e instanceof InputError;
      emit({ type: "error", message: known ? e.message : `The export stopped: ${e instanceof Error ? e.message : String(e)}` });
    } finally {
      busy = false;
      res.end();
    }
  });

  await new Promise((ok, fail) => {
    server.once("error", (e) => {
      if (e.code === "EADDRINUSE" && port !== 0) {
        server.listen(0, "127.0.0.1", ok); // someone else has the usual port; take any free one
      } else fail(e);
    });
    server.listen(port, "127.0.0.1", ok);
  });
  actualPort = server.address().port;
  touch();
  return {
    url: `http://127.0.0.1:${actualPort}${prefix}`,
    close: () => {
      clearTimeout(idleTimer);
      server.closeAllConnections?.();
      return new Promise((r) => server.close(() => r()));
    },
  };
}

class InputError extends Error {}

function validate(b) {
  const str = (v, name, max = 200) => {
    const s = typeof v === "string" ? v.trim() : "";
    if (!s) throw new InputError(`Enter the ${name}.`);
    if (s.length > max) throw new InputError(`The ${name} is too long.`);
    return s;
  };
  const key = str(b?.key, "server key", 100);
  try {
    parseRecipientKey(key);
  } catch (e) {
    throw new InputError(e.message);
  }
  let zoneUrl = null;
  if (typeof b.zoneUrl === "string" && b.zoneUrl.trim()) {
    let u;
    try {
      u = new URL(b.zoneUrl.trim());
    } catch {
      throw new InputError("The zone URL isn't a valid address.");
    }
    const local = u.hostname === "127.0.0.1" || u.hostname === "localhost";
    if (u.protocol !== "https:" && !(local && u.protocol === "http:")) throw new InputError("The zone URL must start with https://.");
    zoneUrl = u.href;
  }
  return {
    key,
    username: str(b.username, "API username"),
    secret: str(b.secret, "API secret"),
    integrationCode: str(b.integrationCode, "integration code"),
    includeInactive: b.includeInactive === true,
    types: typeof b.types === "string" ? b.types.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 20) : [],
    zoneUrl,
  };
}

function readBody(req) {
  return new Promise((ok, fail) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        fail(new Error("too large"));
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", () => ok(Buffer.concat(chunks).toString("utf8")));
    req.on("error", fail);
  });
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function page(nonce, defaultKey) {
  return `<!doctype html>
<html lang="en-AU">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Autotask export · TranTech Phone Planner</title>
<style nonce="${nonce}">
  :root {
    --canvas: #f5f6f9; --surface: #fff; --sunken: #eef0f5; --ink: #0c0e29; --ink-2: #2c3054; --muted: #5a5f83;
    --line: rgb(12 14 41 / 0.09); --line-strong: rgb(12 14 41 / 0.16); --brand: #171b60; --brand-hover: #222781;
    --accent: #00b5ef; --accent-ink: #00739e; --success: #12784a; --success-soft: #e8f5ee; --danger: #b3263a; --danger-soft: #fcebed;
    --radius-control: 8px; --radius-card: 12px; --radius-panel: 14px;
    --shadow-raised: 0 1px 2px rgb(12 14 41 / 0.05), 0 8px 24px rgb(12 14 41 / 0.06);
  }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--canvas); color: var(--ink); font: 14px/1.5 ui-sans-serif, system-ui, "Segoe UI", sans-serif; -webkit-font-smoothing: antialiased; }
  main { max-width: 640px; margin: 0 auto; padding: 40px 16px 64px; }
  .brand { font-weight: 800; letter-spacing: -0.01em; color: var(--brand); font-size: 15px; }
  .brand span { color: var(--accent); }
  h1 { font-size: 24px; line-height: 1.25; margin: 20px 0 6px; font-weight: 600; letter-spacing: -0.01em; }
  .lede { color: var(--ink-2); margin: 0 0 24px; }
  .panel { background: var(--surface); border: 1px solid var(--line); border-radius: var(--radius-panel); box-shadow: var(--shadow-raised); padding: 24px; margin-bottom: 16px; }
  .panel h2 { font-size: 15px; margin: 0 0 4px; font-weight: 600; }
  .panel h2.gap { margin-top: 24px; }
  .panel > p { margin: 0 0 16px; color: var(--muted); font-size: 13px; }
  .field { margin-bottom: 16px; }
  label { display: block; font-size: 13px; font-weight: 500; color: var(--ink-2); margin-bottom: 6px; }
  .opt { color: var(--muted); font-weight: 400; }
  .hint { font-size: 12px; color: var(--muted); margin-top: 4px; }
  input[type=text], input[type=password], input[type=url] { width: 100%; min-height: 40px; border-radius: var(--radius-control); border: 1px solid var(--line-strong); background: var(--surface); padding: 8px 12px; font: inherit; color: var(--ink); }
  input:focus-visible { outline: none; border-color: var(--accent-ink); box-shadow: 0 0 0 3px rgb(0 181 239 / 0.22); }
  input:disabled { background: var(--sunken); color: var(--muted); }
  .mono { font-family: ui-monospace, Consolas, monospace; font-size: 13px; }
  .row { display: grid; gap: 16px; grid-template-columns: 1fr 1fr; }
  @media (max-width: 560px) { .row { grid-template-columns: 1fr; } }
  .check { display: flex; gap: 8px; align-items: center; font-size: 13px; color: var(--ink-2); font-weight: 400; margin: 0; }
  .check input { accent-color: var(--brand); width: 16px; height: 16px; }
  details { border-top: 1px solid var(--line); padding-top: 12px; margin-top: 4px; }
  summary { cursor: pointer; font-size: 13px; color: var(--ink-2); }
  details[open] summary { margin-bottom: 12px; }
  .btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 40px; padding: 0 16px; border-radius: var(--radius-control); font: inherit; font-weight: 500; cursor: pointer; border: 1px solid transparent; }
  .btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .primary { background: var(--brand); color: #fff; }
  .primary:hover { background: var(--brand-hover); }
  .primary:disabled { opacity: 0.6; cursor: default; }
  .secondary { background: var(--surface); color: var(--ink); border-color: var(--line-strong); }
  .secondary:hover { background: var(--sunken); }
  .ghost { background: transparent; color: var(--muted); }
  .actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 8px; }
  .stats { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin: 16px 0 4px; }
  .stat { background: var(--sunken); border-radius: var(--radius-card); padding: 12px 16px; }
  .stat span { display: block; font-size: 13px; color: var(--muted); }
  .stat strong { display: block; font-size: 24px; font-weight: 600; font-variant-numeric: tabular-nums; line-height: 1.2; margin-top: 2px; }
  .steps { list-style: none; padding: 0; margin: 0; font-size: 13px; }
  .steps li { display: flex; gap: 10px; align-items: center; padding: 4px 0; color: var(--muted); }
  .steps li::before { content: ""; width: 8px; height: 8px; border-radius: 50%; border: 1.5px solid var(--line-strong); flex: none; }
  .steps li.now { color: var(--ink); font-weight: 500; }
  .steps li.now::before { border-color: var(--accent); background: var(--accent); animation: pulse 1.2s ease-in-out infinite; }
  .steps li.done { color: var(--ink-2); }
  .steps li.done::before { border-color: var(--success); background: var(--success); }
  @keyframes pulse { 50% { opacity: 0.35; } }
  @media (prefers-reduced-motion: reduce) { .steps li.now::before { animation: none; } }
  .notice { border-radius: var(--radius-card); padding: 12px 16px; font-size: 13px; margin-top: 16px; }
  .notice.danger { background: var(--danger-soft); color: var(--danger); font-weight: 500; }
  .notice.success { background: var(--success-soft); color: var(--success); }
  .notice strong { display: block; font-size: 14px; margin-bottom: 2px; }
  .notice p { margin: 4px 0 0; color: var(--ink-2); }
  [hidden] { display: none !important; }
  .foot { font-size: 12px; color: var(--muted); margin-top: 24px; }
</style>
</head>
<body>
<main>
  <div class="brand">TRAN<span>TECH</span> Phone Planner</div>
  <h1>Export from Autotask</h1>
  <p class="lede">Downloads every company and contact and locks them into one encrypted file for Clients → Autotask directory. Nothing is saved on this computer except that file.</p>

  <form id="form" class="panel" autocomplete="off" novalidate>
    <h2>Server key</h2>
    <p>Copy it from Clients → Autotask directory. It can only lock files for that server, so it's safe to keep here.</p>
    <div class="field">
      <label for="key">Key</label>
      <input id="key" name="key" type="text" class="mono" spellcheck="false" placeholder="ttdk1_…" value="${esc(defaultKey)}" required>
    </div>

    <h2 class="gap">Autotask API user</h2>
    <p>Needs read access to Companies and Contacts. Used for this export only, never saved.</p>
    <div class="field">
      <label for="username">API username</label>
      <input id="username" name="username" type="text" spellcheck="false" autocapitalize="off" required>
    </div>
    <div class="row">
      <div class="field">
        <label for="secret">API secret</label>
        <input id="secret" name="secret" type="password" autocomplete="off" required>
      </div>
      <div class="field">
        <label for="integrationCode">Integration code</label>
        <input id="integrationCode" name="integrationCode" type="password" autocomplete="off" required>
      </div>
    </div>

    <details>
      <summary>Options</summary>
      <div class="field">
        <label class="check"><input id="includeInactive" type="checkbox"> Include inactive companies and contacts</label>
      </div>
      <div class="field">
        <label for="types">Company types <span class="opt">(optional)</span></label>
        <input id="types" type="text" placeholder="e.g. Customer, Prospect">
        <div class="hint">Leave blank for every type.</div>
      </div>
      <div class="field">
        <label for="zoneUrl">Zone URL <span class="opt">(optional)</span></label>
        <input id="zoneUrl" type="url" class="mono" spellcheck="false" placeholder="Found automatically">
      </div>
    </details>

    <div id="formError" class="notice danger" role="alert" hidden></div>
    <div class="actions">
      <button id="go" class="btn primary" type="submit">Export and encrypt</button>
    </div>
  </form>

  <section id="progress" class="panel" hidden aria-live="polite">
    <h2 id="progressTitle">Exporting</h2>
    <ol class="steps">
      <li data-step="zone">Finding your Autotask zone</li>
      <li data-step="download">Downloading companies and contacts</li>
      <li data-step="encrypt">Encrypting</li>
    </ol>
    <div class="stats">
      <div class="stat"><span>Companies</span><strong id="nCompanies">0</strong></div>
      <div class="stat"><span>Contacts</span><strong id="nContacts">0</strong></div>
    </div>
    <div id="done" class="notice success" hidden>
      <strong id="doneTitle"></strong>
      <p id="doneDetail"></p>
      <p>Upload it on Clients → Autotask directory, then delete it from Downloads.</p>
    </div>
    <div id="runError" class="notice danger" role="alert" hidden></div>
    <div class="actions">
      <button id="again" class="btn secondary" type="button" hidden>Download again</button>
      <button id="restart" class="btn ghost" type="button" hidden>Start another export</button>
      <button id="quit" class="btn ghost" type="button" hidden>Close the tool</button>
    </div>
  </section>

  <p class="foot" id="foot">Running on this computer only. It closes itself after 30 idle minutes.</p>
</main>
<script nonce="${nonce}">
(() => {
  const base = location.pathname.replace(/\\/?$/, "/");
  const $ = (id) => document.getElementById(id);
  const form = $("form"), key = $("key");
  const n = (v) => Number(v).toLocaleString("en-AU");
  let blobUrl = null, filename = "";

  try { if (!key.value) key.value = localStorage.getItem("ttdk") || ""; } catch {}

  function showError(el, msg) { el.textContent = msg; el.hidden = false; }
  function setStage(stage) {
    let reached = false;
    for (const li of document.querySelectorAll(".steps li")) {
      li.className = "";
      if (li.dataset.step === stage) { li.className = "now"; reached = true; }
      else if (!reached) li.className = "done";
    }
  }
  function finishSteps() { for (const li of document.querySelectorAll(".steps li")) li.className = "done"; }
  function download() {
    const a = document.createElement("a");
    a.href = blobUrl; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    $("formError").hidden = true;
    const body = {
      key: key.value.trim(), username: $("username").value.trim(), secret: $("secret").value, integrationCode: $("integrationCode").value,
      includeInactive: $("includeInactive").checked, types: $("types").value, zoneUrl: $("zoneUrl").value.trim(),
    };
    const missing = [["key", "server key"], ["username", "API username"], ["secret", "API secret"], ["integrationCode", "integration code"]].find(([k]) => !body[k]);
    if (missing) { showError($("formError"), "Enter the " + missing[1] + "."); $(missing[0]).focus(); return; }
    if (!/^ttdk1_[A-Za-z0-9_-]{43}$/.test(body.key)) { showError($("formError"), "The key should start with ttdk1_. Copy it again from Clients → Autotask directory."); key.focus(); return; }
    try { localStorage.setItem("ttdk", body.key); } catch {}

    for (const el of form.elements) el.disabled = true;
    $("go").textContent = "Exporting…";
    $("progress").hidden = false; $("done").hidden = true; $("runError").hidden = true;
    for (const id of ["again", "restart", "quit"]) $(id).hidden = true;
    $("nCompanies").textContent = "0"; $("nContacts").textContent = "0";
    setStage("zone");
    $("progressTitle").textContent = "Exporting";

    let ok = false;
    try {
      const res = await fetch(base + "export", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!res.ok || !res.body) throw new Error(res.status === 409 ? "An export is already running in another tab." : "The tool didn't respond. Check the terminal it's running in.");
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += value;
        let i;
        while ((i = buf.indexOf("\\n")) >= 0) {
          const msg = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1);
          if (msg.type === "stage") setStage(msg.stage);
          else if (msg.type === "progress") { $("nCompanies").textContent = n(msg.companies); $("nContacts").textContent = n(msg.contacts); }
          else if (msg.type === "error") throw new Error(msg.message);
          else if (msg.type === "done") {
            const bytes = Uint8Array.from(atob(msg.file), (c) => c.charCodeAt(0));
            if (blobUrl) URL.revokeObjectURL(blobUrl);
            blobUrl = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" }));
            filename = msg.filename;
            finishSteps();
            $("nCompanies").textContent = n(msg.companies); $("nContacts").textContent = n(msg.contacts);
            $("doneTitle").textContent = "Saved " + filename;
            $("doneDetail").textContent = n(msg.companies) + " companies and " + n(msg.contacts) + " contacts, encrypted (" + Math.max(1, Math.round(msg.bytes / 1024)) + " KB) in " + msg.seconds.toFixed(1) + "s.";
            $("done").hidden = false;
            $("progressTitle").textContent = "Export finished";
            download();
            ok = true;
          }
        }
      }
      if (!ok) throw new Error("The export ended early. Check the terminal it's running in, then try again.");
      $("secret").value = ""; $("integrationCode").value = "";
    } catch (err) {
      $("progressTitle").textContent = "Export stopped";
      showError($("runError"), err.message || String(err));
    } finally {
      for (const el of form.elements) el.disabled = false;
      $("go").textContent = "Export and encrypt";
      $("again").hidden = !ok; $("restart").hidden = !ok; $("quit").hidden = false;
    }
  });

  $("again").addEventListener("click", download);
  $("restart").addEventListener("click", () => { $("progress").hidden = true; $("secret").focus(); });
  $("quit").addEventListener("click", async () => {
    if (blobUrl) URL.revokeObjectURL(blobUrl);
    try { await fetch(base + "quit", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }); } catch {}
    document.querySelector("main").innerHTML = '<div class="brand">TRAN<span>TECH</span> Phone Planner</div><h1>The export tool has closed</h1><p class="lede">You can close this tab. Double-click <b>Start Autotask Export</b> to start it again.</p>';
  });
})();
</script>
</body>
</html>`;
}

function openBrowser(url) {
  const [cmd, args] =
    process.platform === "win32" ? ["cmd", ["/c", "start", '""', url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
  try {
    spawn(cmd, args, { stdio: "ignore", detached: true, windowsVerbatimArguments: process.platform === "win32" }).unref();
  } catch {
    // The URL is printed too; opening the browser is a convenience.
  }
}

async function main() {
  if (Number(process.versions.node.split(".")[0]) < 20) throw new Error(`This tool needs Node.js 20 or later (this computer has ${process.version}). Install the LTS version from https://nodejs.org.`);
  const argv = process.argv.slice(2);
  const opt = { port: 4781, key: process.env.TRANTECH_DIRECTORY_KEY ?? "", open: true };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--key") opt.key = argv[++i] ?? "";
    else if (argv[i] === "--port") opt.port = Number(argv[++i]);
    else if (argv[i] === "--no-open") opt.open = false;
    else throw new Error(`Unknown option ${argv[i]}. Options: --key, --port, --no-open`);
  }
  if (opt.key) parseRecipientKey(opt.key);
  if (!Number.isInteger(opt.port) || opt.port < 0 || opt.port > 65535) throw new Error("--port must be a port number");

  let ui;
  const stop = async (why) => {
    process.stderr.write(`\n${why}\n`);
    await ui?.close();
    process.exit(0);
  };
  ui = await startExportUi({
    port: opt.port,
    defaultKey: opt.key,
    onIdle: () => stop("Closed after 30 idle minutes."),
    onQuit: () => stop("Closed from the browser."),
  });
  process.on("SIGINT", () => stop("Closed."));
  process.stderr.write(`Autotask export is open at:\n\n  ${ui.url}\n\nThis link only works on this computer, for this run. Press Ctrl+C to stop.\n`);
  if (opt.open) openBrowser(ui.url);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((e) => {
    process.stderr.write(`${e instanceof Error ? e.message : String(e)}\n`);
    process.exit(1);
  });
}
