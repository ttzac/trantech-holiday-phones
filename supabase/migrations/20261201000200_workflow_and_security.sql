-- TranTech Phone Planner — request state machine, guards and row-level security.

-- ─────────────────────────────────────────────────────────────── status transitions
create or replace function app.response_transition_allowed(p_from app.response_status, p_to app.response_status)
returns boolean language sql immutable as $$
  select case p_from
    when 'awaiting_response'   then p_to in ('in_progress', 'submitted', 'withdrawn')
    when 'in_progress'         then p_to in ('submitted', 'withdrawn')
    when 'submitted'           then p_to in ('amendment_requested', 'amended', 'withdrawn')
    when 'amendment_requested' then p_to in ('amended', 'withdrawn')
    when 'amended'             then p_to in ('amendment_requested', 'withdrawn')
    when 'withdrawn'           then p_to in ('in_progress', 'submitted')
    else false
  end
$$;

create or replace function app.implementation_transition_allowed(p_from app.implementation_status, p_to app.implementation_status)
returns boolean language sql immutable as $$
  select case
    -- A client submission or amendment always (re)enters staff review.
    when p_to = 'awaiting_review' then p_from <> 'awaiting_review'
    else case p_from
      when 'not_started'               then p_to in ('cancelled')
      when 'awaiting_review'           then p_to in ('awaiting_clarification', 'ready_to_configure', 'assigned', 'no_change_required', 'cancelled')
      when 'awaiting_clarification'    then p_to in ('ready_to_configure', 'assigned', 'cancelled')
      when 'ready_to_configure'        then p_to in ('assigned', 'configuration_in_progress', 'awaiting_clarification', 'cancelled')
      when 'assigned'                  then p_to in ('ready_to_configure', 'configuration_in_progress', 'awaiting_clarification', 'cancelled')
      when 'configuration_in_progress' then p_to in ('configured', 'assigned', 'awaiting_clarification', 'cancelled')
      when 'configured'                then p_to in ('verified', 'configuration_in_progress', 'awaiting_clarification', 'cancelled')
      when 'verified'                  then p_to in ('completed', 'configuration_in_progress', 'cancelled')
      when 'completed'                 then p_to in ('configuration_in_progress')
      when 'no_change_required'        then p_to in ('cancelled')
      when 'cancelled'                 then false
      else false
    end
  end
$$;

create or replace function app.requests_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_actor_type app.actor_type;
  v_actor_id uuid;
  v_reason text := nullif(current_setting('app.status_reason', true), '');
  v_pending int;
  v_pending_excl_verify int;
  v_items int;
begin
  if auth.uid() is not null then
    v_actor_type := 'staff';
    v_actor_id := auth.uid();
  else
    v_actor_type := coalesce(nullif(current_setting('app.actor_type', true), ''), 'system')::app.actor_type;
    v_actor_id := nullif(current_setting('app.actor_id', true), '')::uuid;
  end if;

  if tg_op = 'UPDATE' then
    -- Identity of a request never changes.
    if new.participant_id <> old.participant_id or new.campaign_id <> old.campaign_id
       or new.client_id <> old.client_id or new.reference <> old.reference then
      raise exception 'request identity is immutable' using errcode = '42501';
    end if;

    if new.response_status is distinct from old.response_status then
      if not app.response_transition_allowed(old.response_status, new.response_status) then
        raise exception 'invalid response transition % -> %', old.response_status, new.response_status using errcode = '23514';
      end if;
      insert into app.status_history (request_id, track, from_status, to_status, actor_type, actor_id, revision_id, reason)
      values (new.id, 'response', old.response_status::text, new.response_status::text, v_actor_type, v_actor_id, new.current_revision_id, v_reason);
    end if;

    if new.implementation_status is distinct from old.implementation_status then
      if not app.implementation_transition_allowed(old.implementation_status, new.implementation_status) then
        raise exception 'invalid implementation transition % -> %', old.implementation_status, new.implementation_status using errcode = '23514';
      end if;

      -- Clients may only move a request back into review (by submitting). Every other move is staff-only.
      if v_actor_type <> 'staff' and new.implementation_status <> 'awaiting_review' then
        raise exception 'only staff can change implementation status' using errcode = '42501';
      end if;

      if new.implementation_status in ('configured', 'verified', 'completed') then
        select count(*),
               count(*) filter (where state = 'pending'),
               count(*) filter (where state = 'pending' and key <> 'configuration_verified')
          into v_items, v_pending, v_pending_excl_verify
          from app.checklist_items
         where request_id = new.id and revision_id = new.current_revision_id;
        if v_items = 0 then
          raise exception 'checklist has not been created for the current revision' using errcode = '23514';
        end if;
        if new.implementation_status = 'configured' and v_pending_excl_verify > 0 then
          raise exception 'complete the configuration checklist before marking configured' using errcode = '23514';
        end if;
        if new.implementation_status in ('verified', 'completed') and v_pending > 0 then
          raise exception 'every applicable checklist item must be done before verification' using errcode = '23514';
        end if;
      end if;

      if new.implementation_status = 'verified' then
        new.verified_at := now();
        new.verified_by := v_actor_id;
        new.needs_reverification := false;
      end if;
      if new.implementation_status = 'completed' then
        if new.needs_reverification then
          raise exception 'request was amended after verification and must be verified again' using errcode = '23514';
        end if;
        new.completed_at := now();
        new.completed_by := v_actor_id;
      end if;
      if old.implementation_status = 'completed' then
        if v_reason is null then
          raise exception 'a reason is required to reopen a completed request' using errcode = '23514';
        end if;
        new.completed_at := null;
        new.completed_by := null;
      end if;

      insert into app.status_history (request_id, track, from_status, to_status, actor_type, actor_id, revision_id, reason)
      values (new.id, 'implementation', old.implementation_status::text, new.implementation_status::text, v_actor_type, v_actor_id, new.current_revision_id, v_reason);
    end if;
  end if;
  return new;
end $$;

create trigger requests_guard before update on app.requests for each row execute function app.requests_guard();

-- Revisions are immutable once written.
create or replace function app.revisions_immutable() returns trigger language plpgsql as $$
begin
  raise exception 'request revisions are immutable' using errcode = '42501';
end $$;
create trigger request_revisions_immutable before update or delete on app.request_revisions
  for each row execute function app.revisions_immutable();

-- Checklist items record who completed them.
create or replace function app.checklist_guard() returns trigger language plpgsql as $$
begin
  if new.state <> old.state then
    if new.state = 'pending' then
      new.completed_at := null;
      new.completed_by := null;
    else
      new.completed_at := now();
      new.completed_by := coalesce(auth.uid(), new.completed_by);
    end if;
  end if;
  if new.request_id <> old.request_id or new.revision_id <> old.revision_id or new.key <> old.key then
    raise exception 'checklist identity is immutable' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger checklist_items_guard before update on app.checklist_items for each row execute function app.checklist_guard();

-- Invitations: once revoked, they stay revoked.
create or replace function app.invitations_guard() returns trigger language plpgsql as $$
begin
  if old.status = 'revoked' and new.status <> 'revoked' then
    raise exception 'a revoked invitation cannot be reactivated' using errcode = '23514';
  end if;
  if new.token_hash <> old.token_hash or new.participant_id <> old.participant_id then
    raise exception 'invitation identity is immutable' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger invitations_guard before update on app.invitations for each row execute function app.invitations_guard();

-- ─────────────────────────────────────────────────────────────── row-level security
do $$
declare t text;
begin
  foreach t in array array[
    'staff_profiles','settings','greeting_templates','client_groups','clients','client_group_members','client_contacts',
    'client_locations','phone_systems','trading_hours','holidays','campaigns','campaign_holidays','campaign_participants',
    'invitations','invitation_events','client_sessions','requests','request_revisions','closure_periods','checklist_items',
    'request_notes','status_history','follow_up_tasks','email_outbox','email_events','job_runs','rate_limits','audit_events'
  ] loop
    -- Enabled (not forced): the migration owner used by trusted server jobs bypasses RLS,
    -- while every staff request runs as `authenticated` and is fully subject to these policies.
    execute format('alter table app.%I enable row level security', t);
  end loop;
end $$;

-- Table privileges are granted only where RLS should then filter rows. Sensitive tables
-- (client_sessions, rate_limits, job_locks) are never granted to any API role.
do $$
declare t text;
begin
  foreach t in array array[
    'staff_profiles','settings','greeting_templates','client_groups','clients','client_group_members','client_contacts',
    'client_locations','phone_systems','trading_hours','holidays','campaigns','campaign_holidays','campaign_participants',
    'invitations','invitation_events','requests','request_revisions','closure_periods','checklist_items','request_notes',
    'follow_up_tasks','email_outbox'
  ] loop
    execute format('grant select, insert, update, delete on app.%I to authenticated', t);
  end loop;
  foreach t in array array['status_history','email_events','job_runs','audit_events'] loop
    execute format('grant select on app.%I to authenticated', t);
  end loop;
end $$;
grant usage on all sequences in schema app to authenticated;

-- Readable by any active MFA-verified staff member (including read-only).
do $$
declare t text;
begin
  foreach t in array array[
    'staff_profiles','settings','greeting_templates','client_groups','clients','client_group_members','client_contacts',
    'client_locations','phone_systems','trading_hours','holidays','campaigns','campaign_holidays','campaign_participants',
    'invitations','invitation_events','requests','request_revisions','closure_periods','checklist_items','request_notes',
    'status_history','follow_up_tasks','email_outbox','email_events'
  ] loop
    execute format('create policy staff_read on app.%I for select to authenticated using (app.is_staff())', t);
  end loop;
end $$;

-- Operational data writable by administrators and technicians.
do $$
declare t text;
begin
  foreach t in array array[
    'greeting_templates','holidays','campaigns','campaign_holidays','campaign_participants','invitations','invitation_events',
    'requests','request_revisions','closure_periods','checklist_items','follow_up_tasks','email_outbox'
  ] loop
    execute format('create policy operator_insert on app.%I for insert to authenticated with check (app.is_operator())', t);
    execute format('create policy operator_update on app.%I for update to authenticated using (app.is_operator()) with check (app.is_operator())', t);
  end loop;
end $$;
create policy operator_delete on app.campaign_holidays for delete to authenticated using (app.is_operator());
create policy operator_delete on app.campaign_participants for delete to authenticated
  using (app.is_operator() and exists (select 1 from app.campaigns c where c.id = campaign_id and c.status = 'draft'));
create policy operator_delete on app.closure_periods for delete to authenticated using (app.is_operator());

-- Notes are attributed to their author and can't be edited afterwards.
create policy operator_insert on app.request_notes for insert to authenticated
  with check (app.is_operator() and author_id = auth.uid());

-- Client directory, settings and staff are administrator-only for writes.
do $$
declare t text;
begin
  foreach t in array array[
    'client_groups','clients','client_group_members','client_contacts','client_locations','phone_systems','trading_hours'
  ] loop
    execute format('create policy admin_insert on app.%I for insert to authenticated with check (app.is_admin())', t);
    execute format('create policy admin_update on app.%I for update to authenticated using (app.is_admin()) with check (app.is_admin())', t);
    -- Clients themselves are archived, never deleted.
    if t <> 'clients' then
      execute format('create policy admin_delete on app.%I for delete to authenticated using (app.is_admin())', t);
    end if;
  end loop;
end $$;

create policy admin_update on app.settings for update to authenticated using (app.is_admin()) with check (app.is_admin());
create policy admin_update on app.staff_profiles for update to authenticated using (app.is_admin()) with check (app.is_admin());
create policy admin_insert on app.staff_profiles for insert to authenticated with check (app.is_admin());
-- Staff may record their own last-seen time only through the server (owner connection), so no self-update policy.

create policy admin_read on app.audit_events for select to authenticated using (app.is_admin());
create policy admin_read on app.job_runs for select to authenticated using (app.is_admin());

-- Prevent an administrator from removing the last active administrator.
create or replace function app.keep_one_admin() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (old.role = 'admin' and old.is_active) and (new.role <> 'admin' or not new.is_active) then
    if not exists (select 1 from app.staff_profiles where role = 'admin' and is_active and id <> old.id) then
      raise exception 'at least one active administrator is required' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
create trigger staff_profiles_keep_admin before update on app.staff_profiles for each row execute function app.keep_one_admin();
