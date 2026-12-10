alter table app.email_outbox drop constraint if exists email_outbox_kind_check;
alter table app.email_outbox add constraint email_outbox_kind_check check (kind in (
  'invitation', 'reminder', 'submission_confirmation', 'staff_new_request', 'clarification_request',
  'amendment_confirmation', 'configuration_reminder', 'completion_confirmation', 'restoration_reminder',
  'daily_summary', 'staff_invite', 'verification_code', 'support_ticket', 'holiday_notice', 'review_reminder'
));
