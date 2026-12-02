-- Autotask company directory.
--
-- Staff export companies and contacts from Autotask with `npm run autotask:export`, which writes an
-- encrypted file (X25519 + AES-256-GCM). Uploading it fills this directory. Directory entries are not
-- clients: staff pick one when adding a client, confirm the contacts and email, and only then is a
-- row created in app.clients.
--
-- Nothing in these tables is readable without DIRECTORY_ENCRYPTION_KEY, which lives only in the
-- server environment: every company and contact detail is AES-256-GCM ciphertext, and rows are
-- matched across imports by a keyed hash (HMAC-SHA-256) of the Autotask id, never the id itself.

create table app.directory_imports (
  id uuid primary key default gen_random_uuid(),
  source text not null default 'autotask' check (source in ('autotask')),
  imported_by uuid references app.staff_profiles (id) on delete set null,
  exported_at timestamptz not null,
  company_count integer not null check (company_count >= 0),
  contact_count integer not null check (contact_count >= 0),
  created_at timestamptz not null default now()
);
create index directory_imports_recent on app.directory_imports (created_at desc);

create table app.directory_companies (
  id uuid primary key default gen_random_uuid(),
  source text not null default 'autotask' check (source in ('autotask')),
  source_hash bytea not null check (length(source_hash) = 32),
  -- Name, type and town only: decrypted for the "Add client" search.
  summary_ciphertext text not null check (length(summary_ciphertext) <= 4000),
  -- Full company record and its contacts: decrypted only when a staff member picks the company.
  detail_ciphertext text not null check (length(detail_ciphertext) <= 4000000),
  key_version smallint not null default 1 check (key_version >= 1),
  import_id uuid not null references app.directory_imports (id) on delete restrict,
  linked_client_id uuid references app.clients (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source, source_hash)
);
create unique index directory_companies_linked on app.directory_companies (linked_client_id) where linked_client_id is not null;
create index directory_companies_import on app.directory_companies (import_id);
create trigger directory_companies_touch before update on app.directory_companies for each row execute function app.touch_updated_at();

alter table app.directory_imports enable row level security;
alter table app.directory_companies enable row level security;

-- Administrators only: adding clients is an administrator task. Imports are an append-only log.
grant select, insert on app.directory_imports to authenticated;
grant select, insert, update, delete on app.directory_companies to authenticated;

create policy admin_read on app.directory_imports for select to authenticated using (app.is_admin());
create policy admin_insert on app.directory_imports for insert to authenticated with check (app.is_admin());

create policy admin_read on app.directory_companies for select to authenticated using (app.is_admin());
create policy admin_insert on app.directory_companies for insert to authenticated with check (app.is_admin());
create policy admin_update on app.directory_companies for update to authenticated using (app.is_admin()) with check (app.is_admin());
create policy admin_delete on app.directory_companies for delete to authenticated using (app.is_admin());
