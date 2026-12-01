-- TranTech Phone Planner — core schema
-- All application tables live in the private `app` schema. It is NOT exposed through the
-- Supabase Data API (PostgREST). The Next.js server connects directly to Postgres and runs
-- staff queries as the `authenticated` role with the verified JWT claims, so row-level
-- security applies to every staff read and write. See docs/security.md.

create schema if not exists app;
revoke all on schema app from public;
revoke all on schema app from anon;
grant usage on schema app to authenticated;

-- ─────────────────────────────────────────────────────────────── enums
create type app.staff_role as enum ('admin', 'technician', 'read_only');
create type app.jurisdiction as enum ('ACT', 'NSW', 'NT', 'QLD', 'SA', 'TAS', 'VIC', 'WA');
create type app.campaign_kind as enum ('christmas', 'easter', 'public_holiday', 'shutdown', 'custom');
create type app.campaign_status as enum ('draft', 'scheduled', 'active', 'paused', 'closed', 'archived');
create type app.invitation_status as enum ('not_sent', 'queued', 'sent', 'delivery_failed', 'expired', 'revoked');
create type app.response_status as enum ('awaiting_response', 'in_progress', 'submitted', 'amendment_requested', 'amended', 'withdrawn');
create type app.implementation_status as enum (
  'not_started', 'awaiting_review', 'awaiting_clarification', 'ready_to_configure', 'assigned',
  'configuration_in_progress', 'configured', 'verified', 'completed', 'no_change_required', 'cancelled'
);
create type app.checklist_state as enum ('pending', 'done', 'not_applicable');
create type app.email_status as enum ('queued', 'sending', 'sent', 'delivered', 'failed', 'bounced', 'cancelled', 'not_configured');
create type app.actor_type as enum ('staff', 'client', 'system');

-- ─────────────────────────────────────────────────────────────── helpers
create or replace function app.touch_updated_at() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ─────────────────────────────────────────────────────────────── staff
create table app.staff_profiles (
  id uuid primary key references auth.users (id) on delete restrict,
  email text not null unique check (email = lower(email) and position('@' in email) > 1),
  full_name text not null check (length(trim(full_name)) between 1 and 120),
  role app.staff_role not null default 'technician',
  is_active boolean not null default true,
  deactivated_at timestamptz,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (is_active or deactivated_at is not null)
);
create trigger staff_profiles_touch before update on app.staff_profiles for each row execute function app.touch_updated_at();

-- Returns the caller's role only when they are an active staff member holding an MFA (aal2) session.
create or replace function app.current_staff_role() returns app.staff_role
language sql stable security definer set search_path = '' as $$
  select sp.role
  from app.staff_profiles sp
  where sp.id = auth.uid()
    and sp.is_active
    and coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
$$;
revoke all on function app.current_staff_role() from public;
grant execute on function app.current_staff_role() to authenticated;

create or replace function app.is_staff() returns boolean language sql stable set search_path = '' as $$
  select app.current_staff_role() is not null
$$;
create or replace function app.is_operator() returns boolean language sql stable set search_path = '' as $$
  select app.current_staff_role() in ('admin', 'technician')
$$;
create or replace function app.is_admin() returns boolean language sql stable set search_path = '' as $$
  select app.current_staff_role() = 'admin'
$$;
grant execute on function app.is_staff(), app.is_operator(), app.is_admin() to authenticated;

-- ─────────────────────────────────────────────────────────────── settings (single row)
create table app.settings (
  id smallint primary key default 1 check (id = 1),
  company_name text not null default 'TranTech Computers',
  support_email text not null default 'support@trantech.com.au',
  support_phone text not null default '',
  default_timezone text not null default 'Australia/Brisbane',
  default_jurisdiction app.jurisdiction not null default 'QLD',
  default_response_days int not null default 14 check (default_response_days between 1 and 120),
  invitation_expiry_days int not null default 60 check (invitation_expiry_days between 1 and 365),
  reminder_interval_days int not null default 4 check (reminder_interval_days between 1 and 30),
  max_reminders int not null default 3 check (max_reminders between 0 and 10),
  configuration_lead_days int not null default 3 check (configuration_lead_days between 0 and 30),
  email_from_name text not null default 'TranTech Computers',
  email_from_address text not null default 'phones@trantech.com.au',
  email_reply_to text not null default 'support@trantech.com.au',
  staff_notification_email text not null default '',
  daily_summary_enabled boolean not null default true,
  audit_retention_months int not null default 84 check (audit_retention_months between 12 and 240),
  updated_at timestamptz not null default now(),
  updated_by uuid references app.staff_profiles (id)
);
insert into app.settings (id) values (1);
create trigger settings_touch before update on app.settings for each row execute function app.touch_updated_at();

-- ─────────────────────────────────────────────────────────────── greeting templates
create table app.greeting_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 80),
  call_option text not null check (call_option in ('greeting_only', 'greeting_voicemail', 'forward', 'message_disconnect', 'any')),
  body text not null check (length(body) between 10 and 2000),
  is_default boolean not null default false,
  is_active boolean not null default true,
  sort_order int not null default 100,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references app.staff_profiles (id)
);
create unique index greeting_templates_one_default on app.greeting_templates (call_option) where is_default and is_active;
create trigger greeting_templates_touch before update on app.greeting_templates for each row execute function app.touch_updated_at();

-- ─────────────────────────────────────────────────────────────── clients
create table app.client_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) between 1 and 80),
  created_at timestamptz not null default now()
);

create table app.clients (
  id uuid primary key default gen_random_uuid(),
  business_name text not null check (length(trim(business_name)) between 1 and 160),
  normalized_name text generated always as (lower(regexp_replace(business_name, '[^a-zA-Z0-9]+', '', 'g'))) stored,
  jurisdiction app.jurisdiction not null default 'QLD',
  holiday_region text check (holiday_region is null or length(holiday_region) <= 80),
  timezone text not null default 'Australia/Brisbane' check (timezone like 'Australia/%'),
  maxo_reference text check (maxo_reference is null or length(maxo_reference) <= 120),
  preferred_template_id uuid references app.greeting_templates (id) on delete set null,
  internal_notes text not null default '' check (length(internal_notes) <= 5000),
  is_archived boolean not null default false,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (is_archived = (archived_at is not null))
);
create index clients_normalized_name on app.clients (normalized_name);
create index clients_active_name on app.clients (business_name) where not is_archived;
create trigger clients_touch before update on app.clients for each row execute function app.touch_updated_at();

create table app.client_group_members (
  client_id uuid not null references app.clients (id) on delete cascade,
  group_id uuid not null references app.client_groups (id) on delete cascade,
  primary key (client_id, group_id)
);

create table app.client_contacts (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references app.clients (id) on delete cascade,
  full_name text not null check (length(trim(full_name)) between 1 and 120),
  email text check (email is null or (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  phone text check (phone is null or length(phone) <= 32),
  role_title text check (role_title is null or length(role_title) <= 80),
  is_primary boolean not null default false,
  receives_invitations boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index client_contacts_one_primary on app.client_contacts (client_id) where is_primary;
create index client_contacts_email on app.client_contacts (email);
create trigger client_contacts_touch before update on app.client_contacts for each row execute function app.touch_updated_at();

create table app.client_locations (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references app.clients (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  address text check (address is null or length(address) <= 300),
  jurisdiction app.jurisdiction not null,
  holiday_region text check (holiday_region is null or length(holiday_region) <= 80),
  timezone text not null check (timezone like 'Australia/%'),
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index client_locations_client on app.client_locations (client_id);
create trigger client_locations_touch before update on app.client_locations for each row execute function app.touch_updated_at();

create table app.phone_systems (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references app.clients (id) on delete cascade,
  location_id uuid references app.client_locations (id) on delete set null,
  name text not null check (length(trim(name)) between 1 and 120),
  maxo_reference text check (maxo_reference is null or length(maxo_reference) <= 120),
  phone_numbers text[] not null default '{}' check (cardinality(phone_numbers) <= 50),
  current_arrangement text not null default '' check (length(current_arrangement) <= 2000),
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index phone_systems_client on app.phone_systems (client_id);
create trigger phone_systems_touch before update on app.phone_systems for each row execute function app.touch_updated_at();

-- Normal weekly trading hours. location_id null = whole business.
create table app.trading_hours (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references app.clients (id) on delete cascade,
  location_id uuid references app.client_locations (id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6), -- 0 = Monday
  is_closed boolean not null default false,
  opens time,
  closes time,
  check (is_closed or (opens is not null and closes is not null and opens < closes))
);
create unique index trading_hours_unique on app.trading_hours (client_id, coalesce(location_id, '00000000-0000-0000-0000-000000000000'::uuid), weekday);

-- ─────────────────────────────────────────────────────────────── holidays
create table app.holidays (
  id uuid primary key default gen_random_uuid(),
  jurisdiction app.jurisdiction not null,
  holiday_date date not null,
  name text not null check (length(trim(name)) between 1 and 120),
  regional_note text check (regional_note is null or length(regional_note) <= 200),
  part_day_start time,
  part_day_end time,
  is_substitute boolean not null default false,
  source_name text not null check (length(source_name) between 1 and 200),
  source_url text check (source_url is null or source_url like 'https://%'),
  retrieved_at timestamptz,
  verification_status text not null default 'unverified' check (verification_status in ('verified', 'unverified', 'staff_override')),
  verified_by uuid references app.staff_profiles (id),
  notes text not null default '' check (length(notes) <= 1000),
  is_hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((part_day_start is null) = (part_day_end is null))
);
create unique index holidays_unique on app.holidays (jurisdiction, holiday_date, name);
create index holidays_date on app.holidays (holiday_date);
create trigger holidays_touch before update on app.holidays for each row execute function app.touch_updated_at();

-- ─────────────────────────────────────────────────────────────── campaigns
create table app.campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  kind app.campaign_kind not null,
  status app.campaign_status not null default 'draft',
  period_start date not null,
  period_end date not null,
  response_deadline date,
  invitation_expires_at timestamptz not null,
  send_at timestamptz,
  reminder_interval_days int not null default 4 check (reminder_interval_days between 1 and 30),
  max_reminders int not null default 3 check (max_reminders between 0 and 10),
  reminders_paused boolean not null default false,
  intro_message text not null default '' check (length(intro_message) <= 1000),
  -- Phrase used in greetings: "Our office is closed for {holiday_phrase}".
  holiday_phrase text not null default '' check (length(holiday_phrase) <= 80),
  default_template_id uuid references app.greeting_templates (id) on delete set null,
  duplicated_from uuid references app.campaigns (id) on delete set null,
  created_by uuid references app.staff_profiles (id),
  launched_at timestamptz,
  closed_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (period_end >= period_start),
  check (period_end - period_start <= 120),
  check (response_deadline is null or response_deadline <= period_end)
);
create index campaigns_status on app.campaigns (status, period_start);
create trigger campaigns_touch before update on app.campaigns for each row execute function app.touch_updated_at();

create table app.campaign_holidays (
  campaign_id uuid not null references app.campaigns (id) on delete cascade,
  holiday_id uuid not null references app.holidays (id) on delete restrict,
  primary key (campaign_id, holiday_id)
);

create table app.campaign_participants (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references app.campaigns (id) on delete cascade,
  client_id uuid not null references app.clients (id) on delete restrict,
  -- Empty arrays mean the whole business.
  location_ids uuid[] not null default '{}',
  phone_system_ids uuid[] not null default '{}',
  recipient_contact_id uuid references app.client_contacts (id) on delete set null,
  is_excluded boolean not null default false,
  created_at timestamptz not null default now(),
  unique (campaign_id, client_id)
);
create index campaign_participants_client on app.campaign_participants (client_id);

-- ─────────────────────────────────────────────────────────────── invitations
create table app.invitations (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references app.campaign_participants (id) on delete restrict,
  campaign_id uuid not null references app.campaigns (id) on delete restrict,
  client_id uuid not null references app.clients (id) on delete restrict,
  token_hash bytea not null unique,            -- HMAC-SHA256(token, INVITATION_TOKEN_PEPPER)
  token_ciphertext text not null,              -- AES-256-GCM(token) so staff can re-copy the link; never logged
  token_hint text not null check (length(token_hint) = 4),
  status app.invitation_status not null default 'not_sent',
  expires_at timestamptz not null,
  revoked_at timestamptz,
  revoked_reason text check (revoked_reason is null or length(revoked_reason) <= 300),
  replaced_by uuid references app.invitations (id),
  sent_at timestamptz,
  delivered_at timestamptz,
  first_passive_access_at timestamptz,
  last_passive_access_at timestamptz,
  passive_access_count int not null default 0,
  first_interaction_at timestamptz,
  last_interaction_at timestamptz,
  reminders_sent int not null default 0,
  last_reminder_at timestamptz,
  created_by uuid references app.staff_profiles (id),
  created_at timestamptz not null default now(),
  check ((status = 'revoked') = (revoked_at is not null))
);
-- Only one live invitation per participant. Revoked invitations are kept for history.
create unique index invitations_one_live on app.invitations (participant_id) where status <> 'revoked';
create index invitations_campaign on app.invitations (campaign_id, status);

create table app.invitation_events (
  id bigint generated always as identity primary key,
  invitation_id uuid not null references app.invitations (id) on delete cascade,
  kind text not null check (kind in (
    'created', 'queued', 'sent', 'delivered', 'delivery_failed', 'bounced', 'passive_access',
    'interaction', 'session_started', 'draft_saved', 'submitted', 'revoked', 'rotated', 'expired', 'link_copied'
  )),
  occurred_at timestamptz not null default now(),
  detail jsonb not null default '{}'::jsonb,
  client_fingerprint text -- coarse, hashed; never a raw IP address
);
create index invitation_events_invitation on app.invitation_events (invitation_id, occurred_at desc);

create table app.client_sessions (
  id uuid primary key default gen_random_uuid(),
  invitation_id uuid not null references app.invitations (id) on delete cascade,
  session_hash bytea not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index client_sessions_invitation on app.client_sessions (invitation_id);

-- ─────────────────────────────────────────────────────────────── requests
create table app.requests (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique check (reference ~ '^TT-[0-9A-Z]{4}-[0-9A-Z]{4}$'),
  participant_id uuid not null unique references app.campaign_participants (id) on delete restrict,
  campaign_id uuid not null references app.campaigns (id) on delete restrict,
  client_id uuid not null references app.clients (id) on delete restrict,
  response_status app.response_status not null default 'awaiting_response',
  implementation_status app.implementation_status not null default 'not_started',
  draft jsonb,
  draft_version int not null default 0,
  draft_updated_at timestamptz,
  current_revision_id uuid,
  revision_count int not null default 0,
  first_submitted_at timestamptz,
  last_submitted_at timestamptz,
  assigned_to uuid references app.staff_profiles (id) on delete set null,
  maxo_reference text check (maxo_reference is null or length(maxo_reference) <= 200),
  verification_notes text not null default '' check (length(verification_notes) <= 4000),
  outstanding_actions text not null default '' check (length(outstanding_actions) <= 4000),
  clarification_message text check (clarification_message is null or length(clarification_message) <= 2000),
  risk_flags text[] not null default '{}',
  needs_reverification boolean not null default false,
  closure_starts_at timestamptz,  -- earliest closure start across the current revision (for scheduling)
  closure_ends_at timestamptz,    -- latest return-to-normal across the current revision
  verified_at timestamptz,
  verified_by uuid references app.staff_profiles (id),
  completed_at timestamptz,
  completed_by uuid references app.staff_profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (response_status in ('awaiting_response', 'in_progress') or current_revision_id is not null or response_status = 'withdrawn')
);
create index requests_campaign on app.requests (campaign_id, implementation_status);
create index requests_client on app.requests (client_id);
create index requests_assigned on app.requests (assigned_to) where assigned_to is not null;
create index requests_closure on app.requests (closure_starts_at) where closure_starts_at is not null;
create trigger requests_touch before update on app.requests for each row execute function app.touch_updated_at();

create table app.request_revisions (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references app.requests (id) on delete restrict,
  revision_number int not null check (revision_number > 0),
  schema_version int not null default 1,
  payload jsonb not null,
  greeting_text text not null default '' check (length(greeting_text) <= 2000),
  greeting_template_id uuid references app.greeting_templates (id) on delete set null,
  call_option text not null,
  forward_number text,
  is_material_change boolean not null default true,
  idempotency_key uuid not null unique,
  submitted_by app.actor_type not null default 'client',
  submitted_by_staff uuid references app.staff_profiles (id),
  submitted_at timestamptz not null default now(),
  unique (request_id, revision_number)
);
alter table app.requests add constraint requests_current_revision_fk
  foreign key (current_revision_id) references app.request_revisions (id) deferrable initially deferred;

-- Normalised closure periods of each revision so staff can query upcoming closures.
create table app.closure_periods (
  id uuid primary key default gen_random_uuid(),
  revision_id uuid not null references app.request_revisions (id) on delete cascade,
  request_id uuid not null references app.requests (id) on delete cascade,
  kind text not null check (kind in ('closed', 'reduced_hours')),
  location_id uuid references app.client_locations (id) on delete set null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  timezone text not null,
  local_start_date date not null,
  local_end_date date not null,
  daily_open time,
  daily_close time,
  label text,
  check (ends_at > starts_at),
  check (kind = 'closed' or (daily_open is not null and daily_close is not null))
);
create index closure_periods_request on app.closure_periods (request_id);
create index closure_periods_starts on app.closure_periods (starts_at);

-- ─────────────────────────────────────────────────────────────── technician workflow
create table app.checklist_items (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references app.requests (id) on delete cascade,
  revision_id uuid not null references app.request_revisions (id) on delete cascade,
  key text not null,
  label text not null,
  sort_order int not null,
  state app.checklist_state not null default 'pending',
  completed_by uuid references app.staff_profiles (id),
  completed_at timestamptz,
  note text check (note is null or length(note) <= 500),
  unique (revision_id, key),
  check ((state = 'pending') = (completed_at is null))
);
create index checklist_items_request on app.checklist_items (request_id, revision_id);

create table app.request_notes (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references app.requests (id) on delete cascade,
  author_id uuid not null references app.staff_profiles (id),
  body text not null check (length(trim(body)) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index request_notes_request on app.request_notes (request_id, created_at);

create table app.status_history (
  id bigint generated always as identity primary key,
  request_id uuid not null references app.requests (id) on delete cascade,
  track text not null check (track in ('response', 'implementation')),
  from_status text,
  to_status text not null,
  actor_type app.actor_type not null,
  actor_id uuid,
  revision_id uuid references app.request_revisions (id),
  reason text check (reason is null or length(reason) <= 1000),
  created_at timestamptz not null default now()
);
create index status_history_request on app.status_history (request_id, created_at);

create table app.follow_up_tasks (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references app.requests (id) on delete cascade,
  kind text not null check (kind in ('restore_normal', 'other')),
  title text not null check (length(title) between 1 and 200),
  due_at timestamptz not null,
  status text not null default 'open' check (status in ('open', 'done', 'cancelled')),
  assigned_to uuid references app.staff_profiles (id) on delete set null,
  completed_by uuid references app.staff_profiles (id),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (request_id, kind, due_at)
);
create index follow_up_tasks_due on app.follow_up_tasks (due_at) where status = 'open';

-- ─────────────────────────────────────────────────────────────── email + jobs
create table app.email_outbox (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in (
    'invitation', 'reminder', 'submission_confirmation', 'staff_new_request', 'clarification_request',
    'amendment_confirmation', 'configuration_reminder', 'completion_confirmation', 'restoration_reminder',
    'daily_summary', 'staff_invite'
  )),
  dedupe_key text not null unique,
  to_email text not null,
  to_name text,
  subject text not null,
  params jsonb not null default '{}'::jsonb,  -- template variables; never contains invitation tokens
  status app.email_status not null default 'queued',
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  provider_message_id text unique,
  last_error text,
  campaign_id uuid references app.campaigns (id) on delete set null,
  invitation_id uuid references app.invitations (id) on delete set null,
  request_id uuid references app.requests (id) on delete set null,
  client_id uuid references app.clients (id) on delete set null,
  created_by uuid references app.staff_profiles (id),
  sent_at timestamptz,
  delivered_at timestamptz,
  failed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index email_outbox_pending on app.email_outbox (next_attempt_at) where status in ('queued', 'sending');
create index email_outbox_invitation on app.email_outbox (invitation_id);
create trigger email_outbox_touch before update on app.email_outbox for each row execute function app.touch_updated_at();

create table app.email_events (
  id bigint generated always as identity primary key,
  outbox_id uuid references app.email_outbox (id) on delete cascade,
  provider_event_id text unique,
  event_type text not null,
  occurred_at timestamptz not null default now(),
  detail jsonb not null default '{}'::jsonb
);

create table app.job_runs (
  id bigint generated always as identity primary key,
  job text not null,
  trigger text not null check (trigger in ('schedule', 'manual')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running', 'succeeded', 'failed', 'skipped')),
  stats jsonb not null default '{}'::jsonb,
  error text
);
create index job_runs_started on app.job_runs (started_at desc);

create table app.rate_limits (
  bucket text not null,
  window_start timestamptz not null,
  hits int not null default 0,
  primary key (bucket, window_start)
);

-- ─────────────────────────────────────────────────────────────── audit (append-only)
create table app.audit_events (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_type app.actor_type not null,
  actor_id uuid,
  actor_label text,
  action text not null check (action ~ '^[a-z_]+\.[a-z_]+$'),
  entity_type text not null,
  entity_id uuid,
  client_id uuid,
  summary text not null check (length(summary) <= 500),
  metadata jsonb not null default '{}'::jsonb
);
create index audit_events_occurred on app.audit_events (occurred_at desc);
create index audit_events_entity on app.audit_events (entity_type, entity_id);
create index audit_events_client on app.audit_events (client_id) where client_id is not null;

create or replace function app.audit_events_immutable() returns trigger language plpgsql as $$
begin
  -- Retention purges run as the table owner with app.allow_audit_purge set for the transaction.
  if tg_op = 'DELETE' and current_setting('app.allow_audit_purge', true) = 'on' then
    return old;
  end if;
  raise exception 'audit events are append-only' using errcode = '42501';
end $$;
create trigger audit_events_no_update before update or delete on app.audit_events
  for each row execute function app.audit_events_immutable();

-- Staff code writes audit rows through this function so RLS can stay insert-free on the table.
create or replace function app.write_audit(
  p_action text, p_entity_type text, p_entity_id uuid, p_client_id uuid, p_summary text, p_metadata jsonb default '{}'::jsonb
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_label text;
begin
  if app.current_staff_role() is null then
    raise exception 'not authorised' using errcode = '42501';
  end if;
  select sp.full_name into v_label from app.staff_profiles sp where sp.id = auth.uid();
  insert into app.audit_events (actor_type, actor_id, actor_label, action, entity_type, entity_id, client_id, summary, metadata)
  values ('staff', auth.uid(), v_label, p_action, p_entity_type, p_entity_id, p_client_id, p_summary, coalesce(p_metadata, '{}'::jsonb));
end $$;
revoke all on function app.write_audit(text, text, uuid, uuid, text, jsonb) from public;
grant execute on function app.write_audit(text, text, uuid, uuid, text, jsonb) to authenticated;
