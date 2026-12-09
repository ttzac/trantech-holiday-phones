-- TranTech's own business: normal weekly hours, holiday arrangements, call handling and greeting.
--
-- This is staff-only configuration. Nothing here is reachable from the client portal (portal code
-- never queries these tables) or through the Data API. It deliberately reuses the portal's draft
-- shape (`draft` is parsed with the same zod `draftSchema` as a client's request: periods, call
-- option, greeting) so the same scheduling engine, calendar and editing dialogs serve both. There is
-- no fake client account and no invitation: authorised staff save directly.
--
-- "Saved" is not "applied": `applied_revision` is set only when a technician records that the
-- revision was configured in Maxo by hand. The app never changes the phone system itself.

create table app.own_plan (
  id smallint primary key default 1 check (id = 1),
  draft jsonb not null default '{}'::jsonb,
  draft_version int not null default 0,
  -- Highest saved revision a technician has recorded as applied in Maxo (null = none yet).
  applied_revision int,
  applied_by uuid references app.staff_profiles (id),
  applied_at timestamptz,
  updated_by uuid references app.staff_profiles (id),
  updated_at timestamptz not null default now()
);
insert into app.own_plan (id) values (1);

-- Every saved version is kept, so previous TranTech arrangements can be viewed.
create table app.own_plan_revisions (
  id uuid primary key default gen_random_uuid(),
  revision_number int not null unique,
  payload jsonb not null,
  note text check (note is null or length(note) <= 500),
  saved_by uuid references app.staff_profiles (id),
  saved_at timestamptz not null default now()
);

-- Normal weekly hours. A missing weekday means "not configured" (never guessed). One window per day.
create table app.own_hours (
  weekday smallint primary key check (weekday between 0 and 6), -- 0 = Monday, as app.trading_hours
  is_closed boolean not null default false,
  opens time,
  closes time,
  updated_by uuid references app.staff_profiles (id),
  updated_at timestamptz not null default now(),
  check (is_closed or (opens is not null and closes is not null and opens < closes))
);

-- TranTech's own recorded/uploaded greeting. Same limits as client greetings.
create table app.own_greeting_audio (
  id uuid primary key default gen_random_uuid(),
  content_type text not null check (content_type in ('audio/wav', 'audio/mpeg', 'audio/mp4', 'audio/ogg', 'audio/webm')),
  byte_size integer not null check (byte_size > 0 and byte_size <= 4194304),
  duration_ms integer check (duration_ms is null or (duration_ms >= 0 and duration_ms <= 600000)),
  source text not null check (source in ('recorded', 'uploaded')),
  original_name text check (original_name is null or length(original_name) <= 200),
  data bytea not null check (octet_length(data) = byte_size),
  created_by uuid references app.staff_profiles (id),
  created_at timestamptz not null default now()
);

alter table app.own_plan enable row level security;
alter table app.own_plan_revisions enable row level security;
alter table app.own_hours enable row level security;
alter table app.own_greeting_audio enable row level security;

grant select, update on app.own_plan to authenticated;
grant select, insert on app.own_plan_revisions to authenticated;
grant select, insert, update, delete on app.own_hours to authenticated;
grant select, insert on app.own_greeting_audio to authenticated;

-- Any staff member can read; technicians and admins can change (read-only staff cannot).
create policy staff_read on app.own_plan for select to authenticated using (app.is_staff());
create policy operator_update on app.own_plan for update to authenticated using (app.is_operator()) with check (app.is_operator());
create policy staff_read on app.own_plan_revisions for select to authenticated using (app.is_staff());
create policy operator_insert on app.own_plan_revisions for insert to authenticated with check (app.is_operator());
create policy staff_read on app.own_hours for select to authenticated using (app.is_staff());
create policy operator_write on app.own_hours for all to authenticated using (app.is_operator()) with check (app.is_operator());
create policy staff_read on app.own_greeting_audio for select to authenticated using (app.is_staff());
create policy operator_insert on app.own_greeting_audio for insert to authenticated with check (app.is_operator());
