-- Audio greetings.
--
-- A client can record or upload a greeting instead of typing one. The audio (a few seconds to two
-- minutes, capped at 4 MB) is stored privately in Postgres as bytea. It is never reachable through
-- the Supabase Data API: only the client portal's API routes (trusted server code, scoped to the
-- session's request) and signed-in staff (read-only, via RLS) can touch it.
--
-- Rows are tied to one request. The submitted revision's JSON payload names the audio id, so a
-- referenced recording is never deleted or replaced; superseded drafts are cleaned up on upload.

create table app.greeting_audio (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references app.requests (id) on delete cascade,
  client_id uuid not null references app.clients (id) on delete cascade,
  content_type text not null check (content_type in ('audio/wav', 'audio/mpeg', 'audio/mp4', 'audio/ogg', 'audio/webm')),
  byte_size integer not null check (byte_size > 0 and byte_size <= 4194304),
  -- Reported by the browser from the audio's own metadata. Informational only.
  duration_ms integer check (duration_ms is null or (duration_ms >= 0 and duration_ms <= 600000)),
  source text not null check (source in ('recorded', 'uploaded')),
  original_name text check (original_name is null or length(original_name) <= 200),
  data bytea not null check (octet_length(data) = byte_size),
  created_at timestamptz not null default now()
);
create index greeting_audio_request on app.greeting_audio (request_id, created_at desc);
create index greeting_audio_client on app.greeting_audio (client_id);

alter table app.greeting_audio enable row level security;

-- Staff can listen and download. No staff write access: recordings are the client's words.
grant select on app.greeting_audio to authenticated;
create policy staff_read on app.greeting_audio for select to authenticated using (app.is_staff());
