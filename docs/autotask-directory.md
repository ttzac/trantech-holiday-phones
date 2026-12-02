# Autotask directory

An encrypted copy of Autotask companies and contacts that administrators search when adding a client. Directory entries are **not clients**: importing creates no clients, sends nothing and appears in no campaign. A client exists only after an administrator picks a company on **Add client**, chooses which contacts to bring across and confirms the invitation email.

## Using it

1. **Clients → Autotask directory**: copy the server's key (`ttdk1_…`). It's a public key. It can lock files for this server but can't open anything, so it's safe to copy around.
2. On a TranTech computer with Node.js 20+, open [`tools/autotask-export`](../tools/autotask-export/README.md) and double-click **Start Autotask Export.cmd**. The folder is self-contained (no `npm install`), so you can copy it to another machine. Your browser opens the export page. Paste the key, enter the Autotask API user's username, secret and integration code, and click **Export and encrypt**. The page shows live counts and the encrypted file arrives as a download. The page listens on 127.0.0.1 only, needs a one-time link, accepts requests only from itself and closes after 30 idle minutes. Credentials are never saved.
   Command-line alternative, from that folder: `node export.mjs --key ttdk1_…`. It prompts for the credentials (hidden) or reads `AUTOTASK_USERNAME`, `AUTOTASK_SECRET` and `AUTOTASK_INTEGRATION_CODE`, and refuses `--secret` on the command line because that would end up in shell history. Options: `--include-inactive`, `--types "Customer,Prospect"`, `--out <file>`, `--zone-url <url>`. From the repository root, `npm.cmd run autotask:export:ui` and `npm.cmd run autotask:export` do the same. Use `npm.cmd` where PowerShell blocks `npm`.
3. Upload the `.ttdir` file on the same page, then delete it. Each upload replaces the directory: new companies are added, changed ones updated, and ones no longer in the export are removed unless they've already been added as a client.
4. **Clients → Add client**: type part of a company name or its Autotask number, pick it, and the business name, state and timezone are filled in. Tick the contacts to add, choose the primary contact, check or correct their email and tick the confirmation. Only the primary contact receives invitations. A company that's already a client shows as unavailable in the search.

The Autotask API user needs read access to Companies and Contacts. The tool fetches both in parallel, 500 records per request (Autotask's maximum), retries throttling (429) and server errors with backoff, and looks up the account's zone automatically.

## Security

| Where | What's stored | Protection |
|---|---|---|
| Export file (`.ttdir`) | Companies and contacts, gzip-compressed JSON | Encrypted to the server's X25519 public key: ephemeral ECDH, HKDF-SHA-256, AES-256-GCM, with the header authenticated. Only the server can open it, and the tool can't read its own output. Altered or damaged files are rejected. |
| Export tool | Credentials and data in memory only | Nothing is written to disk except the encrypted file (mode 600). `*.ttdir` is git-ignored. |
| `app.directory_companies` | `summary_ciphertext` (name, type, town) and `detail_ciphertext` (full record and contacts) | AES-256-GCM per value, with the row and field bound as associated data so ciphertexts can't be swapped between rows. |
| | `source_hash` | HMAC-SHA-256 of the Autotask id, used to match rows across imports. The id itself isn't stored. |
| `app.directory_imports` | Who uploaded, when, and counts | Not sensitive. |

All keys come from one server secret, `DIRECTORY_ENCRYPTION_KEY`, split with HKDF into the import key pair, the at-rest key and the hash key (`src/lib/directory/crypto.ts`). It never reaches the database, so a database dump or backup on its own reveals nothing about the directory. Both tables are readable and writable only by administrators (RLS `app.is_admin()`), and imports are audited.

Search decrypts only the small summaries, on the server, for each query. That stays fast for tens of thousands of companies. Full details are decrypted only for the company an administrator picks.

Once a company is added as a client, the chosen contacts become ordinary client contacts (`app.client_contacts`). Those are stored the same way as every other client, because the app needs to email and display them.

## Rotating the key

Changing `DIRECTORY_ENCRYPTION_KEY` makes the stored directory unreadable: those rows drop out of search. Copy the new key from the directory page, export again and upload. Companies that are already clients stay linked to their old rows. They show again as available until they're re-linked, so check the client list before adding them.
