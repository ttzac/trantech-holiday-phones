-- Administrators may delete a campaign that no client has started a request in (for example one
-- created by mistake, or a test). Anything with client data is kept: request revisions and the audit
-- log are immutable, so such campaigns are closed and archived instead.
--
-- Deleting a campaign removes its holidays, participants and invitations (and, through existing
-- cascades, invitation events, client sessions and sign-in codes). Queued emails are cancelled; email
-- history stays in the outbox with its campaign and invitation links cleared. Audit events are kept.

create policy admin_delete on app.campaigns for delete to authenticated using (app.is_admin());

-- Runs only for rows the caller may delete (RLS above), then does the clean-up the caller has no
-- direct rights to: invitations have no delete policy, so they can only go with their campaign.
create or replace function app.campaigns_before_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from app.requests r where r.campaign_id = old.id) then
    raise exception 'campaign has client requests and cannot be deleted; archive it instead' using errcode = '23503';
  end if;
  update app.email_outbox set status = 'cancelled'
   where status = 'queued'
     and (campaign_id = old.id or invitation_id in (select i.id from app.invitations i where i.campaign_id = old.id));
  delete from app.invitations where campaign_id = old.id;
  return old;
end $$;

create trigger campaigns_before_delete before delete on app.campaigns
  for each row execute function app.campaigns_before_delete();
