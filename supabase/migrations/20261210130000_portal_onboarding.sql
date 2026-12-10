-- Where a customer is in the portal's guided tour.
--
-- One row per client, so the tour is not repeated for each campaign or each person at the same
-- business. It records only the tour (never arrangement data, which lives on the request), and a
-- completed or dismissed tour is never reopened automatically. `tour_version` is stored so a future
-- tour can tell which one was seen.
--
-- Like client_sessions and rate_limits: RLS on, no policies and no grants to any API role. Only the
-- portal's server code (scoped to the session's client) reads or writes it.

create table app.portal_onboarding (
  client_id uuid primary key references app.clients (id) on delete cascade,
  tour_version int not null check (tour_version >= 1),
  status text not null check (status in ('in_progress', 'completed', 'dismissed')),
  step int not null default 0 check (step between 0 and 20),
  last_completed_step int not null default -1 check (last_completed_step between -1 and 20),
  updated_at timestamptz not null default now()
);

alter table app.portal_onboarding enable row level security;
revoke all on app.portal_onboarding from authenticated;
