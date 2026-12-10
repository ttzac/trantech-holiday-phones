-- 1. Support tickets can wait until closer to the closure, so a client changing their dates months ahead
--    doesn't raise (and re-raise) tickets. Lead times now run up to 90 days, and the set-up ticket is held
--    until the lead window by default instead of being raised the moment a client submits.
alter table app.settings drop constraint settings_ticket_activation_lead_hours_check;
alter table app.settings drop constraint settings_ticket_restore_lead_hours_check;
alter table app.settings
  add constraint settings_ticket_activation_lead_hours_check check (ticket_activation_lead_hours between 1 and 2160),
  add constraint settings_ticket_restore_lead_hours_check check (ticket_restore_lead_hours between 1 and 2160);
alter table app.settings alter column ticket_on_submission set default false;
-- Tickets are raised one week before a closure starts. Only moves the old untouched defaults.
update app.settings
   set ticket_on_submission = false,
       ticket_activation_lead_hours = case when ticket_activation_lead_hours = 24 then 168 else ticket_activation_lead_hours end
 where id = 1;

-- 2. "Holidays are coming up" emails to clients who haven't set their dates yet, sent automatically
--    this many days before an active campaign's period starts. Off until an administrator turns it on.
alter table app.settings
  add column client_notice_enabled boolean not null default false,
  add column client_notice_lead_days int not null default 42 check (client_notice_lead_days between 1 and 180);

alter table app.email_outbox drop constraint if exists email_outbox_kind_check;
alter table app.email_outbox add constraint email_outbox_kind_check check (kind in (
  'invitation', 'reminder', 'submission_confirmation', 'staff_new_request', 'clarification_request',
  'amendment_confirmation', 'configuration_reminder', 'completion_confirmation', 'restoration_reminder',
  'daily_summary', 'staff_invite', 'verification_code', 'support_ticket', 'holiday_notice'
));
