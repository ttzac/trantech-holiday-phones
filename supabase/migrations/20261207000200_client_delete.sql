-- Administrators may delete a client that has no history (for example one added by mistake). A client
-- that has ever been in a campaign, been invited or made a request is kept: requests, revisions and the
-- audit log are immutable records, so such clients are archived instead.
--
-- Deleting a client removes its contacts, locations, phone systems, trading hours and group
-- memberships through the existing cascades, and unlinks its Autotask directory entry (so it can be
-- added again). Email history stays in the outbox with its client link cleared. Audit events are kept.

create policy admin_delete on app.clients for delete to authenticated using (app.is_admin());

-- Runs only for rows the caller may delete (RLS above). The foreign keys from participants, invitations
-- and requests are `on delete restrict` as well; this gives a clear message and checks before any cascade.
create or replace function app.clients_before_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from app.campaign_participants p where p.client_id = old.id)
     or exists (select 1 from app.invitations i where i.client_id = old.id)
     or exists (select 1 from app.requests r where r.client_id = old.id) then
    raise exception 'client has campaign history and cannot be deleted; archive it instead' using errcode = '23503';
  end if;
  return old;
end $$;

create trigger clients_before_delete before delete on app.clients
  for each row execute function app.clients_before_delete();
