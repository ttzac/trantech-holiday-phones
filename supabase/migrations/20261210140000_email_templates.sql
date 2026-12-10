-- Custom email templates.
--
-- Administrators can replace the built-in HTML of a client-facing email with their own design
-- (usually written by an AI assistant and pasted in). One row per email kind: when `enabled`, the
-- sender renders this HTML (with {{variables}} filled in) instead of the built-in layout; when there
-- is no row, or it is switched off, the built-in layout is used. Every save is kept in
-- email_template_versions so a bad paste can be rolled back.
--
-- Only administrators read or write these through the app. The email sender reads them with the
-- server's own connection, never through a client role.

create table app.email_templates (
  kind text primary key check (kind in (
    'invitation', 'reminder', 'holiday_notice', 'verification_code', 'clarification_request',
    'submission_confirmation', 'amendment_confirmation', 'completion_confirmation')),
  subject text not null default '' check (char_length(subject) <= 300),
  html text not null check (char_length(html) between 1 and 200000),
  enabled boolean not null default true,
  updated_by uuid references app.staff_profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table app.email_template_versions (
  id uuid primary key default gen_random_uuid(),
  kind text not null references app.email_templates (kind) on delete cascade,
  subject text not null,
  html text not null,
  saved_by uuid references app.staff_profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index email_template_versions_kind on app.email_template_versions (kind, created_at desc);

create trigger email_templates_touch before update on app.email_templates for each row execute function app.touch_updated_at();

alter table app.email_templates enable row level security;
alter table app.email_template_versions enable row level security;

grant select, insert, update, delete on app.email_templates to authenticated;
grant select, insert, delete on app.email_template_versions to authenticated;

create policy admin_read on app.email_templates for select to authenticated using (app.is_admin());
create policy admin_insert on app.email_templates for insert to authenticated with check (app.is_admin());
create policy admin_update on app.email_templates for update to authenticated using (app.is_admin()) with check (app.is_admin());
create policy admin_delete on app.email_templates for delete to authenticated using (app.is_admin());

create policy admin_read on app.email_template_versions for select to authenticated using (app.is_admin());
create policy admin_insert on app.email_template_versions for insert to authenticated with check (app.is_admin());
create policy admin_delete on app.email_template_versions for delete to authenticated using (app.is_admin());
