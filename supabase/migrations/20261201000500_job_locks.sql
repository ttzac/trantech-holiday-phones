-- Lease-based lock so scheduled jobs never overlap, even through a transaction pooler.
create table app.job_locks (
  name text primary key,
  locked_until timestamptz not null default '-infinity',
  holder text
);
alter table app.job_locks enable row level security;
revoke all on app.job_locks from authenticated;
insert into app.job_locks (name) values ('tick');
