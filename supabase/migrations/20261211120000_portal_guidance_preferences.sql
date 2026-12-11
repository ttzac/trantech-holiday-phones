-- Whether a customer wants the portal's automatic hints.
--
-- One row per verified contact (the person who proved they hold the invitation), scoped to the
-- client (tenant) they belong to, so one business's choice never reaches another and a colleague's
-- choice never changes yours. No row means the default: hints are on. It stores only this
-- preference. It never holds arrangement data and never affects a request or its draft.
--
-- Like portal_onboarding: RLS on, no policies and no grants to any API role. Only the portal's
-- server code (scoped to the session's contact and client) reads or writes it.

create table app.portal_guidance_preferences (
  contact_id uuid primary key references app.client_contacts (id) on delete cascade,
  client_id uuid not null references app.clients (id) on delete cascade,
  hints_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

create index portal_guidance_preferences_client on app.portal_guidance_preferences (client_id);

alter table app.portal_guidance_preferences enable row level security;
revoke all on app.portal_guidance_preferences from authenticated;
