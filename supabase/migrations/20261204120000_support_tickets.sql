-- Support tickets: emails to the support mailbox (which raises a helpdesk ticket) when a request is
-- submitted or changed, and on a timer before each Maxo change is due (activate, switch, restore).
-- Off until an administrator turns it on in Settings, so deploying this sends nothing.

alter table app.settings
  add column support_tickets_enabled boolean not null default false,
  add column support_ticket_email text not null default ''
    check (support_ticket_email = '' or (support_ticket_email = lower(support_ticket_email) and position('@' in support_ticket_email) > 1)),
  add column ticket_on_submission boolean not null default true,
  add column ticket_activation_lead_hours int not null default 24 check (ticket_activation_lead_hours between 1 and 336),
  add column ticket_restore_lead_hours int not null default 24 check (ticket_restore_lead_hours between 1 and 336);

-- Start from the support address already configured, rather than a hardcoded one.
update app.settings set support_ticket_email = lower(support_email) where id = 1;

alter table app.email_outbox drop constraint if exists email_outbox_kind_check;
alter table app.email_outbox add constraint email_outbox_kind_check check (kind in (
  'invitation', 'reminder', 'submission_confirmation', 'staff_new_request', 'clarification_request',
  'amendment_confirmation', 'configuration_reminder', 'completion_confirmation', 'restoration_reminder',
  'daily_summary', 'staff_invite', 'verification_code', 'support_ticket'
));

-- The job looks up upcoming changes by start and end time.
create index if not exists closure_periods_ends on app.closure_periods (ends_at);
-- The request page lists a request's tickets.
create index if not exists email_outbox_request_kind on app.email_outbox (request_id, kind) where request_id is not null;
